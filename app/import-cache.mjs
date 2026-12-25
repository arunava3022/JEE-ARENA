// Only opened from the authorised draft editor. Keep large, immutable
// page rasters and PDF files separate from frequent answer edits.
let connection
function database(){
 if(!connection)connection=new Promise((resolve,reject)=>{
  const req=indexedDB.open('arena-imports',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('imports')
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result
   db.onversionchange=()=>{db.close();connection=null}
   resolve(db)
  }
 }).catch(e=>{connection=null;throw e})
 return connection
}
async function run(mode,action){
 const db=await database()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('imports',mode)
  let result
  tx.oncomplete=()=>{try{resolve(result())}catch(e){reject(e)}}
  tx.onabort=()=>reject(tx.error||Error('Storage unavailable'))
  try{result=action(tx.objectStore('imports'))}catch(e){tx.abort();reject(e)}
 })
}
export function saveImport(id,state,writeSource){
 return run('readwrite',s=>{
  const {pages,file,solFile,...meta}=state
  if(writeSource)s.put({file,solFile,pages:pages.map(({cuts,...base})=>base)},'src:'+id)
  s.put({...meta,cuts:pages.map(p=>p.cuts),time:Date.now()},id)
  return ()=>true
 })
}
export function loadImport(id,summary=false){
 return run('readonly',s=>{
  const info=s.get(id),source=summary?null:s.get('src:'+id)
  return ()=>{
   const meta=info.result
   if(!meta||summary)return meta
   const {cuts,...rest}=meta
   const data=source.result
   if(!data||data.pages.length!==cuts.length)throw Error('Incomplete preview')
   return {...rest,...data,pages:data.pages.map((p,i)=>({...p,cuts:cuts[i]}))}
  }
 })
}
export function clearImport(id){
 return run('readwrite',s=>{s.delete(id);s.delete('src:'+id);return ()=>true})
}
export function savedImports(){
 return run('readonly',s=>{
  const keys=s.getAllKeys()
  return ()=>new Set(keys.result.filter(id=>!String(id).startsWith('src:')))
 })
}
