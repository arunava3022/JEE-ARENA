import assert from 'node:assert/strict'
import {pageDivider} from '../public/reader/columns.mjs'
function raster(bands,heading=false){
 return {getImageData(x,y,w,h){
 const data=new Uint8Array(w*h*4).fill(255)
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
 const a=x+i,b=y+j
 if(heading&&b>150&&b<180||bands.some(([l,r,offset])=>a>=l&&a<r&&(b+offset)%23<7))
 data.fill(40,(j*w+i)*4,(j*w+i)*4+3)
 }
 return {data}
 }}
}
// A scanned page with offset lines and only the first column numbered in text.
const scan=raster([[80,352,0],[395,660,10]],true)
const numbers=[1,2,3,4,5].map((n,i)=>({t:n+'.',x:82,w:12,y:200+100*i}))
for(const words of [[],numbers]){
 const x=pageDivider(scan,758,718,words)
 assert(x>352&&x<395)
}
assert.equal(pageDivider(scan,758,718,[],1),0)
const single=raster([[110,688,0]])
assert.equal(pageDivider(single,758,718),0)
assert.equal(pageDivider(single,758,718,[],2),379)
assert.equal(pageDivider(single,758,718,[],0,379),0)
assert.equal(pageDivider(raster([]),758,718),0)
const shifted=pageDivider(raster([[75,397,0],[430,710,6]]),758,718)
assert(shifted>=397&&shifted<430)
console.log('Passed image-only, partial numbering, shifted gutter, single page and override tests')
const {besideFigure}=await import('../public/reader/columns.mjs')
const parts=[[0,0,800,100],...[100,150,200,250].map(y=>[50,y,750,50])]
const diagram={getImageData(x,y,w,h){
 const data=new Uint8Array(w*h*4).fill(255)
 for(let j=0;j<h;j++){
  if(j%50<20)data.fill(0,(j*w+60)*4,(j*w+290)*4)
  if(j>14&&j<180)data.fill(0,(j*w+550)*4,(j*w+554)*4)
 }
 return {data}
}}
assert(besideFigure(diagram,[0,0,800,300],parts))
assert(parts.slice(1).every(p=>p[0]+p[2]<550))
assert.equal(parts[0][3],300)
console.log('Passed side diagram protection')
