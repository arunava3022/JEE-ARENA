import {neon} from "@neondatabase/serverless"
// The raw browser credential never leaves the host cookie. Store only its digest in Neon.
const cookieName = "__Host-arena-student"
const hex = (bytes: Uint8Array) => Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("")
const deny = (status:number) => new Response("Student session unavailable", {status,headers:{"Cache-Control":"no-store"}})
export async function studentRequest(request:Request,env:Cloudflare.Env) {
  const url = new URL(request.url)
  const control=url.pathname==="/student-account"
  const api = control || ["/api","/api/"].includes(url.pathname)
  if (api && (url.searchParams.has("teacher") || request.headers.get("x-arena-mode")==="teacher")) return deny(403)
  if (request.method==="POST" && (!api || request.headers.get("origin")!==url.origin)) return deny(403)
  if (!["GET","HEAD","POST"].includes(request.method)) return deny(405)
  const old = request.headers.get("cookie")?.match(/(?:^|;\s*)__Host-arena-student=(s?[a-f0-9]{64})(?:;|$)/)?.[1]
  if (!old && api) return deny(401)
  const token = old || hex(crypto.getRandomValues(new Uint8Array(32)))
  const id = hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))))
  let uid="student-"+id, label="Student "+id.slice(0,8).toUpperCase()
  if(api){
    const sql=neon(env.DATABASE_URL)
    const [account]=await sql`select username,uid,session_hash=${id} and expires>now() as active from student_accounts where session_hash=${id} or uid=${uid}`
    if(control){
      if(request.method!=="POST" || request.headers.get("content-type")!=="application/json")return deny(403)
      const {op,username,password}=await request.json() as Record<string,string>
      const reply=(body:object,next?:string)=>Response.json(body,{headers:{"Cache-Control":"no-store",...(next===undefined?{}:{"Set-Cookie":cookieName+"="+next+"; Max-Age="+(next?2592000:0)+"; Path=/; HttpOnly; Secure; SameSite=Lax"})}})
      if(op==="logout"){
        await sql`update student_accounts set session_hash=null,expires=null where session_hash=${id}`
        return reply({ok:true},"")
      }
      if(account?.active)return reply({error:"Sign out before switching accounts."})
      const user=typeof username==="string"?username.trim().toLowerCase():""
      if(!/^[a-z0-9_]{3,30}$/.test(user)||typeof password!=="string"||password.trim().length<8||password.includes("\0")||new TextEncoder().encode(password).length>64)return reply({error:"Use 3–30 letters, digits or underscores and a password of 8–64 bytes."})
      const next="s"+hex(crypto.getRandomValues(new Uint8Array(32)))
      const hash=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(next))))
      if(op==="create"&&!account){
        const [created]=await sql`insert into student_accounts(username,uid,password_hash,session_hash,expires) values(${user},${uid},crypt(${password},gen_salt('bf',10)),${hash},now()+interval '30 days') on conflict do nothing returning uid`
        return created?reply({ok:true},next):reply({error:"Username taken or guest already registered."})
      }
      if(op!=="login")return reply({error:"Sign out and try again."})
      const [valid]=await sql`update student_accounts set failures=case when retry_after>now() then failures+1 else 1 end,
        retry_after=case when retry_after>now() then retry_after else now()+interval '2 minutes' end
        where username=${user} and (failures<6 or retry_after<=now()) returning password_hash=crypt(${password},password_hash) as ok`
      if(!valid?.ok)return reply({error:"Check your credentials. After six attempts wait two minutes."})
      await sql`update student_accounts set failures=0,retry_after=null,session_hash=${hash},expires=now()+interval '30 days' where username=${user}`
      return reply({ok:true},next)
    }
    if((account||token.startsWith("s"))&&!account?.active)return new Response("Session expired",{status:401,headers:{"Set-Cookie":cookieName+"=; Path=/; Secure; HttpOnly; Max-Age=0"}})
    if(account){uid=account.uid;label=account.username}
  }
  const clean = new Request(request)
  for (const key of Array.from(clean.headers.keys())) {
    if (key.startsWith("oai-authenticated-") || ["authorization","cookie","x-teacher-session"].includes(key)) clean.headers.delete(key)
  }
  clean.headers.set("x-arena-mode","student")
  clean.headers.set("oai-authenticated-user-id",uid)
  clean.headers.set("oai-authenticated-user-email","student-"+id.slice(0,10)+"@example.invalid")
  clean.headers.set("oai-authenticated-user-full-name",encodeURIComponent(label))
  clean.headers.set("oai-authenticated-user-full-name-encoding","percent-encoded-utf-8")
  return {request:clean,cookie:!old && url.pathname==="/" ? cookieName+"="+token+"; Max-Age=15552000; Path=/; HttpOnly; Secure; SameSite=Lax":null}
}
