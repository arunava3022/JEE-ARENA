import assert from 'node:assert/strict'
import {studentCanSee} from '../app/visibility.mjs'
import {scanMetadata,recognizedWords} from '../public/reader/metadata.mjs'
const t={id:'paper',live:1}
const visible=(patch,target='',groups=[],rows=[])=>studentCanSee({...t,...patch},target,groups,rows)
assert(!visible({}))
assert(visible({},'paper'))
assert(visible({listed:1}))
assert(!visible({listed:1,live:0}))
assert(!visible({listed:1},'other'))
assert(!visible({listed:1,batch:'class'},'paper'))
assert(visible({batch:'class'},'',[{code:'class'}]))
assert(visible({},'',[],[{pid:'paper',mine:true}]))
const word={bbox:{x0:8,x1:26,y0:16,y1:26},text:'foo'}
assert.deepEqual(recognizedWords({blocks:[{paragraphs:[{lines:[{words:[word]}]}]}]}),recognizedWords({words:[word]}))
const page={pageNo:3,ocr:true,rows:['Q4','AB','CD','XX'].map((text,i)=>({text,y:10+20*i,h:10,at:[11,51]}))}
const meta=scanMetadata(page,{n:4,box:[10,10,80,60],parts:[[0,0,80,20],[0,20,40,20],[40,20,40,20],[0,40,40,20],[40,40,40,20]]})
assert.equal(meta.stem,'Q4')
assert.deepEqual(meta.choices,['A','B','C','D'])
console.log('Passed student visibility, OCR extraction and four-choice layout tests')
