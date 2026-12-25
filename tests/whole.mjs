import assert from 'node:assert/strict'
import {crossesPrint,useWhole} from '../public/reader/whole.mjs'
import {attachSolutions} from '../public/reader/keys.mjs'
const box=[0,0,500,300],parts=[[0,0,500,100],[0,100,250,100],[250,100,250,100],[0,200,250,100],[250,200,250,100]]
const ctx={getImageData(x,y,w,h){const data=new Uint8Array(w*h*4).fill(255);if(x===249)data.fill(0);return {data}}}
assert(crossesPrint(ctx,box,parts))
const base={box,parts,n:1,subject:'Physics',num:false,check:false,key:''}
const rows=[{y:50,text:'Pick one (a) one (b) two (c) three (d) four'}]
const clear={...base};useWhole(clear,rows);assert.equal(clear.parts.length,5)
for(const cause of [{sideFigure:true},{check:true},{inferred:true,check:true}]){
 const c={...base,...cause}
 useWhole(c,rows)
 assert.equal(c.parts.length,5)
 assert.equal(c.check,!!cause.check)
}
for(const cause of [{inkRisk:true},{parts:[],check:true,reason:'Check choice boundaries.'}]){
 const c={...base,...cause}
 useWhole(c,rows)
 assert.deepEqual(c.parts,[])
 assert.equal(c.box,box)
 assert(!c.check)
 attachSolutions([{cuts:[c]}],[{pageNo:1,rows:[{text:'1. (2)'}]}])
 assert.equal(c.key,'B')
}
const unknown={...base,parts:[],check:true}
useWhole(unknown,[])
assert(unknown.check)
const num={...base,num:true,parts:[]}
useWhole(num,rows)
assert(!num.whole&&num.num)
const multi={...base,multi:true,inkRisk:true}
useWhole(multi,rows)
assert(multi.whole&&multi.multi)
console.log('Passed whole image, split choice, key, numerical and multi-select checks')
