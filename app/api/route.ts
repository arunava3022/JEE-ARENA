// @ts-nocheck
import {preparePaper,pyqScore} from './paper-pyq.mjs'
import bank from './bank.json'
import {play} from './pyq.mjs'
import {studentCanSee} from '../visibility.mjs'
import {env} from 'cloudflare:workers'
import {createD1Compat} from '../../db/d1-compat'
import {classroom,validGrant} from './classroom.mjs'
import {getChatGPTUser} from '../chatgpt-auth'
export async function POST(r){
 const user=await getChatGPTUser(),json=x=>Response.json(x,{headers:{"Cache-Control":"private, no-store"}}),fail=error=>json({error})
 if(!user)return Response.json({error:'Sign in to JEE Arena'},{status:401})
 if(r.headers.get('content-type')!=='application/json'||r.headers.get('sec-fetch-site')==='cross-site')return fail('Open JEE Arena in a separate tab and try again.')
 const {userId:u,displayName:name}=user,{op,id,p,a,image,practiceId,code,title,remove,reason,fixed,join,finish,token,index,event,takeover,password,classCode}=await r.json(),db=createD1Compat(env.DATABASE_URL),sql=(s,...v)=>db.prepare(s).bind(...v)
 if(op==='health'){
 if(env.ARENA_PORTAL==='student')return fail('Teacher account required')
 try{
 const check=await sql('select 1 as ok').first()
 if(Number(check?.ok)!==1)throw new Error('Neon query failed')
 const tables=(await sql("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'").all()).results.map(x=>x.table_name)
 const required=['arena_settings','attempts','owner','papers','practice','rooms']
 const missing=required.filter(t=>!tables.includes(t))
 if(missing.length)return Response.json({ok:false,database:'connected',missing},{status:503,headers:{'Cache-Control':'no-store'}})
 return json({ok:true,database:'connected',adapter:'postgresql',tables:required})
 }catch(error){
 return Response.json({ok:false,error:'Neon database unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})
 }
 }
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user.email.trim().toLowerCase()))
 const owner=r.headers.get("x-arena-mode")!=="student" && Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')==='a192b8009194a4bb0aef8c3160f1a678dec56aa7bbd97ab743ab9af864da36e4'
 const read=async(k,f=null)=>JSON.parse((await sql('select value from arena_settings where id=?',k).first())?.value??'null')??f
 const put=(k,v)=>sql('insert into arena_settings (id,value) values(?,?) on conflict (id) do update set value=excluded.value',k,JSON.stringify(v)).run()
 const teacherMode=r.headers.get('x-arena-mode')==='teacher'&&!r.headers.get('x-student-test')
 const admin=teacherMode&&(env.ARENA_PORTAL==='student'?u.startsWith('teacher-'):!u.startsWith('student-'))
 const school=classroom(sql,u)
 if(op==='setClassPassword')return admin?json(await school.change(name,password)):fail('Teacher account required')
 if(op==='unlockClass'&&!admin)return json(await school.unlock(classCode,password))
 if(op==='leaveClass'&&!admin){
 await sql('delete from class_students where student=? and teacher=(select uid from teacher_classes where code=?)',u,classCode).run()
 return json({})
 }
 if(op==='resolveTest'&&!admin){
 const short=typeof code==='string'?code.replace(/[ -]/g,'').toLowerCase():''
 if(!/^[a-f0-9]{12}$/.test(short))return fail('Enter the 12 characters on your test invitation.')
 const matches=(await sql("select id from papers where live=1 and left(replace(id,'-',''),12)=? limit 2",short).all()).results
 if(matches.length!==1)return fail('Check the code or ask your teacher for an active test link.')
 return json({id:matches[0].id})
 }
 if(op==='pyq'&&!admin)return json(await play(bank,sql,u,event,code,p,a))
 if(!admin&&['start','retry','saveAnswers','submit','pulse','subjectPercentiles'].includes(op)&&!await school.allows(id))return fail('Classroom locked. Open the test link and enter the student password.')
 const bearer=r.headers.get('x-teacher-session')
 const session=admin&&bearer?.length===36?await read('paper-session:'+bearer):null
 const active=session?.uid===u&&session.until>Date.now()?session.pid:null
 const ownsGroup=g=>!!g&&(g.uid?g.uid===u:owner)
 if(op==='lock'){
 if(active)await sql('delete from arena_settings where id=?','paper-session:'+bearer).run()
 return json({})
 }
 if(admin){
 if(op==='brand'&&!owner)return fail('Only the site owner can change branding.')
 if(['newPaper','setup','unlock','openPaper'].includes(op)){
 // Each management session belongs to one signed-in creator and one paper.
 const fresh=op==='newPaper'
 const pid=fresh?crypto.randomUUID():id
 if(typeof pid!=='string'||pid.length!==36)return fail('Invalid paper.')
 const creatorRecord=()=>sql('insert into arena_settings(id,value) values(?,?)','paper-key:'+pid,JSON.stringify({uid:u}))
 if(fresh){
 const draft={id:pid,title:'Untitled test',min:180,live:false,qs:[]}
 await db.batch([creatorRecord(),sql('insert into papers values(?,?,0)',pid,JSON.stringify(draft))])
 }else{
 const creator=await read('paper-key:'+pid)
 if(creator?.uid!==u){
 // Legacy papers without an ownership record retain their original site-owner setup restriction.
 if(op!=='setup'||!owner||creator)return fail('Paper unavailable.')
 if(!await sql('select id from papers where id=?',pid).first())return fail('Paper unavailable.')
 await creatorRecord().run()
 }else if(!await sql('select id from papers where id=?',pid).first())return fail('Paper unavailable.')
 }
 if(active)await sql('delete from arena_settings where id=?','paper-session:'+bearer).run()
 const accessToken=crypto.randomUUID()
 await put('paper-session:'+accessToken,{uid:u,pid,until:Date.now()+4*3600000})
 const response=json({accessToken,id:pid})
 response.headers.append('Set-Cookie','__Host-arenaImages='+accessToken+'; Path=/; Secure; HttpOnly; SameSite=None; Max-Age=14400; Partitioned')
 return response
 }
 if(!['list','groups','brand'].includes(op)){
 const pid=['worked','upload'].includes(op)?active:id
 if(!active||active!==pid||(await read('paper-key:'+pid))?.uid!==u)return fail('Open your paper from Tests first.')
 if(op==='paperBank'){
 if(!await sql('select id from papers where id=? and live=0',id).first())return fail('Open a draft first.')
 return json({bank:bank.filter(q=>q.key).map(({n,subject,chapter,year,paper,number,num})=>({n,subject,chapter,year,paper,number,num}))})
 }
 if(!['worked','upload','save','saveKey','edit','report','monitor','delete','restore','pause','resume','release','purge'].includes(op))return fail('Use the student workspace.')
 }
 }
 const myGroups=()=>sql("select substr(id,7) code,json_extract(value,'$.title') title from arena_settings where id like 'batch:%' and exists(select 1 from arena_settings m where m.id='member:'||substr(arena_settings.id,7)||':'||?)",u).all()
 const tag=()=>crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase()
 const access=async paper=>admin||await school.allows(paper.id)&&(!paper.batch||!!await read('member:'+paper.batch+':'+u))
 if(op==='worked'){
 if(typeof id!=='string'||id.length!==36)return fail('Invalid solution')
 if(admin){
 const source=await sql("select 1 from papers p,json_each(p.data,'$.qs') q where p.id=? and json_extract(q.value,'$.workedId')=?",active,id).first()
 if(!source||!owner)return fail('Solution locked')
 }else{
 const released=await sql("select p.data from papers p join attempts a on p.id=a.pid where p.live=3 and a.uid=? and a.score is not null and exists(select 1 from json_each(p.data,'$.qs') q where json_extract(q.value,'$.workedId')=?)",u,id).all()
 let allowed=false
 for(const row of released.results)if(await access(JSON.parse(row.data))){allowed=true;break}
 if(!allowed)return fail('Solution locked')
 }
 const {solutions}=(await import('./test-one.json')).default
 return json({pages:solutions[id]||[]})
 }
 if(op==='join'){
 const group=await read('batch:'+code)
 if(!group)return fail('Check the batch code.')
 await put('member:'+code+':'+u,{name})
 return json({})
 }
 if(op==='groups'&&admin){
 if(title?.trim())await put('batch:'+tag(),{uid:u,title:title.trim().slice(0,60)})
 if(remove&&/^member:[A-F0-9]{12}:/.test(remove)&&ownsGroup(await read('batch:'+remove.split(':')[1])))await sql('delete from arena_settings where id=?',remove).run()
 const entries=(await sql("select * from arena_settings where id like 'batch:%' or id like 'member:%'").all()).results
 return json({groups:entries.filter(x=>x.id.startsWith('batch:')&&ownsGroup(JSON.parse(x.value))).map(x=>({title:JSON.parse(x.value).title,code:x.id.slice(6),members:entries.filter(y=>y.id.startsWith('member:'+x.id.slice(6)+':')).map(y=>({id:y.id,name:JSON.parse(y.value).name}))}))})
 }
 if(op==='brand'&&admin&&owner){
 if(image&&!/^data:image\/(jpeg|png|webp);base64,/.test(image)||image?.length>120000)return fail('Use a logo under 85 KB.')
 await put('branding',{title:String(title||'JEE Arena').slice(0,40),image});return json({})
 }
 if(op==='note'){
 if(typeof id!=='string'||id.length>150)return fail('Unknown question')
 await put('note:'+u+':'+id,{reason:String(reason||'').slice(0,60),fixed:!!fixed})
 return json({})
 }
 if(op==='study'||op==='subjectPercentiles'){
 const summaryOnly=op==='subjectPercentiles'
 if(summaryOnly&&typeof id!=='string')return fail('Choose a test')
 const rows=(await sql("select p.id,p.data,a.answers,a.score,a.rowid seq from attempts a join papers p on a.pid=p.id where a.uid=? and a.score is not null and p.live=3 and (?::text is null or p.id=?) order by a.rowid desc",u,summaryOnly?id:null,summaryOnly?id:null).all()).results
 const notes=summaryOnly?{}:Object.fromEntries((await sql("select id,value from arena_settings where instr(id,?)=1",'note:'+u+':').all()).results.map(x=>[x.id.slice(u.length+6),JSON.parse(x.value)]))
 const tests=[]
 for(const row of rows){
 const paper=JSON.parse(row.data)
 if(!await access(paper))continue
 const answers=JSON.parse(row.answers)
 const classRows=(await sql('select answers from attempts where pid=? and score is not null',row.id).all()).results.map(x=>JSON.parse(x.answers))
 const breakdown=Object.create(null)
 const questions=paper.qs.map((q,i)=>{
 const mine=answers[i]||{},earned=grade(q,mine),max=q.points||4
 const scores=classRows.map(x=>grade(q,x[i]))
 const group=breakdown[q.subject]??={score:0,max:0,others:classRows.map(()=>0)}
 group.score+=earned;group.max+=max;scores.forEach((v,j)=>group.others[j]+=v)
 if(summaryOnly)return
 const k=row.id+':'+i
 return {...q,k,i,note:notes[k],mine,earned,max,rate:Math.round(100*scores.filter(x=>x===max).length/classRows.length)}
 })
 for(const b of Object.values(breakdown)){b.percentile=+(100*b.others.filter(x=>x<=b.score).length/b.others.length).toFixed(2);delete b.others}
 if(summaryOnly)return json({breakdown})
 tests.push({id:row.id,title:paper.title,score:row.score,max:paper.maxMarks||4*questions.length,questions,breakdown})
 }
 if(summaryOnly)return fail('Subject results unavailable')
 return json({tests})
 }
 if(op==='monitor'&&admin){
 const people=(await sql("select a.name,a.score,a.\"end\",a.answers,s.value from attempts a join papers p on p.id=a.pid left join arena_settings s on s.id='session:'||a.id where a.pid=?",id).all()).results
 return json({people:people.map(row=>{
 const values=Object.values(JSON.parse(row.answers)),session=JSON.parse(row.value||'{}')
 return {name:row.name,end:row.end,score:row.score,answered:values.filter(x=>x?.v).length,flags:values.filter(x=>x?.flag).length,last:session.last,events:session.events||[],index:session.index}
 })})
 }
 if(op==='duel'){
 let room=code?await sql('select * from rooms where code=?',code).first():null
 if(code&&!room)return fail('Check your invitation code.')
 const paperRow=await sql('select p.data from papers p join attempts a on a.pid=p.id where p.id=? and p.live=3 and a.uid=? and a.score is not null',room?.pid||id,u).first()
 if(!paperRow||!await access(JSON.parse(paperRow.data)))return fail('Both students must have completed this paper and solutions must be released.')
 const test=JSON.parse(paperRow.data)
 if(!room){
 const items=test.qs.map((_,i)=>i)
 for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]]}
 const token=tag()
 await sql('insert into rooms(code,pid,host,items) values(?,?,?,?)',token,id,u,JSON.stringify(items.slice(0,10))).run()
 return json({code:token,title:test.title})
 }
 if(room.host!==u&&room.guest!==u&&join&&!room.guest){
 await sql('update rooms set guest=?,deadline=? where code=? and guest is null',u,Date.now()+900000,code).run()
 room=await sql('select * from rooms where code=?',code).first()
 }
 if(room.host!==u&&room.guest!==u)return fail('Room already has two participants.')
 if(!room.guest)return json({code,title:test.title})
 const side=room.host===u?'first':'second',other=side==='first'?'second':'first'
 const questions=JSON.parse(room.items).map(i=>test.qs[i])
 const unpack=k=>JSON.parse(room[k]||'{"a":{},"done":false}')
 if(a&&Date.now()<room.deadline&&!unpack(side).done){
 await sql("update rooms set "+side+"=? where code=? and coalesce(("+side+"->>'done')::boolean,false)=false and deadline>?",JSON.stringify({a,done:!!finish}),code,Date.now()).run()
 room=await sql('select * from rooms where code=?',code).first()
 }
 const mine=unpack(side),them=unpack(other),over=Date.now()>=room.deadline||mine.done&&them.done
 const progress=x=>questions.filter((q,i)=>x.a[i]?.v).length
 const scores=x=>questions.map((q,i)=>grade(q,x.a[i]))
 return json({code,title:test.title,deadline:room.deadline,over,mine,opponent:progress(them),scores:over?[scores(mine),scores(them)]:null,questions:over?questions:questions.map(({key,spec,solution,workedId,...rest})=>rest)})
 }
 if(op==='start'&&!token)return fail('Refresh the page to start.')
 const sessionKey='session:'+id+':'+u
 if(op==='pulse'){
 const s=await read(sessionKey)
 if(!s||s.token!==token)return fail('Another tab has taken over this attempt. Refresh to resume.')
 s.last=Date.now();s.index=index
 if(event==='hidden'||event==='fullscreen exit')s.events=[...(s.events||[]),{time:s.last,event}].slice(-50)
 await sql("update arena_settings set value=? where id=? and json_extract(value,'$.token')=?",JSON.stringify(s),sessionKey,token).run();return json({})
 }
 if(!practiceId&&['submit','saveAnswers'].includes(op)){
 const session=await read(sessionKey)
 if(session&&session.token!==token)return fail('Session changed. Refresh to resume.')
 }
 if(!admin&&!['list','start','saveAnswers','submit','retry'].includes(op))return fail('Teacher account required')
 if(op==='list'){
 // Only provision this private draft in the unlocked teacher workspace.
 // A stable primary key preserves edits, publication state and trash.
 if(admin&&owner&&!await read('retired-test-one')&&!await sql('select id from papers where id=?','cbdd4c1a-6d76-4db8-82b0-2caafab8b1ba').first()){
 const {paper:initial}=(await import('./test-one.json')).default
 await sql("insert into papers (id,data,live) values (?,?,0) on conflict (id) do nothing",initial.id,JSON.stringify(initial)).run()
 }
 const list=(await sql(`select id,live,(select value->>'uid' from arena_settings where id='paper-key:'||papers.id) creator,
 data->>'title' title,(data->>'min')::int min,jsonb_array_length(data->'qs') n,(data->>'maxMarks')::int "maxMarks",
 (data->>'opens')::bigint opens,(data->>'closes')::bigint closes,data->>'batch' batch,
 (data->>'listed')::boolean listed,(data->>'deferred')::boolean deferred
 from papers where live in (1,2,3) or ?=1 order by rowid desc`,+admin).all()).results
 const rows=(await sql(`with ranked as (
 select pid,uid,name,score,"end",answers,
 rank() over(partition by pid order by score desc nulls last) ranking,
 count(score) over(partition by pid) total,
 round(avg(score) over(partition by pid),2)::float8 mean,
 max(score) over(partition by pid) best,
 min(score) over(partition by pid) lowest
 from attempts where pid in (select id from papers where live>0))
 select pid,name,score,"end",uid=? mine,ranking,total,mean,best,lowest,
 round(100.0*(total-ranking+1)/nullif(total,0),2)::float8 percentile,
 (select count(*) from jsonb_path_query(ranked.answers, 'lax $.*') as entry(item) where trim(item->>'v')<>'') attempted
 from ranked where (uid=? and ?=0) or pid=?`,u,u,+admin,active).all()).results
 const history=(await sql('select id,pid,score,"end" from practice where uid=? and pid in (select id from papers where live=3) order by rowid desc',u).all()).results
 const groups=admin?(await sql("select substr(id,7) code,json_extract(value,'$.title') title from arena_settings where id like 'batch:%' and (json_extract(value,'$.uid')=? or (json_extract(value,'$.uid') is null and ?=1))",u,+owner).all()).results:(await myGroups()).results
 const target=r.headers.get('x-student-test')
 const ownClass=admin?await school.mine():null
 const enrolled=admin?[]:await school.grants()
 const selected=classCode&&enrolled.find(c=>c.code===classCode)
 const current=!admin&&target?await school.byPaper(target):null
 const lockedClass=!admin&&(target&&!enrolled.some(c=>c.code===current?.code)?current||{unavailable:true}:classCode&&!selected?{code:classCode}:null)
 const visibleTeachers=new Set(enrolled.filter(c=>!classCode||c.code===classCode).map(c=>c.uid))
 const allowed=list.filter(t=>admin?(t.creator?t.creator===u:owner):
 visibleTeachers.has(t.creator)&&studentCanSee(t,target,groups,rows))
 .map(({creator,...t})=>admin?{...t,locked:t.id!==active,setup:!creator}:t)
 return json({name,admin,ownClass,lockedClass,classes:enrolled.map(({code,label})=>({code,label})),publicStudent:env.ARENA_PORTAL==='student'&&!admin,sharedPortal:env.ARENA_PORTAL==='student',canBrand:admin&&owner,groups,brand:await read('branding'),list:allowed,
 rows:rows.filter(r=>allowed.some(t=>!t.locked&&t.id===r.pid)).map(r=>{
 const t=allowed.find(t=>t.id===r.pid)
 if(t.deferred&&t.live!==3)return {pid:r.pid,mine:r.mine,name:r.name,end:r.end,score:null,pending:r.end<=Date.now()}
 return r
 }),history:admin?[]:history.filter(h=>allowed.some(t=>t.id===h.pid))})
 }
 if(admin&&op==='upload'){
 if(!/^data:image\/(jpeg|png|webp);base64,/.test(image)||image.length>6000000)return fail('Choose a smaller image')
 const key=crypto.randomUUID()
 // Test branch keeps the image and ownership metadata in one atomic record.
 await put('paper-image:'+key,{uid:u,pid:active,image})
 return json({key})
 }
 function grade(q,answer){
 const v=typeof answer?.v==='string'?answer.v.trim():''
 if(!v)return 0
 if(q.pyq)return pyqScore(q,v)
 if(q.multi){
 if(!/^[A-D]{1,4}$/.test(v)||new Set(v).size!==v.length||[...v].some(x=>!q.key.includes(x)))return -1
 return v.length===q.key.length?4:v.length
 }
 return (q.num?Number(v)===Number(q.key):v===q.key)?(q.points===3?3:4):(q.zero?0:-1)
 }
 function outcome(q,answer){
 const points=grade(q,answer)
 if(!answer?.v)return 0
 if(points===4||points===-1)return points
 return {points,kind:points===0?'wrong':q.multi?'partial':'correct'}
 }
 if(op==='saveAnswers'&&a&&practiceId){
 const result=await sql('update practice set answers=? where id=? and uid=? and pid=? and score is null and "end">? and exists(select 1 from papers where id=? and live=3)',JSON.stringify(a),practiceId,u,id,Date.now(),id).run()
 if(result.meta?.changes??result.changes)return json({})
 return fail('Practice session has ended')
 }
 if(op==='saveAnswers'&&a){
 const result=await sql('update attempts set answers=? where id=? and uid=? and score is null and "end">? and exists(select 1 from papers where id=? and live in (1,2))',JSON.stringify(a),id+':'+u,u,Date.now(),id).run()
 if(result.meta?.changes??result.changes)return json({})
 return fail('Attempt closed or unavailable')
 }
 const paper=await sql('select * from papers where id=?',id).first()
 if(op==='purge'){
 if(!admin||!paper||paper.live>=0||remove!==id||title!==JSON.parse(paper.data).title)return fail('Confirm the selected paper in Trash.')
 // All statements recheck Trash in the same D1 transaction, including after a concurrent restore.
 const guard="exists(select 1 from papers where id=? and live<0 and json_extract(data,'$.title')=?)"
 const guarded=(statement,...args)=>sql(statement+' and '+guard,...args,id,title)
 const jobs=['attempts','practice','rooms'].map(table=>guarded('delete from '+table+' where pid=?',id))
 jobs.push(guarded(`delete from arena_settings where (
 id in (?,?) or instr(id,?)=1 or (id like 'note:%' and instr(id,?)>0)
 or (id like 'paper-session:%' and json_extract(value,'$.pid')=?))`,
 'paper-key:'+id,'paper-tries:'+id,'session:'+id+':',':'+id+':',id))
 if(id==='cbdd4c1a-6d76-4db8-82b0-2caafab8b1ba')jobs.push(sql(`insert into arena_settings (id,value) values ('retired-test-one','true') on conflict (id) do nothing`,id,title))
 // Uploaded pictures may still be in a duplicate, even one in Trash.
 jobs.push(sql(`delete from arena_settings where id like 'paper-image:%'
 and json_extract(value,'$.uid')=? and (json_extract(value,'$.pid')=? or id in
 (select 'paper-image:'||json_extract(q.value,'$.img') from papers p,json_each(p.data,'$.qs') q where p.id=?))
 and not exists(select 1 from papers p,json_each(p.data,'$.qs') q
 where p.id<>? and 'paper-image:'||json_extract(q.value,'$.img')=arena_settings.id)
 and ${guard} returning id`,u,id,id,id,id,title))
 jobs.push(guarded("update arena_settings set value=json_remove(value,'$.pid') where id like 'paper-image:%' and json_extract(value,'$.pid')=?",id))
 jobs.push(sql("delete from papers where id=? and live<0 and json_extract(data,'$.title')=?",id,title))
 const result=await db.batch(jobs)
 if(!result.at(-1).meta?.changes)return fail('Paper changed. Reload Trash.')
 return json({})
 }
 function validKey(q,k){
 if(typeof k!=='string'||k.length>64)return false
 if(q.pyq)return k===q.key
 if(q.num)return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(k)&&Number.isFinite(+k)
 return q.multi?/^(?=.)A?B?C?D?$/.test(k):/^[A-D]$/.test(k)
 }
 if(op==='saveKey'){
 if(!admin||![1,2].includes(paper?.live))return fail('This answer key is closed.')
 const current=JSON.parse(paper.data)
 if(!current.deferred||!Array.isArray(p?.keys)||p.keys.length!==current.qs.length)return fail('Invalid answer key.')
 for(const [i,q] of current.qs.entries()){
 const key=p.keys[i]
 if((key!==''||q.pyq)&&!validKey(q,key))return fail('Check the answer for Q'+(i+1))
 q.key=key
 }
 const update=await sql('update papers set data=? where id=? and live in (1,2) and data=?',JSON.stringify(current),id,paper.data).run()
 if(!(update.meta?.changes??update.changes))return fail('Paper changed. Reopen it before saving.')
 return json({})
 }
 if(op==='release'){
 if(!admin||paper?.live!==2)return fail('Pause new attempts first.')
 const current=JSON.parse(paper.data)
 if(current.deferred){
 if(current.qs.some(q=>!q.key||!validKey(q,q.key)))return fail('Complete and save every answer before releasing marks.')
 const now=Date.now()
 const attempts=(await sql('select id,"end",answers from attempts where pid=?',id).all()).results
 if(attempts.some(r=>r.end>now))return fail('Wait for active students to submit or their timers to end.')
 const scores=attempts.map(r=>{
 const answers=JSON.parse(r.answers)
 return {id:r.id,score:current.qs.reduce((sum,q,i)=>sum+grade(q,answers[i]),0)}
 })
 // Publish results and close the paused paper in one transaction.
 const [closed]=await db.batch([
 sql('update papers set live=3 where id=? and live=2 and data=? and not exists(select 1 from attempts where pid=? and "end">?)',id,paper.data,id,now),
 sql(`update attempts set score=(j.value->>'score')::int from jsonb_array_elements(?::jsonb) j
 where attempts.id=json_extract(j.value,'$.id') and attempts.pid=? and attempts.score is null
 and exists(select 1 from papers where id=? and live=3 and data=?)`,JSON.stringify(scores),id,id,paper.data)
 ])
 if(!closed.meta?.changes)return fail('Paper changed. Refresh before releasing.')
 return json({})
 }
 const result=await sql('update papers set live=3 where id=? and live=2 and not exists(select 1 from attempts where pid=papers.id and score is null and "end">?)',id,Date.now()).run()
 if(!(result.meta?.changes??result.changes))return fail('Wait until all active timers finish before releasing solutions.')
 return json({})
 }
 // live: 3 closed with solutions, -3 deleted closed paper, 0 draft, 1 published, 2 paused, -1 deleted draft, -2 deleted paper
 if(['delete','restore','pause','resume'].includes(op)){
 if(!admin||!paper)return fail('Teacher account required')
 const old=paper.live
 const next=op==='delete'&&old>=0?(old===0?-1:old===3?-3:-2):op==='restore'&&old<0?(old===-1?0:old===-3?3:2):op==='pause'&&old===1?2:op==='resume'&&old===2?1:null
 if(next===null)return fail('Test status changed. Refresh the list.')
 const check=op==='delete'?' and not exists(select 1 from attempts where pid=papers.id and score is null and "end">?)':''
 const result=await sql('update papers set live=? where id=? and live=?'+check,next,id,old,...(check?[Date.now()]:[])).run()
 if(!(result.meta?.changes??result.changes))return fail('Someone may still be taking this test. Pause new starts, refresh and retry after the timer ends.')
 return json({})
 }
 if(admin&&op==='save'){
 if(p.live&&!await school.mine())return fail('Set a student password in Overview before publishing.')
 p.listed=!p.batch&&p.listed===true
 if([p.opens,p.closes].some(t=>t!=null&&(!Number.isSafeInteger(t)||t<0)))return fail('Choose a valid date and time.')
 if(p.live&&p.closes&&p.closes<=Date.now())return fail('Set a future closing time.')
 if(p.opens&&p.closes&&p.opens>=p.closes)return fail('Closing time must be after opening time.')
 if(!paper||p.id!==id||(!owner&&p.qs.some(q=>q.workedId)))return fail('Invalid paper.')
 try{p.qs=preparePaper(bank,p.qs)}catch(e){return fail(e.message)}
 const images=[...new Set(p.qs.map(q=>q.img).filter(Boolean))]
 if(images.length){
 const invalid=await sql(`select 1 from jsonb_array_elements_text(?::jsonb) i left join arena_settings s on s.id='paper-image:'||i.value
 where (s.id is null and ?=0) or (s.id is not null and json_extract(s.value,'$.uid')<>?) limit 1`,JSON.stringify(images),+owner,u).first()
 if(invalid)return fail('Use images uploaded by your account.')
 }
 if(p.batch&&!ownsGroup(await read('batch:'+p.batch)))return fail('Select an existing batch.')
 for(const q of p.qs)if(!q.pyq){
 q.key=String(q.key??'').trim()
 if(q.key&&!validKey(q,q.key))return fail('Check the answer key format.')
 }
 p.deferred=!!p.deferResults||p.qs.some(q=>!q.key)
 if(!p.title.trim()||!(p.min>=1&&p.min<=360)||p.qs.some(q=>!q.text&&!q.img))return fail('Complete the title, duration and questions.')
 if(p.qs.some(q=>q.mode==='pyq'?false:q.mode==='text'&&(!q.text.trim()||(!q.num&&(!Array.isArray(q.options)||q.options.length!==4||q.options.some(o=>!o.trim()))))||q.mode==='photo'&&!q.img||(q.key&&!q.num&&!(q.multi?/^(?=.)A?B?C?D?$/.test(q.key):['A','B','C','D'].includes(q.key)))||(q.num&&!Number.isFinite(Number(q.key)))))return fail('Complete the question and answer fields.')
 p.maxMarks=p.qs.reduce((n,q)=>n+(q.points===3?3:4),0)
 if(paper?.live)return fail('Published papers are locked.')
 const updated=await sql('update papers set data=?,live=? where id=? and live=0',JSON.stringify(p),+(p.live&&p.qs.length>0),id).run()
 if(!(updated.meta?.changes??updated.changes))return fail('This draft is no longer editable.')
 return json({imported:p.qs.filter(q=>q.pyq)})
 }
 if(!admin&&['save','upload','delete','edit'].includes(op))return fail('Teacher account required')
 if(!paper||paper.live<0||(!admin&&!paper.live))return fail('Test unavailable')
 const data=JSON.parse(paper.data)
 if(!await access(data))return fail('Join the assigned batch first.')
 if(op==='report'){
 if(!admin)return fail('Teacher account required')
 const rows=(await sql('select name,answers from attempts where pid=? and score is not null order by score desc',id).all()).results
 return json({qs:data.qs,entries:rows.map(row=>{const answers=JSON.parse(row.answers);return {name:row.name,times:data.qs.map((q,i)=>answers[i]?.seconds||0),values:data.qs.map((q,i)=>outcome(q,answers[i]))}})})
 }
 if(admin&&op==='edit')return json(data)

 if(!paper.live)return fail('Publish first')
 const practice=op==='retry'||!!practiceId
 const table=practice?'practice':'attempts'
 let aid=id+':'+u
 if(practice){
 if(paper.live!==3)return fail('Wait for the teacher to release solutions.')
 if(op==='retry'){
 await sql('insert into practice select ?,?,?,?, ?,null where exists(select 1 from attempts where pid=? and uid=? and score is not null) and not exists(select 1 from practice where pid=? and uid=? and score is null)',crypto.randomUUID(),id,u,Date.now()+data.min*60000,'{}',id,u,id,u).run()
 const active=await sql('select id from practice where pid=? and uid=? and score is null',id,u).first()
 if(!active)return fail('Complete the original test first.')
 aid=active.id
 }else aid=practiceId
 }else if(op==='start'&&(!data.opens||Date.now()>=data.opens)&&(!data.closes||Date.now()<data.closes))await sql('insert into attempts select ?,?,?,?,?,?,null from papers where id=? and live=1 on conflict (id) do nothing',aid,id,u,name,Math.min(data.closes||Infinity,Date.now()+data.min*60000),'{}',id).run()
 let row=await sql('select * from '+table+' where id=? and uid=? and pid=?',aid,u,id).first()
 if(!row&&data.opens>Date.now())return fail('This test has not opened yet.')
 if(!row&&data.closes&&data.closes<=Date.now())return fail('This test has closed.')
 if(!row)return fail(paper.live===2?'New attempts are paused.':'Start the test first')
 if(!practice&&op==='start'&&row.score===null&&row.end>Date.now()&&token){
 const session=await read(sessionKey)
 if(session&&session.token!==token&&!takeover&&Date.now()-session.last<35000)return json({occupied:true})
 await put(sessionKey,{...session,token,last:Date.now()})
 }
 // A deferred submission ends the timer but leaves the score null until release.
 const waiting=!practice&&data.deferred&&paper.live!==3
 if(waiting&&(op==='submit'||row.end<=Date.now())){
 if(op==='submit'&&row.end>Date.now()){
 const now=Date.now()
 await sql('update attempts set answers=?,"end"=0 where id=? and uid=? and score is null and "end">?',JSON.stringify(a??JSON.parse(row.answers)),aid,u,now).run()
 }
 return json({locked:true,pending:true})
 }
 if(row.score===null&&a&&Date.now()<row.end&&(!data.deferred||practice)){
 await sql('update '+table+' set answers=? where id=? and score is null',JSON.stringify(a),aid).run()
 row.answers=JSON.stringify(a)
 }
 const answers=JSON.parse(row.answers)
 if(waiting&&row.end<=Date.now())return json({locked:true,pending:true})
 if(!waiting&&row.score===null&&(op==='submit'||Date.now()>=row.end)){
 row.score=data.qs.reduce((s,q,i)=>s+grade(q,answers[i]),0)
 await sql('update '+table+' set score=? where id=? and score is null',row.score,aid).run()
 }
 if(op==='saveAnswers'&&row.score===null)return json({})
 if(row.score!==null&&paper.live!==3)return json({locked:true,score:row.score,total:data.maxMarks??data.qs.length*4})
 if(row.score===null)data.qs=data.qs.map(({subject,text,img,options,num,parts,multi,zero,points,pyq})=>({subject,text:pyq?undefined:text,img,options,num,parts,multi,zero,points,pyq}))
 return json({seed:new Uint32Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(u+'|'+id)))[0],data,answers,practiceId:practice?aid:null,grades:row.score===null?null:data.qs.map((q,i)=>outcome(q,answers[i])),end:row.end,score:row.score})
}
export async function GET(r){
 const user=await getChatGPTUser()
 if(!user)return new Response('',{status:403})
 const key=new URL(r.url).searchParams.get('key')
 const token=r.headers.get('cookie')?.match(/(?:^|; *)__Host-arenaImages=([a-f0-9-]{36})(?:;|$)/)?.[1]||''
 const permitted=await createD1Compat(env.DATABASE_URL).prepare(`with opened as (
 select json_extract(value,'$.pid') pid from arena_settings where id='paper-session:'||?
 and json_extract(value,'$.uid')=? and (value->>'until')::bigint>?)
 select 1 from opened join arena_settings s on s.id='paper-image:'||? where json_extract(s.value,'$.pid')=opened.pid
 union all select 1 from papers p where (p.id in (select pid from opened) or
 (p.live>0 and exists(select 1 from attempts a where a.pid=p.id and a.uid=?)
 and exists(select 1 from arena_settings k join teacher_classes c on c.uid=k.value->>'uid'
 join class_students g on g.teacher=c.uid where k.id='paper-key:'||p.id and g.student=? and ${validGrant})
 and (coalesce(json_extract(p.data,'$.batch'),'')='' or exists(select 1 from arena_settings m where m.id='member:'||json_extract(p.data,'$.batch')||':'||?))))
 and exists(select 1 from json_each(p.data,'$.qs') q where json_extract(q.value,'$.img')=?) limit 1`)
 .bind(token,user.userId,Date.now(),key,user.userId,user.userId,user.userId,key).first()
 if(!permitted)return new Response('',{status:403})
 const {assets}=(await import('./test-one.json')).default
 if(Object.hasOwn(assets,key)){
 return new Response(Uint8Array.from(atob(assets[key]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store'}})
 }
 const image=await createD1Compat(env.DATABASE_URL).prepare("select value->>'image' image from arena_settings where id=?").bind('paper-image:'+key).first('image')
 if(!image)return new Response('',{status:404})
 return new Response(Uint8Array.from(atob(image.split(',')[1]),c=>c.charCodeAt(0)),{headers:{'Content-Type':image.split(';')[0].slice(5),'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}})
}
