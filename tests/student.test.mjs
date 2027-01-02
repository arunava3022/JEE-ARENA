import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
let db=async()=>[]
const src=stripTypeScriptTypes(readFileSync(new URL('../worker/student.ts',import.meta.url),'utf8')).replace(/^import .*neondatabase.*$/m,'const neon=()=>globalThis.studentTestSql')
globalThis.studentTestSql=(...args)=>db(...args)
const {studentRequest}=await import('data:text/javascript,'+encodeURIComponent(src))
const origin='https://student.example'
const visit=(path,headers={},method='GET')=>studentRequest(new Request(origin+path,{method,headers}),{})
test('independent students retain an opaque identity across requests',async()=>{
 const a=await visit('/?student=1'),b=await visit('/?test=one')
 const id=r=>r.request.headers.get('oai-authenticated-user-id')
 assert.notEqual(id(a),id(b))
 assert.match(a.cookie,/HttpOnly; Secure; SameSite=Lax/)
 const next=await visit('/api',{cookie:a.cookie.split(';')[0],origin,'x-teacher-session':'fake','oai-authenticated-user-id':'fake'},'POST')
 assert.equal(id(next),id(a))
 assert.equal(next.request.headers.get('x-arena-mode'),'student')
 assert.equal(next.request.headers.has('x-teacher-session'),false)
 assert.equal(next.request.headers.has('cookie'),false)
})
test('student host rejects cross-site posts, missing credentials and teacher mode',async()=>{
 assert.match((await visit('/?teacher=1')).request.headers.get('oai-authenticated-user-id'),/^student-/)
 assert.equal((await visit('/api',{origin,'x-arena-mode':'teacher'},'POST')).status,403)
 assert.equal((await visit('/api',{origin},'POST')).status,401)
 assert.equal((await visit('/api',{origin:'https://other.example'},'POST')).status,403)
})
test('registration keeps guest identity and logout revokes the session',async()=>{
 const guest=await visit('/')
 const uid=guest.request.headers.get('oai-authenticated-user-id')
 let session
 db=async ([query],...args)=>{
  if(query.includes('insert into student_accounts')){
   assert.equal(args[1],uid)
   session=args[3]
   return [{uid}]
  }
  if(query.includes('set session_hash=null'))session=null
  if(query.includes('select username')&&session&&args[0]===session)return [{uid,username:'demo',active:true}]
  return []
 }
 const control=(cookie,op)=>studentRequest(new Request(origin+'/student-account',{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({op,username:'demo',password:'example123'})}),{})
 const response=await control(guest.cookie.split(';')[0],'create')
 const cookie=response.headers.get('set-cookie').split(';')[0]
 const signed=await visit('/api',{cookie})
 assert.equal(signed.request.headers.get('oai-authenticated-user-id'),uid)
 assert.equal(signed.request.headers.get('oai-authenticated-user-full-name'),'demo')
 await control(cookie,'logout')
 assert.equal((await visit('/api',{cookie})).status,401)
})
