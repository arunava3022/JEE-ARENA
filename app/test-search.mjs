const clean=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()
export function filterTests(tests,groups,query,status){
 const id=query.match(/[?&]test=([a-z0-9-]+)/i)?.[1]
 const term=clean(id||query)
 const tokens=term.split(/\s+/)
 const batches=new Map(groups.map(g=>[g.code,g.title]))
 return tests.filter(t=>{
  if(status!=='all'&&String(t.live)!==status)return false
  if(id)return t.id.toLowerCase()===id.toLowerCase()
  if(term.length>=4&&clean(t.id).includes(term))return true
  const fields=[t.title,t.batch,batches.get(t.batch)].map(clean)
  return tokens.every(word=>fields.some(field=>field.includes(word)||field.replaceAll(' ','').includes(word)))
 })
}
