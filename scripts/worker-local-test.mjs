import {Miniflare, Response} from 'miniflare'
import {randomBytes} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const config=JSON.parse(readFileSync('dist/server/wrangler.json'))
const url=process.env.DATABASE_URL
const host=new URL(url).hostname
assert.equal(host,process.env.ARENA_TEST_HOST)
const password=randomBytes(30).toString('hex')
const mf=new Miniflare({
 host:'127.0.0.1',port:8796,
 modulesRoot:'dist/server',modules:['index.js',...readdirSync('dist/server',{recursive:true}).filter(f=>f!=='index.js'&&f.endsWith('.js'))].map(path=>({type:'ESModule',path:'dist/server/'+path})),
 compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,
 bindings:{...config.vars,DATABASE_URL:url,ARENA_TEST_USERS:JSON.stringify({tester:password})},r2Buckets:['BUCKET'],
 assets:{directory:'dist/client',binding:'ASSETS',routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true}},
 async outboundService(req){
  const target=new URL(req.url)
  if(target.origin!=="https://"+host.replace(/^\w[^.]*\./,"api.")||target.pathname!=='/sql')return new Response('Denied',{status:403})
  const response=await fetch(req.url,{method:'POST',headers:Object.fromEntries(req.headers),body:await req.text(),redirect:'error'})
  return new Response(await response.text(),{status:response.status,headers:{'content-type':'application/json'}})
 }
})
try{
 const base=await mf.ready
 const headers={authorization:'Basic '+Buffer.from('tester:'+password).toString('base64'),'content-type':'application/json','x-arena-mode':'teacher'}
 const api=new URL('/api',base)
 const post={method:'POST',body:JSON.stringify({op:'health'})}
 const student=config.vars.ARENA_PORTAL==='student'
 if(student){
   const forbidden=await fetch(api,{...post,headers})
   assert.equal(forbidden.status,403)
   console.log('PASS: public Worker blocks teacher requests')
   if(process.env.COMBINED_CHECK)await (await import('./combined-test.mjs')).combined(base)
 }else{
 const denied=await fetch(api,{...post,headers:{'oai-authenticated-user-id':'fake','oai-authenticated-user-email':'fake@example.invalid'}})
 assert.equal(denied.status,401)
 console.log('PASS: rejected unsigned identity')
 const health=await fetch(api,{...post,headers})
 console.log('Worker health',health.status,(await health.text()).slice(0,240))
 assert.equal(health.status,200)
 const home=await fetch(base,{headers})
 console.log('home',home.status)
 const html=await home.text()
 assert.equal(home.status,200)
 const file=html.match(/src="([^"]+\.js)"/)?.[1]
 assert.ok(file)
 const asset=await fetch(new URL(file,base),{headers})
 console.log('asset',asset.status,asset.headers.get('content-type'))
 assert.equal(asset.status,200)
 assert.match(asset.headers.get('content-type'),/javascript/)
 }
 if(process.env.BROWSER_CHECK){
  const {spawn}=await import('node:child_process')
  const child=spawn('python',[student?'scripts/student-browser-test.py':'scripts/neon-browser-test.py'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,CHROMIUM_PATH:process.env.CHROMIUM_PATH,PASS:password},stdio:'inherit'})
  await new Promise((resolve,reject)=>child.on('exit',code=>code?reject(Error('frontend failed')):resolve()))
 }
}finally{await mf.dispose()}
