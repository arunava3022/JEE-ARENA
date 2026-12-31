import {neon} from '@neondatabase/serverless'
import {createHash,randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
export async function combined(base){
 const url=process.env.DATABASE_URL
 assert.equal(new URL(url).hostname,process.env.ARENA_TEST_HOST)
 const db=neon(url)
 const run=randomUUID()
 const users=[],keys=[],hash=x=>createHash('sha256').update(x).digest('hex')
 let id,classCode,secondCode
 const cookies=()=>new Map()
 function person(role) {
   const jar=cookies()
   let paper=''
   async function request(path,body){
     const headers={origin:base.origin,'x-student-test':role==='student'&&id?id:'','content-type':'application/json','x-arena-mode':role,'x-teacher-session':paper,cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')}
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
     const credentials={username:'demo_'+randomUUID().replaceAll('-','').slice(0,20),password:randomUUID()}
     users.push(credentials.username)
     const result=await account('create',{name:label,...credentials})
     assert.equal(result.name,label)
     assert.equal(result.key,undefined)
     return credentials
   }
   return {request,account,api,create}
 }
 try{
   const one=person('teacher'),two=person('teacher'),student=person('student')
   const [credentials]=await Promise.all([one.create('Demo A'),two.create('Demo B')])
   const guest=person('teacher')
   assert.ok((await guest.account('create',credentials)).error)
   assert.ok((await guest.account('login',{...credentials,password:randomUUID()})).error)
   assert.ok((await guest.api('list')).error)
   assert.ok((await one.api('setClassPassword',{password:credentials.password})).error)
   const legacy='teacher-'+randomUUID(),key=hash(randomUUID()).slice(0,40)
   const legacyId='workspace-key:'+hash(key)
   keys.push(legacyId)
   await db`insert into arena_settings(id,value) values(${legacyId},${JSON.stringify({uid:legacy,name:'Migration'})}::jsonb)`
   const username='old_'+key.slice(0,20)
   users.push(username)
   const move={key,username,password:randomUUID()}
   assert.equal((await guest.account('transfer',move)).name,'Migration')
   assert.equal((await db`select username from teacher_accounts where uid=${legacy}`)[0].username,username)
   assert.ok((await guest.account('transfer',{...move,username:username+'x'})).error)
   console.log('PASS: unique username, wrong password, separate passwords and one-time migration')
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
   const password=randomUUID()
   assert.ok((await one.api('save',{p})).error)
   classCode=(await one.api('setClassPassword',{password})).code
   secondCode=(await two.api('setClassPassword',{password:randomUUID()})).code
   assert.match(classCode,/^[0-9A-F]{10}$/)
   assert.notEqual(classCode,secondCode)
   assert.equal((await one.api('save',{p})).error,undefined)
   const locked=await student.api('list')
   assert.equal(locked.lockedClass.code,classCode)
   assert.equal(locked.list.length,0)
   assert.ok((await student.api('start')).error)
   assert.ok((await student.api('unlockClass',{classCode,password:randomUUID()})).error)
   assert.ok((await student.api('unlockClass',{classCode:secondCode,password})).error)
   assert.equal((await student.api('unlockClass',{classCode,password})).code,classCode)
   assert.ok((await student.api('list')).list.some(t=>t.id===id))
   console.log('PASS: locked link and code, incorrect and cross-class passwords rejected, correct password grants access')
   assert.equal((await student.api('resolveTest',{code})).id,id)
   assert.equal((await two.api('list')).list.some(x=>x.id===id),false)
   assert.equal((await student.api('start')).data.qs[0].key,undefined)
   assert.equal((await student.api('submit',{a:{0:{v:'B'}}})).score,4)
   console.log('PASS: published code, hidden key and correct student grade')
   const next=randomUUID()
   assert.equal((await one.api('setClassPassword',{password:next})).code,classCode)
   assert.ok((await student.api('list')).lockedClass)
   assert.ok((await student.api('unlockClass',{classCode,password})).error)
   assert.equal((await student.api('unlockClass',{classCode,password:next})).code,classCode)
   await student.api('leaveClass',{classCode})
   assert.ok((await student.api('list')).lockedClass)
   console.log('PASS: password rotation and leave revoke access')
   await one.account('logout')
   assert.ok((await one.api('list')).error)
   const fresh=person('teacher')
   assert.equal((await fresh.account('login',{...credentials,username:credentials.username.toUpperCase()})).name,'Demo A')
   assert.ok((await fresh.api('openPaper')).accessToken)
   assert.ok((await fresh.api('list')).rows.some(row=>row.pid===id&&row.score===4))
   console.log('PASS: sign out, reopen with username and password, teacher results')
 }finally{
   if(users.length)await db.transaction([
    db`delete from teacher_classes where code in (${classCode||''},${secondCode||''}) and uid in (select uid from teacher_accounts where username=any(${users}::text[]))`,
    db`delete from teacher_accounts where username=any(${users}::text[])`,
    db`delete from arena_settings where id=any(${keys}::text[]) or starts_with(id,${'session:'+(id||run)+':'})`,
    db`delete from papers where id=${id||run} and data->>'title' in ('Untitled test',${'Integration '+run})`
   ])
 }
}
