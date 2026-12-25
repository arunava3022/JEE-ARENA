import assert from 'node:assert/strict'
import {saveImport,loadImport,clearImport,savedImports} from '../app/import-cache.mjs'
// Exercise the IndexedDB request/transaction contract with structured copies.
const records=new Map()
const store={
 get:key=>({result:structuredClone(records.get(key))}),
 put:(value,key)=>records.set(key,structuredClone(value)),
 delete:key=>records.delete(key),
 getAllKeys:()=>({result:[...records.keys()]})
}
globalThis.indexedDB={open(){
 const req={result:{transaction(){
  const tx={objectStore:()=>store}
  queueMicrotask(()=>tx.oncomplete())
  return tx
 }}}
 queueMicrotask(()=>req.onsuccess())
 return req
}}
const data={file:new Blob(['pdf']),pages:[{url:'data:image/jpeg;base64,AAA',rows:[],cuts:[{key:'',box:[1,2,3,4]}]}],idx:0,batch:'a',title:'Physics',wholePaper:false}
await saveImport('test',data,true)
data.pages[0].cuts[0].key='B'
assert.equal((await loadImport('test')).pages[0].cuts[0].key,'')
data.pages[0].cuts[0].upload={key:'image1',bounds:'1,2,3,4'}
await saveImport('test',data,false)
const restored=await loadImport('test')
assert.deepEqual(restored.pages,data.pages)
assert.equal(await restored.file.text(),'pdf')
assert.equal(await loadImport('different'),undefined)
assert.deepEqual([...await savedImports()],['test'])
await clearImport('test')
assert.equal(records.size,0)
console.log('Passed local import save, edits, upload resume, draft isolation and cleanup')
