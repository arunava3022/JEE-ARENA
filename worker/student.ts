// The raw browser credential never leaves the host cookie. Store only its digest in Neon.
const cookieName = "__Host-arena-student"
const hex = (bytes: Uint8Array) => Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("")
const deny = (status:number) => new Response("Student session unavailable", {status,headers:{"Cache-Control":"no-store"}})
export async function studentRequest(request:Request) {
  const url = new URL(request.url)
  const api = ["/api","/api/"].includes(url.pathname)
  if (url.searchParams.has("teacher") || request.headers.get("x-arena-mode")==="teacher") return deny(403)
  if (request.method==="POST" && (!api || request.headers.get("origin")!==url.origin)) return deny(403)
  if (!["GET","HEAD","POST"].includes(request.method)) return deny(405)
  if (url.pathname==="/" && !url.searchParams.has("test") && !url.searchParams.has("student")) {
    url.searchParams.set("student","1")
    return Response.redirect(url.href,302)
  }
  const old = request.headers.get("cookie")?.match(/(?:^|;\s*)__Host-arena-student=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (!old && api) return deny(401)
  const token = old || hex(crypto.getRandomValues(new Uint8Array(32)))
  const id = hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))))
  const clean = new Request(request)
  for (const key of Array.from(clean.headers.keys())) {
    if (key.startsWith("oai-authenticated-") || ["authorization","cookie","x-teacher-session"].includes(key)) clean.headers.delete(key)
  }
  clean.headers.set("x-arena-mode","student")
  clean.headers.set("oai-authenticated-user-id","student-"+id)
  clean.headers.set("oai-authenticated-user-email","student-"+id.slice(0,10)+"@example.invalid")
  clean.headers.set("oai-authenticated-user-full-name",encodeURIComponent("Student "+id.slice(0,8).toUpperCase()))
  clean.headers.set("oai-authenticated-user-full-name-encoding","percent-encoded-utf-8")
  return {request:clean,cookie:!old && url.pathname==="/" ? cookieName+"="+token+"; Max-Age=15552000; Path=/; HttpOnly; Secure; SameSite=Lax":null}
}
