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
    const {op,key,name,username:user,password} = await request.json() as Record<string,string>;
    if (op==="logout") {
      if (sessionId) await sql`delete from arena_settings where id=${sessionId}`;
      return reply({ok:true},200,"");
    }
    if (["create","login","transfer"].includes(op)) {
      const username = typeof user==="string" ? user.trim().toLowerCase() : "";
      if (!/^[a-z0-9_]{3,30}$/.test(username)) return reply({error:"Use 3–30 letters, numbers or underscores for your username."},400);
      if (typeof password!=="string" || password.trim().length<8 || password.includes("\0") || new TextEncoder().encode(password).length>64)
        return reply({error:"Choose at least 8 characters, up to 64 bytes."},400);
      let uid:string, label:string;
      if (op==="login") {
        const [account] = await sql`update teacher_accounts set
          failures=case when retry_after>now() then failures+1 else 1 end,
          retry_after=case when retry_after>now() then retry_after else now()+interval '2 minutes' end
          where username=${username} and (failures<6 or retry_after<=now())
          returning uid,label,password_hash=crypt(${password},password_hash) as valid`;
        if (!account?.valid) return reply({error:"Check your username and password. After six tries, wait two minutes."},401);
        ({uid,label}=account);
        await sql`update teacher_accounts set failures=0,retry_after=null where uid=${uid}`;
      } else {
        uid="teacher-"+crypto.randomUUID();
        label=(typeof name==="string" && name.trim()) || username;
        if (op==="transfer") {
          const raw=typeof key==="string" ? key.trim().toLowerCase().replace(/^jee-/,"").replace(/[- ]/g,"") : "";
          const [previous]=raw
            ? await sql`select value from arena_settings where id=${"workspace-key:"+await digest(raw)}`
            : await sql`select value from arena_settings where id=${sessionId} and id like 'workspace-session:%'
                and (value->>'until')::bigint>${now} and not (value ? 'username')`;
          if (!previous) return reply({error:"Could not verify the existing workspace."},401);
          uid=previous.value.uid;
          label=previous.value.name;
          const [same]=await sql`select 1 from teacher_classes where uid=${uid} and password_hash=crypt(${password},password_hash)`;
          if (same) return reply({error:"Use a different password from your student password."},400);
        }
        if (label.length>48 || /[\x00-\x1f]/.test(label)) return reply({error:"Choose a workspace name up to 48 characters."},400);
        const [created]=await sql`insert into teacher_accounts(username,uid,label,password_hash)
          values(${username},${uid},${label},crypt(${password},gen_salt('bf',10))) on conflict do nothing returning uid`;
        if (!created) return reply({error:"Username taken or workspace already transferred. Try another username or sign in."},409);
        if (op==="transfer") await sql`delete from arena_settings where (id like 'workspace-key:%' or id like 'workspace-session:%') and value->>'uid'=${uid} and not (value ? 'username')`;
      }
      const session = random();
      const next = "workspace-session:"+await digest(session);
      const data = JSON.stringify({uid,name:label,username,until:now+lifetime*1000});
      await sql.transaction([
        sql`delete from arena_settings where id=${sessionId} or (id like 'workspace-session:%' and (value->>'until')::bigint < ${now})`,
        sql`insert into arena_settings(id,value) values(${next},${data}::jsonb)`
      ]);
      return reply({name:label,username},200,session);
    }
    if (op!=="status") return reply({error:"Unknown action."},400);
  }
  const row = sessionId && (await sql`select value from arena_settings where id=${sessionId} and (value->>'until')::bigint>${now}`)[0];
  if (control) return reply({name:row?.value?.name || null,transfer:!!row && !row.value.username});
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
