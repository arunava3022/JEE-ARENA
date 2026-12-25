// Keep a compact reference to the shared question content and freeze the key on publication.
export function paperQuestion(bank,n){
 const q=Number.isSafeInteger(n)&&bank[n-1]
 if(!q?.key||q.n!==n)throw Error('This PYQ is unavailable for scoring.')
 const {subject,chapter,num,key,spec,multi}=q
 return {mode:'pyq',pyq:n,subject,chapter,num,key,points:4,text:q.paper.replace('jee-main-','JEE Main ').replaceAll('-',' ')+' · Q'+q.number+' · '+chapter,
 ...(spec?{spec}:{}),...(multi?{alternate:true}:{})}
}
export function preparePaper(bank,qs){
 const seen=new Set()
 return qs.map(q=>{
 if(q.mode!=='pyq'&&q.pyq===undefined)return q
 if(seen.has(q.pyq))throw Error('A selected PYQ is already in the draft.')
 seen.add(q.pyq)
 return paperQuestion(bank,q.pyq)
 })
}
export function pyqScore(q,v){
 if(!v)return 0
 const x=Number(v),s=q.spec
 const valid=s?.kind==='range'?x>=s.min&&x<=s.max:s?.kind==='set'?s.values.includes(x):q.num?x===Number(q.key):q.multi||q.alternate?/^[A-D]$/.test(v)&&q.key.includes(v):v===q.key
 return valid?4:-1
}
