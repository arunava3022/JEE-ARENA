import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import {play} from '../app/api/pyq.mjs'
const bank=JSON.parse(fs.readFileSync('app/api/bank.json'))
const db=new DatabaseSync(':memory:')
db.exec('create table arena_settings(id text primary key,value text)')
function sql(query,...args){
 const s=db.prepare(query)
 return {first:()=>s.get(...args),run:()=>s.run(...args)}
}
const run=(...args)=>play(bank,sql,...args)
assert.equal(bank.length,12677)
assert.equal(bank.slice(0,75).filter(q=>q.num).length,15)
for(const q of bank.slice(0,75))assert(fs.existsSync('public/pyq/'+q.n+'.jpg'))
assert((await run('1','bank')).bank.every(q=>!q.key))
const cfg={paper:bank[0].paper,mode:'group',minutes:5,count:10}
const lobby=await run('1','create',null,cfg)
const c=lobby.code
assert(!lobby.questions.length)
assert((await run('1','start',c)).error)
await Promise.all(['2','3'].map(x=>run(x,'join',c)))
assert((await run('2','start',c)).error)
const round=await run('1','start',c)
assert.equal(round.players.length,3)
assert.equal(new Set(round.questions.map(q=>q.n)).size,10)
assert(round.questions.every(q=>!q.key))
assert((await run('4','join',c)).error)
assert.deepEqual((await run('2','poll',c)).questions,round.questions)
const q=round.questions[0],a={[q.n]:bank[q.n-1].key}
await run('1','save',c,{},a)
assert.deepEqual((await run('1','poll',c)).mine,a)
assert.deepEqual((await run('2','poll',c)).mine,{})
for(const id of ['1','2'])assert(!(await run(id,'finish',c,{},a)).questions[0].key)
let res=await run('3','finish',c,{}, {})
assert.deepEqual(res.players.map(x=>x.score),[4,4,0])
assert(res.over&&res.questions.every(q=>q.key))
const solo=await run('1','create',null,{...cfg,mode:'solo',chapter:'Geometrical Optics',count:2})
assert(solo.questions.every(q=>q.chapter==='Geometrical Optics'))
assert((await run('2','join',solo.code)).error)
const t=Date.now;Date.now=()=>solo.deadline+1
assert((await run('1','poll',solo.code)).over)
Date.now=t
const r=await run('1','create',null,{...cfg,mode:'practice',count:75})
const x=await run('1','check',r.code,{}, {71:'500',1:'D'})
assert.equal(x.questions.find(q=>q.n===71).points,4)
assert.equal(x.questions.find(q=>q.n===1).points,-1)
assert.equal(x.questions.filter(q=>q.key).length,2)
console.log('Passed PYQ bank, 3-player room, practice and timed solo tests')
assert.equal(new Set(bank.map(q=>q.paper)).size,174)
assert.equal(bank.filter(q=>q.key).length,12635)
const chunks=new Map()
for(const [i,x] of bank.entries()){
 assert.equal(x.n,i+1)
 const j=Math.floor(x.n/60)
 if(!chunks.has(j))chunks.set(j,JSON.parse(fs.readFileSync('public/questions/'+j+'.json')))
 const [stem,opts,url]=chunks.get(j)[x.n]
 assert(url.startsWith('https://questions.examside.com/'))
 if(x.key){assert(stem);assert.equal(opts.length,x.num?0:4);assert(opts.every(Boolean))}
 assert(!/<(script|iframe|object|svg)|\son\w+=/i.test([stem,...opts].join('')))
}
for(let year=2016;year<=2026;year++)for(const subject of ['Physics','Chemistry','Mathematics']){
 const r=await run('1','create',null,{year,subject,mode:'solo',minutes:5,count:10})
 assert.equal(r.questions.length,10)
 assert(r.questions.every(q=>q.subject===subject&&q.year===year&&!q.key&&!q.spec))
}
for(const v of [bank.find(q=>q.spec?.kind==='range'),bank.find(q=>q.spec?.kind==='set'),bank.find(q=>q.multi)]){
 const r=await run('1','create',null,{selected:v.n,mode:'practice',minutes:1,count:1})
 const value=String(v.spec?.min??v.spec?.values[0]??v.key[0])
 const end=await run('1','check',r.code,{}, {[v.n]:value})
 assert.equal(end.questions[0].points,4)
}
console.log('Passed all 33 subject/year filters, every content reference and scoring variants')
