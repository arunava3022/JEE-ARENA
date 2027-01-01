// Work only with printed answers. Never infer a key from a student's options.
const normal=s=>s.normalize('NFKC').replace(/[−–—]/g,'-').replace(/\s+/g,' ').trim()
const heading=/^(?:(?:final|official|provisional|correct|jee main|paper\s*\d+)\s+)*(?:answer\s*keys?|answers|key to questions|answer sheet)\s*[:.-]?(?:\s*(?:physics|chemistry|maths|mathematics))?$/i
const inline=/^(?:(?:correct|final)\s+)?(?:ans(?:wer)?\.?|correct option)\s*[:=.-]\s*(.+)$/i
function subjectOf(s){
 const m=s.match(/^(?:answer\s*key\s*[:-]?\s*)?(physics|chemistry|maths|mathematics)\s*(?:[-:–]|\(\d+\s*questions\))?$/i)
 return !m?'':m[1][0].toLowerCase()==='m'?'Mathematics':m[1][0].toLowerCase()==='c'?'Chemistry':'Physics'
}
function parseValue(raw,q){
 const s=normal(raw).replace(/^option\s*/i,'').replace(/\.$/,'').toUpperCase()
 if(q.num&&/^\([+-]?(?:\d+(?:\.\d+)?|\.\d+)\)$/.test(s))return String(Number(s.slice(1,-1)))
 if(q.num)return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)&&Number.isFinite(+s)?String(Number(s)):''
 const v=s.replace(/[()[\]{}]/g,'').replace(/\s*(?:,|&|\+|\bAND\b)\s*/g,'').replace(/\s/g,'')
 if(!v||v.length>4||(!q.multi&&v.length!==1))return ''
 if(!/^(?:[A-D]+|[1-4]+)$/.test(v))return ''
 const chars=[...v].map(x=>'ABCD'[Number(x)-1]||x)
 return new Set(chars).size===chars.length?chars.sort().join(''):''
}
function pairs(s){
 // A delimiter after a question number is mandatory in a packed row.
 const starts=[...s.matchAll(/(?:^|[\s;|,])(?:Q(?:ue(?:stion)?)?\.?\s*)?(\d{1,3})\s*(?:[):=-]|\.(?!\d)|\.(?=\d+\s*\b[A-D]\b))\s*/gi)]
 if(!starts.length||starts[0].index!==0){
 const single=s.match(/^(?:Q\.?\s*)?(\d{1,3})\s+(.+)$/i)
 return single?[[+single[1],single[2]]]:[]
 }
 return starts.map((m,i)=>[+m[1],s.slice(m.index+m[0].length,starts[i+1]?.index??s.length).trim().replace(/[;|,]$/,'')])
}
export function keyStart(rows){
 const explicit=rows.findIndex(r=>heading.test(normal(r.text)))
 if(explicit>=0)return explicit
 // An unlabelled, tabulated key needs consecutive numbered pairs, never just a sequence of numbers.
 const table=rows.findIndex(r=>{
 const group=pairs(normal(r.text))
 return group.length>=3&&group.every(([n,v],j)=>n===group[0][0]+j&&/^\(?[A-D]\)?$/i.test(v))
 })
 return table
}
export function inlineKey(s){return normal(s).match(inline)?.[1]}
export function matchKeys(pages,defaultSubject='Auto'){
 const cuts=pages.flatMap(pg=>pg.cuts)
 const found=new Map()
 function record(q,raw,page){
 if(!q)return
 const values=found.get(q)||[]
 values.push({value:parseValue(raw,q),page})
 found.set(q,values)
 }
 function assign(n,raw,sub,page){
 const candidates=cuts.filter(q=>q.n===n&&(!sub||q.subject===sub))
 if(candidates.length===1)record(candidates[0],raw,page)
 }
 let carry=false,subject=''
 for(const pg of pages){
 const rows=pg.rows,begin=keyStart(rows),page=pg.pageNo
 for(const c of pg.cuts)if(c.inline)record(c,c.inline,page)
 if(begin<0&&(!carry||pg.cuts.length)){carry=false;continue}
 if(begin>=0){carry=true;subject=defaultSubject==='Auto'?'':defaultSubject}
 let numbers=null
 for(const row of rows.slice(Math.max(0,begin))){
 const line=normal(row.text)
 if(!line)continue
 const sub=subjectOf(line)
 if(sub){subject=sub;numbers=null;continue}
 const header=line.match(/^(?:q(?:uestion)?\.?\s*(?:no\.?s?)?|questions)\s*[:|]?\s*((?:\d{1,3}[\s|]+)+\d{1,3})$/i)
 if(header){numbers=header[1].split(/[\s|]+/).map(Number);continue}
 if(numbers&&/^(ans(?:wer)?s?|key)\b/i.test(line)){
 const answers=line.replace(/^(ans(?:wer)?s?|key)\b[.:|\s]*/i,'').split(/[\s|]+/)
 if(answers.length===numbers.length)numbers.forEach((n,j)=>assign(n,answers[j],subject,page))
 numbers=null;continue
 }
 if(heading.test(line))continue
 for(const [n,raw] of pairs(line))assign(n,raw,subject,page)
 }
 }
 for(const [q,values] of found){
 const first=values[0]
 if(first.value&&values.every(x=>x.value===first.value)&&!q.check){
 q.key=first.value;q.keySource=first.page
 }else q.keyIssue=q.check?'Confirm type and set answer':'Check printed answer'
 }
 return pages
}

export function attachPublishedSolutions(questions,extra){
 const copies=questions.map((q,i)=>({...q,n:Number(q.source?.number??q.number??i+1),key:'',solution:'',check:false,keyIssue:''}))
 attachSolutions([{cuts:copies}],extra,'Auto',true)
 return copies.map(q=>({key:q.key||'',solution:q.solution||'',solutionPage:q.solutionPage||null,keySource:q.keySource||null,keyIssue:q.keyIssue||''}))
}

