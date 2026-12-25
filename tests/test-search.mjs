import assert from 'node:assert/strict'
import {filterTests} from '../app/test-search.mjs'
const tests=[{id:'abc-123',title:'JEE Mock-1',batch:'PCM',live:1},{id:'def-456',title:'JEE Mock 2',live:0}]
const find=(q,status='all')=>filterTests(tests,[{code:'PCM',title:'Winter revision'}],q,status).map(t=>t.id)
assert.deepEqual(find(''),['abc-123','def-456'])
for(const query of ['mock1','JEE 1','winter revision','PCM','https://example.com/?test=abc-123','ABC-123'])assert.deepEqual(find(query),['abc-123'])
assert.deepEqual(find('jee','0'),['def-456'])
assert.deepEqual(find('Winter','0'),[])
assert.deepEqual(find('unknown'),[])
console.log('Passed test title, link, ID, batch and status search')
