// Character n-gram nearest-neighbour classifier for short, noisy OCR labels.
// Only use short labels here. Mathematical words inside a problem are not labels.
function clean(s){
 return s.normalize('NFKC').toLowerCase().replace(/0/g,'o').replace(/[1|!]/g,'i').replace(/[^a-z]+/g,' ').trim()
}
function grams(s){
 const str=' '+clean(s).replaceAll(' ','')+' ',set=new Set()
 for(const n of [2,3])for(let i=0;i+n<=str.length;i++)set.add(str.slice(i,i+n))
 return set
}
const labels=Object.entries({
 num:['integer','integer type','integer answer','integer value','integer type question','numerical','numerical value','numerical answer','numerical type','numerical value type','numerical answer type','numerical value questions','numerical answer type questions','NAT','integer answer type','fill in the blank'],
 mcq:['mcq','mcq single correct answer','single choice','single correct','single correct answer','single correct option','multiple choice','multiple choice questions','single correct type','single choice question','objective type','single select','SCQ'],
 multi:['multiple correct','multiple correct answer','multiple correct answers','multiple select','mcq multiple correct answers','multiple answer','more than one correct','one or more correct','MSQ']
}).flatMap(([kind,items])=>items.map(t=>({kind,t:clean(t),grams:grams(t)})))
function match(s){
 const str=clean(s)
 if(!str||str.length>46)return null
 const chars=grams(str),scores={mcq:0,num:0,multi:0}
 for(const a of labels){
 if(a.t===str)return {type:a.kind,reason:'Printed question type'}
 if(str.length<5||a.t.length<5)continue
 let common=0
 for(const g of chars)if(a.grams.has(g))common++
 scores[a.kind]=Math.max(scores[a.kind],2*common/(chars.size+a.grams.size))
 }
 const [[type,top],[,next]]=Object.entries(scores).sort((a,b)=>b[1]-a[1])
 return top>=.65&&top-next>.08?{type,reason:'Similar OCR label',check:true}:null
}
export function classify(rows,cut,parts,section,advanced){
 const top=cut.box[1],bottom=top+cut.box[3]
 const block=rows.filter(r=>r.y>=top&&r.y<bottom).map(r=>r.text.trim())
 const lead=(cut.label??'').trim().replace(/^[\s:–—.-]+/,'')
 const head=lead||block[1]||''
 const explicit=match(head)
 const body=block.join(' ')
 const labels=parts.length===5
 const make=(type,reason,check=false)=>({num:type==='num',multi:type==='multi',reason,check})
 if(explicit)return make(explicit.type,explicit.reason,!!explicit.check||(labels&&explicit.type==='num'))
 const multi=/\b(?:one or more (?:than one )?(?:options?|answers?|statements?)|more than one (?:option|answer) (?:is|may)|select all (?:that|correct)|multiple correct answers?)\b/i.test(body)
 if(advanced&&section)return make(section===3?'num':section===2?'multi':'mcq','Advanced section '+section)
 if(multi)return make('multi','Multiple-answer instructions')
 if(labels)return make(section==='multi'?'multi':'mcq','Four option labels',section==='num')
 if(/\b(?:nearest integer|round(?:ed)? (?:off )?to (?:the )?nearest|enter (?:the |your )?(?:numerical|integer)|answer (?:is|in) (?:an? )?(?:integer|numerical value)|correct to \w+ decimal places?)\b/i.test(body))return make('num','Numerical answer instructions')
 if(section)return make(section,'Section instructions')
 if(/(?:_{3,}|\.{5,})/.test(body))return make('num','Answer blank',true)
 return make('mcq','No clear type or complete option set',true)
}
export function sectionBefore(rows,from,to,previous,main){
 let section=previous
 for(const r of rows){
 if(r.y<=from||r.y>=to)continue
 const text=r.text.trim()
 if(/^(physics|chemistry|maths|mathematics)\b/i.test(text)&&text.length<36)section=null
 const m=text.match(/^section\s*[-:–]?\s*([a-z0-9])\b(.*)/i)
 if(m||/^(?:part\s*[-:–]?\s*[a-z0-9]\b|numerical (?:value|answer)|integer type|multiple choice questions|multiple correct|single correct)/i.test(text)){
 const title=m?m[2]:text
 section=/numerical|integer|\bnat\b/i.test(title)?'num':/multiple correct|one or more|multiple select/i.test(title)?'multi':/mcq|multiple choice|single correct/i.test(title)?'mcq':main&&m?.[1].toUpperCase()==='B'?'num':main&&m?.[1].toUpperCase()==='A'?'mcq':null
 }else if(/(?:each question|this section|answer to each).{0,85}(?:numerical value|integer answer|non.negative integer)/i.test(text))section='num'
 else if(/one or more than one of these four/i.test(text))section='multi'
 else if(/only one of these four/i.test(text))section='mcq'
 }
 return section
}

// Resolve explicit ranges across pages, without assuming fixed JEE question counts.
export function reconcileTypes(pages){
 const ranges=[]
 for(const pg of pages){
 const lines=pg.rows.map(r=>r.text).join(' ').replace(/\s+/g,' ')
 for(const m of lines.matchAll(/\b(?:questions?|q)\.?\s*(?:nos?\.?\s*)?(\d{1,3})\s*(?:to|through|[-–—])\s*(\d{1,3})\b([^.;]{0,95})/gi)){
 const type=/numerical|integer type|integer answer|integer value/i.test(m[3])?'num':/multiple correct|one or more/i.test(m[3])?'multi':/single correct|multiple choice|mcq/i.test(m[3])?'mcq':''
 if(type&&+m[1]<=+m[2])ranges.push({lo:+m[1],hi:+m[2],type})
 }
 }
 for(const pg of pages)for(const q of pg.cuts){
 const text=pg.rows.filter(r=>r.y>=q.box[1]&&r.y<q.box[1]+q.box[3]).map(r=>r.text).join(' ')
 const types=new Set(ranges.filter(r=>q.n>=r.lo&&q.n<=r.hi).map(r=>r.type))
 if(/(?:round(?:ed)?\s*(?:off\s*)?to\s*(?:the\s*)?nearest\s*(?:whole number|integer)|nearest\s*integer|numerical\s*answer\s*type|integer\s*type\s*question|enter\s+(?:your\s+)?answer\s+(?:as|in)\s+(?:an?\s+)?(?:integer|number)|up to (?:two|2) decimal places)/i.test(text))types.add('num')
 if(!types.size)continue
 const type=[...types][0]
 const hasOptions=q.parts.length===5||/(?:\([1a]\).{0,400}\([2b]\).{0,400}\([3c]\).{0,400}\([4d]\))/i.test(text)
 if(types.size>1||type==='num'&&hasOptions||!q.check&&(q.num!==(type==='num')||q.multi!==(type==='multi'))){
 q.check=true;q.reason='Question and section signals conflict. Confirm the type.';continue
 }
 if(q.check&&type==='num'&&!hasOptions)Object.assign(q,{num:true,multi:false,check:false,reason:'Numerical instructions or printed question range'})
 if(type==='multi'&&q.check&&!q.num)q.multi=true
 }
}
