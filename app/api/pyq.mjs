import {pyqScore as points} from './paper-pyq.mjs'
export async function play(bank,sql,uid,action,code,config={},answers){
 const clean=({key,spec,...q})=>q
 const fail=error=>({error})
 if(action==='bank')return {bank:bank.map(q=>({...clean(q),ungraded:!q.key}))}
 const player=()=>({uid,a:{},done:false})
 if(action==='create'){
 const {mode,subject,chapter,count,minutes,year,paper,selected,ordered}=config
 if(!['practice','solo','group'].includes(mode)||!Number.isInteger(minutes)||minutes<1||minutes>180)return fail('Choose a valid mode and duration.')
 const pool=bank.filter(q=>q.key&&(!selected||q.n===selected)&&(!year||q.year===year)&&(!paper||q.paper===paper)&&(!subject||q.subject===subject)&&(!chapter||q.chapter===chapter))
 if(!Number.isInteger(count)||count<1||count>90||count>pool.length)return fail('Check the question count.')
 if(ordered&&mode!=='group')pool.sort((a,b)=>b.year-a.year||a.paper.localeCompare(b.paper)||a.number-b.number)
 else for(let i=pool.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
 code=crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase()
 const room={mode,minutes,ids:pool.slice(0,count).map(q=>q.n),people:[player()],created:Date.now(),start:mode==='group'?0:Date.now()}
 await sql('insert into arena_settings(id,value) values(?,?)','pyq:'+code,JSON.stringify(room)).run()
 action='poll'
 }
 if(typeof code!=='string'||!/^[A-F0-9]{12}$/.test(code))return fail('Enter a 12-character room code.')
 const id='pyq:'+code
 for(let retry=0;retry<5;retry++){
 const row=await sql('select value from arena_settings where id=?',id).first()
 if(!row)return fail('Room not found.')
 const r=JSON.parse(row.value),now=Date.now(),group=r.mode==='group',practice=r.mode==='practice'
 let i=r.people.findIndex(x=>x.uid===uid)
 if(i<0){
 if(action!=='join'||!group||r.start||r.people.length>=12)return fail('Room unavailable, full or already started.')
 i=r.people.push(player())-1
 }
 if(action==='start'&&!r.start){
 if(i!==0||r.people.length<2)return fail('Wait for a friend to join.')
 r.start=now
 }
 const me=r.people[i],deadline=r.start&&!practice?r.start+r.minutes*60000:0
 const expired=!!deadline&&now>=deadline
 const qs=r.ids.map(n=>bank[n-1])
 if(r.start&&!expired&&!me.done&&['save','finish','check'].includes(action)){
 if(practice&&action==='save')return fail('Check your answer first.')
 for(const q of qs){
 if(practice&&me.a[q.n])continue
 const v=answers?.[q.n]
 if(v===undefined)continue
 if(typeof v!=='string'||v.length>32||v!==''&&!(q.num?/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v):/^[A-D]$/.test(v)))return fail('Enter a valid answer.')
 me.a[q.n]=v
 }
 me.done=action==='finish'||practice&&qs.every(q=>me.a[q.n])
 }
 const next=JSON.stringify(r)
 if(row.value!==next){
 const result=await sql('update arena_settings set value=? where id=? and value=?',next,id,row.value).run()
 if(!(result.meta?.changes??result.changes))continue
 }
 const over=expired||r.people.every(x=>x.done)
 return {mode:r.mode,minutes:r.minutes,count:qs.length,code,host:i===0,started:!!r.start,deadline,now,over,done:me.done,mine:me.a,
 questions:r.start?qs.map(q=>over||practice&&me.a[q.n]?{...q,points:points(q,me.a[q.n])}:clean(q)):[],
 players:r.people.map((p,j)=>({label:j?'Player '+(j+1):'Host',you:j===i,done:p.done,attempted:Object.values(p.a).filter(Boolean).length,
 score:over?qs.reduce((n,q)=>n+points(q,p.a[q.n]),0):null}))}
 }
 return fail('Room changed. Try again.')
}
