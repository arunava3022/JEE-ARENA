// Standalone test Worker only. Each test identity has an independent random password.
// Never accept identity headers supplied by browsers outside the Sites dispatcher.
export async function testRequest(request: Request, accounts?: string): Promise<Request | Response> {
  const deny = () => new Response("Private JEE Arena test", {
    status: 401, headers: {"WWW-Authenticate": 'Basic realm="JEE Arena Test"', "Cache-Control": "no-store"}
  })
  if (!accounts) return deny()
  const auth = request.headers.get("authorization") || ""
  if (!auth.startsWith("Basic ")) return deny()
  let login, password, expected
  try {
    const raw = atob(auth.slice(6))
    login = raw.slice(0, raw.indexOf(":"))
    password = raw.slice(raw.indexOf(":")+1)
    if (!/^[a-z0-9-]{1,48}$/.test(login)) return deny()
    expected = JSON.parse(accounts)[login]
  } catch { return deny() }
  if (typeof expected !== "string" || expected.length < 24) return deny()
  const digest = (v:string) => crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))
  const [x,y] = await Promise.all([digest(password),digest(expected)])
  if (!crypto.subtle.timingSafeEqual(x,y)) return deny()
  const clean = new Request(request)
  for (const key of Array.from(clean.headers.keys())) {
    if (key.toLowerCase().startsWith("oai-authenticated-") || key==="authorization") clean.headers.delete(key)
  }
  clean.headers.set("oai-authenticated-user-id","test-"+login)
  clean.headers.set("oai-authenticated-user-email",login+"@example.invalid")
  return clean
}
