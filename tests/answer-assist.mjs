import assert from 'node:assert/strict'
import {basic,normalizeKey,modelInfo,suggest} from '../app/assist.mjs'
import {reconcileTypes,classify} from '../public/reader/types.mjs'
import {attachSolutions,matchKeys} from '../public/reader/keys.mjs'
const num={num:true},multi={multi:true}
for(let i=1;i<=4;i++){
 assert.equal(normalizeKey(i,{}),'ABCD'[i-1])
 assert.equal(normalizeKey(i,num),String(i))
}
assert.equal(normalizeKey('1, 3 & 4',multi),'ACD')
for(const x of ['5','2,3','-1','A2','0'])assert.equal(normalizeKey(x,{}),'')
assert.equal(normalizeKey('−3.5',num),'-3.5')
assert.equal(basic(num,'Q21. Solve this unclear question'),undefined)
assert.equal(basic(num,'Q21. Find 2x + 3 = 17').key,'7')
assert.equal(basic(num,'Q1. Calculate 2 × (4 + 6) - 5').key,'15')
assert.equal(basic({},'Q2. Evaluate 3^2 (1) 7 (2) 9 (3) 3 (4) 8').key,'B')
assert.equal(basic({},'2+2',['3','4','5','4']),undefined)
assert.equal(basic(num,'1/0'),undefined)
const q={n:21,box:[0,0,100,100],check:true,num:false,multi:false,parts:[],key:''}
const other={...q,n:22,parts:[1,2,3,4,5]}
const pages=[{rows:[{text:'Questions 21 to 25 are numerical value type.'}],cuts:[]},{rows:[{text:'Find the speed',y:10}],cuts:[q,other]}]
reconcileTypes(pages)
assert(q.num&&!q.check)
assert(other.check&&!other.num)
const cuts=[{n:1},{n:2,multi:true},q]
matchKeys([{pageNo:2,cuts,rows:[{text:'Answer Key'},{text:'1: 3 2: 1,4 21: 2'}]}])
assert.deepEqual(cuts.map(q=>q.key),['C','AD','2'])
attachSolutions([{cuts}],[{pageNo:3,rows:[{text:'1. (2)'},{text:'21. (2)'}]}])
assert(!cuts[0].key&&cuts[0].keyIssue)
assert.equal(q.key,'2')
assert.equal((await modelInfo()).state,'unavailable')
const run=(c={})=>suggest(c,'Find the mass',null,null,{state:'available'},new AbortController().signal)
let answer='{"answer":"2","reason":"Mass from force divided by acceleration"}'
globalThis.LanguageModel={create:async()=>({prompt:async()=>answer,destroy(){}})}
assert.equal((await run()).key,'B')
assert.equal((await run(num)).key,'2')
assert.equal(await run({check:true}),undefined)
assert.equal(await run({key:'D'}),undefined)
answer='UNKNOWN'
assert.equal(await run(),undefined)
console.log('Passed answer mapping, printed keys, section conflicts, calculations and simulated model tests')

const {reconcileSequence}=await import('../public/reader/sequence.mjs')
const rows=Array.from({length:75},(_,i)=>({text:(i+1)+'. ('+(i%25<20?'2':i===72?'3':'12.00')+')'}))
const mock=[{w:800,rows:[],cuts:rows.map((_,i)=>({n:i+1,x:20,box:[0,i*100,800,100],subject:'S'+Math.floor(i/25),parts:i%25<20?[1,2,3,4,5]:[],num:false,check:true}))}]
for(const j of [47,22])mock[0].cuts.splice(j,0,{n:98,x:115,box:[0,j*100-20,800,20],parts:[]})
assert.equal(mock[0].cuts.length,77)
const solutions=[{rows,pageNo:1}]
assert.deepEqual(reconcileSequence(mock,solutions),{expected:75,removed:2})
attachSolutions(mock,solutions,'Auto',true)
assert.equal(mock[0].cuts.filter(c=>c.num).length,15)
assert.equal(mock[0].cuts.filter(c=>c.key==='B').length,60)
assert.equal(mock[0].cuts[72].key,'3')
assert.equal(mock[0].cuts.filter(c=>c.key).length,75)
console.log('Passed 77-cut regression and numerical block checks')
