import { neon } from "@neondatabase/serverless";

const sessionCookie = "__Host-arena-workspace";
const lifetime = 8 * 3600;
const hex = (bytes:Uint8Array) => Array.from(bytes, n => n.toString(16).padStart(2,"0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(20)));
async function digest(text:string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))));
}
function reply(body:object, status=200, session?:string) {
  const headers = new Headers({"Cache-Control":"private, no-store"});
  if (session!==undefined) headers.set("Set-Cookie",sessionCookie+"="+session+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="+(session?lifetime:0));
  return Response.json(body,{status,headers});
}
export async function workspace(request:Request,env:Cloudflare.Env): Promise<Request|Response> {
  const url = new URL(request.url);
  const control = url.pathname === "/workspace";
  if ((control || request.method!=="GET") && (request.method!=="POST" ||
      request.headers.get("origin")!==url.origin || request.headers.get("content-type")!=="application/json"))
    return reply({error:"Open JEE Arena in a separate tab."},403);
  const token = request.headers.get("cookie")?.match(/(?:^|;\s*)__Host-arena-workspace=([a-f0-9]{40})(?:;|$)/)?.[1];
  const sessionId = token ? "workspace-session:"+await digest(token) : "";
  const sql = neon(env.DATABASE_URL);
  const now = Date.now();
  if (control) {
    const {op,key,name} = await request.json() as Record<string,string>;
    if (op==="logout") {
      if (sessionId) await sql`delete from arena_settings where id=${sessionId}`;
      return reply({ok:true},200,"");
    }
    if (op==="create") {
      const label = typeof name==="string" ? name.trim() : "";
      if (!label || label.length>48 || /[\x00-\x1f]/.test(label)) return reply({error:"Choose a workspace name up to 48 characters."},400);
      const secret = random();
      const uid = "teacher-"+crypto.randomUUID();
      const record = "workspace-key:"+await digest(secret);
      await sql`insert into arena_settings(id,value) values(${record},${JSON.stringify({uid,name:label})}::jsonb)`;
      return reply({key:"JEE-"+secret.match(/.{8}/g)!.join("-"),name:label});
    }
    if (op==="login") {
      const raw = typeof key==="string" ? key.trim().toLowerCase().replace(/^jee-/,"").replace(/[- ]/g,"") : "";
      if (!/^[a-f0-9]{40}$/.test(raw)) return reply({error:"Enter your full private teacher key."},400);
      const id = "workspace-key:"+await digest(raw);
      const [row] = await sql`select value from arena_settings where id=${id}`;
      if (!row) return reply({error:"That teacher key was not recognised."},401);
      const session = random();
      const next = "workspace-session:"+await digest(session);
      const data = JSON.stringify({...row.value,until:now+lifetime*1000});
      await sql.transaction([
        sql`delete from arena_settings where id=${sessionId} or (id like 'workspace-session:%' and (value->>'until')::bigint < ${now})`,
        sql`insert into arena_settings(id,value) values(${next},${data}::jsonb)`
      ]);
      return reply({name:row.value.name},200,session);
    }
    if (op!=="status") return reply({error:"Unknown action."},400);
  }
  const row = sessionId && (await sql`select value from arena_settings where id=${sessionId} and (value->>'until')::bigint>${now}`)[0];
  if (control) return reply({name:row?.value?.name || null});
  if (!row) return reply({error:"Open your private teacher workspace first."},403);
  const {uid,name} = row.value;
  const clean = new Request(request);
  for (const key of Array.from(clean.headers.keys())) {
    if (key.startsWith("oai-authenticated-") || key==="authorization") clean.headers.delete(key);
  }
  clean.headers.set("x-arena-mode","teacher");
  clean.headers.set("oai-authenticated-user-id",uid);
  clean.headers.set("oai-authenticated-user-email",uid+"@example.invalid");
  clean.headers.set("oai-authenticated-user-full-name",encodeURIComponent(name));
  clean.headers.set("oai-authenticated-user-full-name-encoding","percent-encoded-utf-8");
  return clean;
}
