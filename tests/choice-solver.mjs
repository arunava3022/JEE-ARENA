import assert from 'node:assert/strict'
import {options} from '../public/reader/markers.mjs'
import {basic,suggest} from '../app/assist.mjs'
import {parseReview,solveInput,forReview} from '../app/solve-input.mjs'
const line=(y,...cells)=>{
 const items=cells.map((t,i)=>({x:20+180*i,y,h:16,t,w:t.length*8}))
 return {y,h:16,items,text:cells.join(' '),at:items.flatMap(it=>Array.from(it.t+' ',(_,k)=>it.x+8*k))}
}
const area=[0,0,800,300]
const stem=line(12,'Q1. Evaluate 2 + 3')
for(const values of [['A)2','B)3','C)5','D)10'],['①2','②3','③5','④10'],['(1) 2','(2) 3','(3) 5','(4) 10'],['2','3','5','10'],['x=1','x=2','x=3','x=4']]){
 const rows=[stem,line(100,...values)],report={}
 const parts=options(rows,area,null,report)
 assert.equal(parts.length,5,values.join('/'))
 for(const [i,part] of parts.slice(1).entries()){
 const [x,y,w,h]=part,item=rows[1].items[i]
 assert(item.x>=x&&item.x+item.w<=x+w&&item.y>=y&&item.y+item.h<=y+h)
 }
 if(!values[0].startsWith('x')){
 const {text,choices}=solveInput({stem:stem.text,choices:values})
 assert.equal(basic({},text,choices).key,'C')
 }
}
const numeric=[stem,line(90,'2','3'),line(130,'5','10')]
const report={}
assert.equal(options(numeric,area,null,report).length,5)
assert(report.inferred)
const statements=[stem,...Array.from('ABCD',(a,i)=>line(40+25*i,'('+a+') statement')),line(160,'Choose the correct option'),line(200,'(1) A only','(2) B only'),line(240,'(3) A and C','(4) D only')]
const parts=options(statements,area)
assert.equal(parts.length,5)
assert(parts[0][3]>175)
assert.equal(options([stem,line(100,'(1) 2','(2) 3','(3) 5')],area).length,0)
const batch=[{id:4,c:{}},{id:5,c:{num:true}}]
assert.deepEqual(parseReview(batch,'Q4: 2 | explanation\nQ5: 2').map(x=>x.key),['B','2'])
assert.throws(()=>parseReview(batch,'Q6: A'))
assert.throws(()=>parseReview(batch,'Q4: A\nQ4: B'))
assert.equal(basic({num:true},'A Carnot engine operates between 600 K and 300 K with 500 J of work per cycle. How much heat is rejected?').key,'500')
assert.equal(basic({},'Calculate √16 + 2²',['8','4','6','7']).key,'A')
assert.equal(await suggest({key:'A'},'2+2',['3','4','5','6'],null,{state:'unavailable'}),undefined)
console.log('Passed compact numbers, equations, statements, formula math and review imports')
assert.equal(basic({},'Solve x²+2x=15',['x=1','x=3','x=4','x=5']).key,'B')
assert.equal(basic({multi:true},'Which statements are true?',['1+1=2','4²=12','2×3=6','1=0']).key,'AC')
assert.equal(basic({},'Solve x²=4',['2','-2','3','4']),undefined)

import {refineCuts} from '../public/reader/retry-options.mjs'
import {crossesPrint} from '../public/reader/whole.mjs'
for(const labels of [['A 2','B 3','C 5','D 10'],['(a) 2','(b) 3','(¢) 5','(d) 10']]){
 assert.equal(options([stem,line(100,...labels)],area,null,{}).length,5)
}
const boxTest=[0,0,500,300], areasTest=[[0,0,500,100],[0,100,250,100],[250,100,250,100],[0,200,250,100],[250,200,250,100]]
const ctxTest={getImageData(x,y,w,h){
 const data=new Uint8ClampedArray(w*h*4).fill(255)
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(x+i>=249&&x+i<=250&&y+j>=120&&y+j<=150)data[4*(j*w+i)]=0
 return {data}
}}
assert(crossesPrint(ctxTest,boxTest,areasTest))
const adjusted=refineCuts(ctxTest,boxTest,areasTest)
assert(!crossesPrint(ctxTest,boxTest,adjusted))
assert.equal(adjusted[1][2],adjusted[2][0])

const firstRead=[stem,line(100,'(1) 2','(2) 3','(3) 5','? 10')]
const secondRead=[stem,line(100,'(1) 2','(2) 3','? 5','(4) 10')]
assert.equal(options(firstRead,area,null,{}).length,0)
assert.equal(options(firstRead,area,null,{},secondRead).length,5)
assert.equal(options([stem,line(100,'(I) 2','(2) 3','(3) 5','(4) 10')],area,null,{}).length,5)
const labelled={}
assert.equal(options([stem,line(100,'A 2','B 3','C 5','D 10')],area,null,labelled).length,5)
assert(!labelled.inferred)
