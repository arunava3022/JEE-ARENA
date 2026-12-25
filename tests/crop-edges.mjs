import assert from 'node:assert/strict'
import {shiftEdge} from '../app/crop-edge.mjs'
import {trimBottom} from '../public/reader/edges.mjs'
const box=[10,15,90,120]
assert.deepEqual(shiftEdge(box,0,8,100,135),[18,15,82,120])
assert.deepEqual(shiftEdge(box,1,-8,100,135),[10,7,90,128])
assert.equal(shiftEdge(box,2,8,100,135),null)
assert.equal(shiftEdge(box,3,-110,100,135),null)
const pixels=new Uint8Array(90*120*4).fill(255)
const ctx={getImageData:()=>({data:pixels})}
assert.equal(trimBottom(ctx,box),120)
pixels[4*(90*58+89)]=0
assert.equal(trimBottom(ctx,box),75)
assert.ok(trimBottom(ctx,box,[[0,60,40,50]])>=110)
pixels[4*(90*119)]=0
assert.equal(trimBottom(ctx,box),120)
