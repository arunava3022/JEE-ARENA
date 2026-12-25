import assert from 'node:assert/strict'
import {questionTop,plainNumbers} from '../public/reader/boundaries.mjs'
import {options,numericChoices} from '../public/reader/markers.mjs'
const row=(text,y,x=20)=>({text,y,h:20,at:Array.from(text,(_,i)=>x+10*i),items:[{x,y,h:20,w:text.length*10,t:text}]})
// Q56 has a stacked exponent beginning 31 pixels above its question number.
const ctx={getImageData(x,y,w,h){
 const data=new Uint8Array(w*h*4).fill(255)
 for(let i=0;i<h;i++)if(i+y<1040||i+y>=1069)data.fill(0,i*w*4,(i+1)*w*4)
 return {data}
}}
const top=questionTop(ctx,800,row('56. Let x',1100),811,[row('(4) previous option',1013),row('1',1069,470),row('dy',1088,380)])
assert(top>1040&&top<1069)
const mixed=[row('Q1. Choose:',20),row('1) Red',60),row('2) Blue',100),row('3) White',140),row('Q2. Next',180),row('4) Green',220)]
assert.equal(numericChoices(mixed,800,300).size,0)
assert.deepEqual(options(mixed,[0,10,800,160]),[])
mixed.splice(4,0,row('4) Green',170))
assert.equal(numericChoices(mixed,800,300).size,4)
const parts=options(mixed,[0,10,800,175])
assert.equal(parts.length,5)
assert(parts.every(([x,y,w,h])=>x>=0&&y>=0&&x+w<=800&&y+h<=175))
const plain=[1,2,3].map(n=>({...row(n+' Find the distance',n*100),items:[{t:String(n)}]}))
assert.equal(plainNumbers(plain,800).size,3)
assert.equal(plainNumbers([plain[0]],800).size,0)
console.log('Passed stacked fractions, missing options, bare numbers and bounded option groups')
