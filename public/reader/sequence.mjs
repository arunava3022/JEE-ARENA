// A digital layer with aligned question numbers preserves punctuation, decimals
// and answer blanks which are frequently lost in a second OCR pass.
export function hasNumberedText(rows){
 const markers=rows.filter(r=>/^\s*(?:Q\.?\s*)?\d{1,3}\s*[.)](?!\d)/i.test(r.text))
 return markers.length>=2&&markers.some((a,i)=>markers.slice(i+1).some(b=>Math.abs(a.at[0]-b.at[0])<Math.max(a.h,b.h)*.55))
}
const worked=/^(?:Q\.?\s*)?(\d{1,3})\s*[.)]\s*\(\s*([A-D]|[+\-−–—]?\d+(?:\.\d+)?)\s*\)/i
export function reconcileSequence(pages,extra){
 const answers=new Map()
 for(const page of extra)for(const row of page.rows){
 const m=row.text.trim().match(worked)
 if(!m)continue
 if(answers.has(+m[1]))return
 answers.set(+m[1],m[2].replace(/[−–—]/g,'-'))
 }
 const size=answers.size
 if(size<10||Math.min(...answers.keys())!==1||Math.max(...answers.keys())!==size)return
 const cuts=pages.flatMap(p=>p.cuts)
 const selected=new Set()
 for(const n of answers.keys()){
 const candidates=cuts.filter(c=>c.n===n)
 if(!candidates.length)return
 if(candidates.length===1){selected.add(candidates[0]);continue}
 const aligned=candidates.filter(c=>pages.some(pg=>pg.cuts.includes(c)&&pg.cuts.some(d=>Math.abs(d.n-n)===1&&Math.abs(d.x-c.x)<pg.w*.012)))
 if(aligned.length!==1)return
 selected.add(aligned[0])
 }
 // Remove only isolated, indented false starts inside a real question.
 for(const pg of pages){
 let prev
 for(const c of pg.cuts){
 if(selected.has(c)){prev=c;continue}
 if(!prev||!(c.x>prev.x+pg.w*.025)||c.parts.length===5)return
 }
 }
 for(const pg of pages){
 let prev
 pg.cuts=pg.cuts.filter(c=>{
 if(selected.has(c)){prev=c;prev.order=c.n;return true}
 prev.box[3]=Math.max(prev.box[3],c.box[1]+c.box[3]-prev.box[1])
 prev.parts=[]
 return false
 })
 }
 const evidence=new Map()
 for(const pg of pages)for(const c of pg.cuts){
 const raw=answers.get(c.n)
 const text=pg.rows.filter(r=>r.y>=c.box[1]&&r.y<c.box[1]+c.box[3]).map(r=>r.text).join(' ')
 const options=c.parts.length===5||/\(\s*[1a]\s*\).*\(\s*[2b]\s*\).*\(\s*[3c]\s*\).*\(\s*[4d]\s*\)/i.test(text)
 const blank=/[æ_]{3,}|nearest integer|numerical answer/i.test(text)
 const numerical=/^[+\-]?\d/.test(raw)&&(!/^[1-4]$/.test(raw)||blank||c.num&&!c.check)
 evidence.set(c.n,{c,options,numerical,raw})
 }
 for(const [n,{c,options,numerical,raw}] of evidence){
 if(c.multi||c.key||c.keyIssue)continue
 if(options&&numerical){c.check=true;c.reason='Printed answer conflicts with the options';continue}
 if(options&&/^[1-4A-D]$/i.test(raw)){
 Object.assign(c,{num:false,check:false,reason:'Four choices and matching numbered solution'})
 continue
 }
 // A small answer (e.g. 3) is also a number between two numerical questions.
 const before=evidence.get(n-1),after=evidence.get(n+1)
 const surrounded=before?.numerical&&after?.numerical&&before.c.subject===c.subject&&after.c.subject===c.subject
 if(!options&&(numerical||surrounded&&/^[1-4]$/.test(raw))){
 Object.assign(c,{num:true,check:false,reason:'Numerical response confirmed by question layout and solutions'})
 }
 }
 return {expected:size,removed:cuts.length-size}
}
