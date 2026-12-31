// Node 24. Run only against a disposable Neon test branch. Stub platform identity, never SQL.
import { registerHooks } from 'node:module'
import { AsyncLocalStorage } from 'node:async_hooks'
import assert from 'node:assert/strict'
import { neon } from '@neondatabase/serverless'
const url=process.env.DATABASE_URL
if (!url || !process.env.ARENA_TEST_HOST || new URL(url).hostname!==process.env.ARENA_TEST_HOST) throw Error('Set ARENA_TEST_HOST to the isolated test endpoint')
const sql=neon(url)
const users=globalThis.arenaTestUsers=new AsyncLocalStorage()
registerHooks({
 resolve(name,ctx,next) {
  const stub={'cloudflare:workers':'export const env=process.env','../chatgpt-auth':'export const getChatGPTUser=()=>globalThis.arenaTestUsers.getStore()'}[name]
  if(stub)return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stub)}
  return next(name==='../../db/d1-compat'?name+'.ts':name,ctx)
 },
 load(url,ctx,next){
  if(url.endsWith('/bank.json'))return next(url,{...ctx,importAttributes:{type:'json'}})
  return next(url,ctx)
 }
})
const {POST}=await import('../app/api/route.ts')
const run=crypto.randomUUID()
let id,code,session
async function call(who,op,data={}) {
 const userId=run+'-'+who
 const headers={'content-type':'application/json','x-arena-mode':who==='teacher'?'teacher':'student'}
 if(who==='teacher'&&session)headers['x-teacher-session']=session
 if(who!=='teacher'&&id)headers['x-student-test']=id
 const request=new Request('https://test.invalid/api',{method:'POST',headers,body:JSON.stringify({op,id,token:run,...data})})
 const response=await users.run({userId,email:userId+'@example.invalid',displayName:who},()=>POST(request))
 const result=await response.json()
 assert.equal(result.error,undefined,op+': '+result.error)
 assert.equal(response.status,200)
 return result
}
try {
 assert.equal((await call('teacher','health')).ok,true)
 const password=crypto.randomUUID()
 const {code:classCode}=await call('teacher','setClassPassword',{password})
 await call('student','unlockClass',{classCode,password})
 const draft=await call('teacher','newPaper')
 id=draft.id
 session=draft.accessToken
 assert.ok(id&&session)
 await call('teacher','save',{p:{id,title:'Integration '+run,min:10,live:true,qs:[{mode:'text',text:'1+1?',options:['1','2','3','4'],key:'B',points:4,subject:'Math'}]}})
 assert.ok((await call('student','list')).list.some(t=>t.id===id&&t.maxMarks===4&&!t.deferred))
 assert.equal((await call('student','start')).data.qs[0].key,undefined)
 const a={0:{v:'B'}}
 await call('student','saveAnswers',{a})
 assert.equal((await call('student','submit',{a})).score,4)
 for(const who of ['student','teacher'])assert.ok((await call(who,'list')).rows.some(r=>r.pid===id&&r.score===4&&Number(r.attempted)===1))
 await call('teacher','pause')
 await call('teacher','release')
 assert.equal((await call('student','study')).tests[0].id,id)
 assert.equal((await call('student','subjectPercentiles')).breakdown.Math.percentile,100)
 console.log('PASS: release, notebook, subject percentile')
 console.log('PASS: health, paper, join, hidden key, save, submit, student and teacher results')
 const pyq=(who,event,a,p)=>call(who,'pyq',{event,code,a,p})
 code=(await pyq('host','create',null,{mode:'group',minutes:10,count:1})).code
 const players=['host','a','b','c']
 await Promise.all(players.slice(1).map(w=>pyq(w,'join')))
 const start=await pyq('host','start')
 assert.equal(start.players.length,4)
 const q=start.questions[0]
 await Promise.all(players.map(w=>pyq(w,'finish',{[q.n]:q.num?'2':'B'})))
 const end=await pyq('host','poll')
 assert.ok(end.over&&end.players.length===4&&end.players.every(x=>x.done&&x.attempted===1))
 console.log('PASS: parallel PYQ joins and four simultaneous finishes')
} finally {
 const keys=['paper-session:'+session,'paper-key:'+id,'session:'+id+':'+run+'-student','pyq:'+code].filter(k=>!k.includes('undefined'))
 await sql.transaction([sql`delete from teacher_classes where uid=${run+"-teacher"}`,sql`delete from arena_settings where id=any(${keys}::text[])`,sql`delete from papers where id=${id??''} and (data->>'title'=${'Integration '+run} or data->>'title'='Untitled test')`])
}