// The second file is evidence for existing cuts only. It never creates questions.
export function attachSolutions(pages,extra,subject='Auto',auto=true){
 const originals=pages.flatMap(p=>p.cuts)
 const copies=originals.map(q=>({n:q.n,subject:q.subject,num:q.num,multi:q.multi,check:q.check}))
 const sets=new Map(),blocks=new Map()
 let current=null,sub=subject==='Auto'?'':subject
 function add(q,raw,page){
 const value=parseValue(raw,q)
 if(!value)return
 if(!sets.has(q))sets.set(q,new Map())
 sets.get(q).set(value,page)
 }
 // Worked examples often begin with “12. (3) Given…”. Match the whole prefix
 // before parsing numbers in the equations that follow.
 const printed=/^(?:Q\.?\s*)?(\d{1,3})\s*[.)]\s*\(\s*([A-D]|[+-]?\d+(?:\.\d+)?)\s*\)(?:\s*|$)(.*)$/i
 const worked=extra.flatMap(pg=>pg.rows).filter(r=>printed.test(normal(r.text))).length>=3
 const packed=[]
 for(const pg of extra){
 const page=pg.pageNo
 for(const row of pg.rows){
 const line=normal(row.text)
 if(!line)continue
 const next=subjectOf(line)
 if(next){sub=next;current=null;continue}
 if(heading.test(line)){current=null;continue}
 if(/^(?:q(?:uestion)?\.?\s*(?:nos?\.?)?|questions)\s*[:|]?\s*\d+(?:[|\s]+\d+)+$/i.test(line)&&/no|questions|\d+\s+\d+\s+\d+/i.test(line)){
 packed.push({text:'Answer key'},...(sub?[{text:sub}]:[]),row);current=null;continue
 }
 if(packed.length&&/^ans(?:wer)?s?\b|^key\b/i.test(line)&&/\d/.test(packed.at(-1).text)){
 matchKeys([{cuts:copies,rows:[...packed,row],pageNo:page}],subject)
 copies.forEach((q,i)=>{if(q.key)add(originals[i],q.key,page);delete q.key;delete q.keyIssue})
 packed.length=0;continue
 }
 if(worked){
  const m=line.match(printed)
  if(m){
   const items=originals.filter(q=>q.n===+m[1])
   const q=items.length===1?items[0]:items.find(q=>q.subject===sub)
   current=null
   if(!q)continue
   add(q,m[2],page)
   current={q,page,lines:m[3]?[m[3]]:[]}
   if(!blocks.has(q))blocks.set(q,[])
   blocks.get(q).push(current)
   continue
  }
  if(current&&!/^page\s+\d+/i.test(line)){current.lines.push(line);continue}
 }
 const compact=[...line.matchAll(/(?:^|\s)(\d{1,3})\s+\(?([A-D])\)?(?=\s|$)/gi)]
 if(compact.length>1&&compact.map(x=>x[0]).join('')===line){
 current=null
 for(const [,n,v] of compact){
 const matches=originals.filter(q=>q.n===+n&&(!sub||sub===q.subject))
 if(matches.length===1)add(matches[0],v,page)
 }
 continue
 }
 const items=pairs(line)
 if(items.length>1){
 current=null
 for(const [n,raw] of items){
 const matches=originals.filter(q=>q.n===n&&(!sub||sub===q.subject))
 if(matches.length===1)add(matches[0],raw,page)
 }
 continue
 }
 const m=line.match(/^(?:(?:Q(?:ue(?:stion)?)?|Sol(?:ution)?|Ans(?:wer)?)\.?\s*(?:No\.?\s*)?[:#-]?\s*)?(\d{1,3})(?:\s*[.):=-](?!\d)\s*|\s+|$)(.*)$/i)
 let rest=line
 if(m){
 current=null
 const matches=originals.filter(q=>q.n===+m[1]&&(!sub||sub===q.subject))
 if(matches.length!==1)continue
 const q=matches[0]
 current={q,page,lines:[]}
 if(!blocks.has(q))blocks.set(q,[])
 blocks.get(q).push(current)
 rest=m[2]
 }
 if(!current||!rest)continue
 const {q}=current
 const explicit=rest.match(/^(?:(?:correct|final)\s+)?(?:ans(?:wer)?\.?|correct option|option|key)\s*(?:is\b)?\s*(?:[:=.]|-(?!\d))?\s*(.*)$/i)
 const candidate=explicit?explicit[1]:rest
 if(m||explicit||!current.lines.length){
 if(parseValue(candidate,q)){add(q,candidate,page);continue}
 const prefix=candidate.match(/^\(([A-D](?:\s*[, &+]\s*[A-D])*)\)\s*(.+)$/i)
 if(prefix&&!q.num){add(q,prefix[1],page);rest=prefix[2]}
 }
 if(!/^(?:page\s+\d+.*|sol(?:ution)?s?\s*[:.]?)$/i.test(rest))current.lines.push(rest)
 }
 }
 for(const q of originals){
 const matches=sets.get(q),list=blocks.get(q)
 if(list?.length===1&&list[0].lines.length){
 q.solution=list[0].lines.join('\n').slice(0,4000)
 q.solutionPage=list[0].page
 }
 if(!auto||!matches)continue
 if(q.check||q.keyIssue||matches.size!==1||(q.key&&!matches.has(q.key))){
 q.key='';delete q.keySource;q.keyIssue='Check answer or type against both PDFs';continue
 }
 const [value,page]=matches.entries().next().value
 q.key=value;q.keySource=page;q.external=true
 }
}
