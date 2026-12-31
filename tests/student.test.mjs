import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const src=stripTypeScriptTypes(readFileSync(new URL('../worker/student.ts',import.meta.url),'utf8'))
const {studentRequest}=await import('data:text/javascript,'+encodeURIComponent(src))
const origin='https://student.example'
const visit=(path,headers={},method='GET')=>studentRequest(new Request(origin+path,{method,headers}))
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
