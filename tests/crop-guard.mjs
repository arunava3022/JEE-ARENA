import assert from 'node:assert/strict'
import {streamDivider,checkCrop,validParts,cutThroughInk} from '../public/reader/crop-check.mjs'
const word=(t,x,y,w=28)=>({t,x,y,w,h:16})
const words=[word('1.',100,50),word('2.',100,170),word('7.',602,60),word('8.',602,250),word('text',220,55,345)]
const x=streamDivider(words,1000)
assert(x>565&&x<602)
assert.equal(streamDivider(words.slice(0,2),1000),0)
const cut={n:2,box:[0,0,800,280],parts:[[0,0,800,80],[30,80,750,50],[30,130,750,50],[30,180,750,50],[30,230,750,50]]}
const rows=[{y:91,items:[word('(a) 0',30,91),word('10.Three identical shells',455,91,270)]}]
assert(checkCrop(cut,rows,null))
rows[0].items[1].t='10.25'
assert.equal(checkCrop(cut,rows,null),'')
assert(validParts(cut.box,cut.parts))
assert(!validParts(cut.box,[...cut.parts.slice(0,4),[30,220,750,50]]))
assert(!validParts(cut.box,[...cut.parts.slice(0,4),[30,230,780,50]]))
const dirty=cutThroughInk({getImageData(){const data=new Uint8Array(8000).fill(255);data.fill(12,8*100,8*119);return {data}}},800,1000,'left')
assert(dirty(cut.box))
assert(!dirty([0,280,800,280]))
console.log('Passed neighbouring question, clipped edge and overlap checks')
const {clearDivider}=await import('../public/reader/crop-check.mjs')
const corrected=clearDivider({getImageData(x,y,w,h){
 const data=new Uint8Array(w*h*4)
 for(let r=0;r<h;r++)data.fill(255,(r*w+520-x)*4,(r*w+550-x)*4)
 return {data}
}},1000,900,500)
assert(corrected>=520&&corrected<550)
