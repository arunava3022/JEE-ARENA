import assert from 'node:assert/strict'
import {attachPublishedSolutions} from '../public/reader/keys.mjs'

const questions=[
 {subject:'Physics',num:false,multi:false,source:{number:1}},
 {subject:'Physics',num:true,multi:false,source:{number:2}},
 {subject:'Chemistry',num:false,multi:false,source:{number:3}},
 {subject:'Mathematics',num:false,multi:true,source:{number:4}},
]
const extra=[{pageNo:8,rows:[
 {text:'Answer Key'},
 {text:'Physics'},
 {text:'1. B'},
 {text:'2. 42'},
 {text:'Chemistry'},
 {text:'3. A'},
 {text:'Mathematics'},
 {text:'4. A,C'},
]}]
const found=attachPublishedSolutions(questions,extra)
assert.deepEqual(found.map(x=>x.key),['B','42','A','AC'])
assert.equal(found[0].keySource,8)
assert.equal(attachPublishedSolutions([{subject:'Physics',num:false,multi:false,source:{number:99}}],extra)[0].key,'')
console.log('Published answer-key PDF matching passed: MCQ, numerical, multiple-correct, subject sections and unmatched question.')
