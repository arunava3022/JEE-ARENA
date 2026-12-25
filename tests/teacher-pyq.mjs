import {studentCanSee} from '../app/visibility.mjs'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {preparePaper,pyqScore} from '../app/api/paper-pyq.mjs'
const bank=JSON.parse(fs.readFileSync('app/api/bank.json'))
const db=new DatabaseSync(':memory:')
for(const name of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(fs.readFileSync('drizzle/'+name,'utf8'))
const env={DB:{prepare(s){const q=db.prepare(s);return {bind(...a){return {first:()=>q.get(...a),batchRun:()=>{const results=q.all(...a);return {results,meta:{changes:db.prepare('select changes() n').get().n}}},run:()=>q.run(...a),all:()=>({results:q.all(...a)})}}}},batch:arr=>{db.exec('begin');try{const result=arr.map(v=>v.batchRun());db.exec('commit');return result}catch(e){db.exec('rollback');throw e}}}}
let user
const src=fs.readFileSync('app/api/route.ts','utf8').replace(/^import .*$/gm,'').replaceAll('export async','async')
const post=new Function('env','getChatGPTUser','bank','preparePaper','pyqScore','studentCanSee',src+';return POST')(env,()=>user,bank,preparePaper,pyqScore,studentCanSee)
async function call(uid,op,data={},session=''){
 user={userId:uid,displayName:uid,email:uid+'@example.org'}
 return (await post(new Request('https://localhost/api',{method:'POST',headers:{'content-type':'application/json','x-teacher-session':session,'x-arena-mode':uid==='student'?'student':'teacher'},body:JSON.stringify({op,...data})}))).json()
}
const {id,accessToken}=await call('teacher','newPaper',{pass:'test-only-pass'})
const teacher=(op,data={})=>call('teacher',op,{id,...data},accessToken)
assert((await call('other','paperBank',{id},accessToken)).error)
assert((await call('student','paperBank',{id})).error)
const found=(await teacher('paperBank')).bank
assert.equal(found.length,bank.filter(q=>q.key).length)
assert(found.every(q=>!q.key&&!q.spec))
const items=[bank[0],bank[70],bank.find(q=>q.multi),bank.find(q=>q.spec?.kind==='set'),bank.find(q=>q.spec?.kind==='range')]
let p=await teacher('edit')
p.qs=[{mode:'text',subject:'Physics',text:'Example',num:true,key:'0'},...items.map(q=>({mode:'pyq',pyq:q.n}))]
assert((await teacher('save',{p:{...p,qs:[...p.qs,p.qs[1]]}})).error)
assert.equal((await teacher('save',{p})).imported.length,5)
p=await teacher('edit')
assert.equal(p.qs.length,6)
assert.equal(p.maxMarks,24)
assert.equal(p.qs[1].key,bank[0].key)
assert(!(await teacher('save',{p:{...p,live:true}})).error)
assert((await teacher('paperBank')).error)
const token=crypto.randomUUID()
const student=(op,x={})=>call('student',op,{id,token,...x})
const test=await student('start')
assert(test.data.qs.every(q=>!q.key&&!q.spec))
assert.equal(test.data.qs[2].pyq,71)
const answers=['0',items[0].key,items[1].key,items[2].key[1],items[3].spec.values[0],items[4].spec.max]
const sub=await student('submit',{a:answers.map(v=>({v:String(v)}))})
assert(sub.locked&&!sub.data)
assert.equal(sub.score,24)
await teacher('pause');await teacher('release')
assert.equal((await student('start')).data.qs[2].key,'500')
console.log('Passed teacher access, picker, mixed draft, duplicate prevention, publishing, hidden keys, scoring and release')

const removed=[]
env.BUCKET={delete:keys=>removed.push(...keys)}
const purge={remove:id,title:p.title}
assert((await teacher('purge',purge)).error)
await teacher('delete')
await teacher('restore')
assert((await teacher('purge',purge)).error)
await teacher('delete')
assert((await teacher('purge',{})).error)
assert((await call('other','purge',{id,...purge},accessToken)).error)
assert((await student('purge',purge)).error)
const insert=db.prepare('insert into arena_settings values(?,?)')
for(const key of ['keep','discard'])insert.run('paper-image:'+key,JSON.stringify({uid:'teacher',pid:id}))
insert.run('note:student:'+id+':0','{}')
insert.run('note:student:other:0','{}')
db.prepare('insert into papers values(?,?,?)').run('other',JSON.stringify({qs:[{img:'keep'}]}),-1)
db.prepare("insert into practice values('retry',?,'student',1,'{}',0)").run(id)
db.prepare("insert into rooms(code,pid,host,items) values('sample',?,'student','[]')").run(id)
assert.deepEqual(await teacher('purge',purge),{})
assert.deepEqual(removed,['discard'])
for(const table of ['attempts','rooms','practice'])assert.equal(db.prepare('select count(*) n from '+table+' where pid=?').get(id).n,0)
assert(!db.prepare('select id from papers where id=?').get(id))
assert(db.prepare("select id from papers where id='other'").get())
assert(db.prepare("select id from arena_settings where id='paper-image:keep'").get())
assert(db.prepare("select id from arena_settings where id='note:student:other:0'").get())
assert(!db.prepare("select id from arena_settings where instr(id,?) or instr(value,?)").get(id,id))
assert((await teacher('restore')).error)
console.log('Passed permanent deletion, ownership, confirmation, restore, record cleanup and shared images')

const draft=await call('creator','newPaper')
assert(draft.accessToken)
assert.equal((await call('creator','edit',{id:draft.id},draft.accessToken)).id,draft.id)
await call('creator','lock',{},draft.accessToken)
assert((await call('creator','edit',{id:draft.id},draft.accessToken)).error)
for(const op of ['openPaper','unlock','setup']){
 assert((await call('other',op,{id:draft.id,uid:'creator'})).error)
 assert((await call('student',op,{id:draft.id})).error)
}
const reopen=await call('creator','openPaper',{id:draft.id})
assert(reopen.accessToken)
assert((await call('other','edit',{id:draft.id},reopen.accessToken)).error)
assert.equal((await call('creator','edit',{id:draft.id},reopen.accessToken)).id,draft.id)
assert(!(await call('other','list')).list.some(t=>t.id===draft.id))
db.prepare('update arena_settings set value=? where id=?').run(JSON.stringify({uid:'creator',salt:'legacy',hash:'legacy'}),'paper-key:'+draft.id)
assert((await call('creator','openPaper',{id:draft.id})).accessToken)
assert((await call('other','openPaper',{id:draft.id})).error)
console.log('Passed account-based creation, reopening, legacy and other-account restrictions')

const later=await call('teacher','newPaper')
const manage=(op,args={})=>call('teacher',op,{id:later.id,...args},later.accessToken)
const take=(op,args={})=>call('student',op,{id:later.id,token,...args})
const deferred={id:later.id,title:'Results later',min:30,live:true,qs:[
 {text:'Choose',options:['red','blue','green','white'],subject:'Physics',mode:'text',key:''},
 {text:'Number',num:true,mode:'text',subject:'Maths',key:''},
 {text:'Multiple',multi:true,mode:'text',options:['a','b','c','d'],subject:'Chemistry',key:'BC'}
]}
assert(!(await manage('save',{p:deferred})).error)
const begin=await take('start')
assert(begin.data.deferred&&begin.data.qs.every(q=>!('key' in q)))
assert(!(await take('saveAnswers',{a:{0:{v:'A'}}})).error)
assert.deepEqual(await take('submit',{a:{0:{v:'B'},1:{v:'0'},2:{v:'B'}}}),{locked:true,pending:true})
assert((await take('saveAnswers',{a:{}})).error)
assert.deepEqual(await take('start'),{locked:true,pending:true})
assert((await take('saveKey',{p:{keys:['B','0','BC']}})).error)
const listed=await call('student','list')
const waiting=listed.rows.find(r=>r.pid===later.id)
assert(waiting.pending&&waiting.score===null&&!('ranking' in waiting)&&!('mean' in waiting))
assert((await manage('saveKey',{p:{keys:['B','','BC']}})).error===undefined)
assert((await manage('saveKey',{p:{keys:['E','0','BC']}})).error)
assert(!(await manage('pause')).error)
assert((await manage('release')).error)
assert(!(await manage('saveKey',{p:{keys:['B','0','BC']}})).error)
assert.deepEqual(await take('start'),{locked:true,pending:true})
db.prepare('insert into attempts values(?,?,?,?,?,?,null)').run(later.id+':other',later.id,'other','Other',Date.now()+50000,'{"0":{"v":"A"}}')
assert((await manage('release')).error)
db.prepare('update attempts set end=1 where pid=? and uid=?').run(later.id,'other')
assert.deepEqual(await manage('release'),{})
const released=await take('start')
assert.equal(released.score,9)
assert.equal(released.data.qs[1].key,'0')
assert.equal(db.prepare("select score from attempts where uid='other' and pid=?").get(later.id).score,-1)
assert((await manage('saveKey',{p:{keys:['A','0','BC']}})).error)
const after=(await call('student','list')).rows.find(r=>r.pid===later.id)
assert.equal(after.score,9)
assert.equal(after.ranking,1)
console.log('Passed keyless publication, submission lock, partial keys, timer guard, release and ranking')
