import {neon} from '@neondatabase/serverless'
import {createHash,randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
export async function combined(base){
 const url=process.env.DATABASE_URL
 assert.equal(new URL(url).hostname,process.env.ARENA_TEST_HOST)
 const db=neon(url)
 const run=randomUUID()
 const keys=[],hash=x=>createHash('sha256').update(x).digest('hex')
 let id
 const cookies=()=>new Map()
 function person(role) {
   const jar=cookies()
   let paper=''
   async function request(path,body){
     const headers={origin:base.origin,'content-type':'application/json','x-arena-mode':role,'x-teacher-session':paper,cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')}
     if(!body)delete headers['x-arena-mode']
     const res=await fetch(new URL(path,base),{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined})
     for(const cookie of res.headers.getSetCookie()){
       const [k,v]=cookie.split(';')[0].split('=')
       if(k==='__Host-arena-workspace'&&v)keys.push('workspace-session:'+hash(v))
       jar.set(k,v)
     }
     if(!body){await res.text();return res.status}
     if(res.status>=500)throw Error(path+' '+body.op+' '+res.status)
     const obj=await res.json()
     if(obj.accessToken){paper=obj.accessToken;keys.push('paper-session:'+paper)}
     return obj
   }
   const account=(op,args={})=>request('/workspace',{op,...args})
   const api=(op,args={})=>request('/api',{op,id,token:run,...args})
   async function create(label){
     const result=await account('create',{name:label})
     assert.ok(result.key)
     keys.push('workspace-key:'+hash(result.key.slice(4).replaceAll('-','')))
     assert.equal((await account('login',{key:result.key})).name,label)
     return result.key
   }
   return {request,account,api,create}
 }
 try{
   const one=person('teacher'),two=person('teacher'),student=person('student')
   const [key]=await Promise.all([one.create('Demo A'),two.create('Demo B')])
   assert.equal(await student.request('/'),200)
   id=(await one.api('newPaper')).id
   assert.ok(id)
   keys.push('paper-key:'+id)
   const code=id.replaceAll('-','').slice(0,12).toUpperCase()
   assert.ok((await student.api('resolveTest',{code})).error)
   assert.ok((await two.api('openPaper')).error)
   assert.equal((await two.api('list')).list.some(x=>x.id===id),false)
   console.log('PASS: two private teachers, draft unavailable by code')
   const p={id,title:'Integration '+run,min:10,live:true,qs:[{mode:'text',text:'1+1?',options:['1','2','3','4'],key:'B',subject:'Math'}]}
   assert.equal((await one.api('save',{p})).error,undefined)
   assert.equal((await student.api('resolveTest',{code})).id,id)
   assert.equal((await two.api('list')).list.some(x=>x.id===id),false)
   assert.equal((await student.api('start')).data.qs[0].key,undefined)
   assert.equal((await student.api('submit',{a:{0:{v:'B'}}})).score,4)
   console.log('PASS: published code, hidden key and correct student grade')
   await one.account('logout')
   assert.ok((await one.api('list')).error)
   const fresh=person('teacher')
   assert.equal((await fresh.account('login',{key})).name,'Demo A')
   assert.ok((await fresh.api('openPaper')).accessToken)
   assert.ok((await fresh.api('list')).rows.some(row=>row.pid===id&&row.score===4))
   console.log('PASS: sign out, reopen with key, teacher results')
 }finally{
   if(keys.length)await db.transaction([
    db`delete from arena_settings where id=any(${keys}::text[]) or starts_with(id,${'session:'+(id||run)+':'})`,
    db`delete from papers where id=${id||run} and data->>'title' in ('Untitled test',${'Integration '+run})`
   ])
 }
}
