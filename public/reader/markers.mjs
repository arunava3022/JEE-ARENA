import {looseLabels} from './retry-options.mjs?v=38'
import {compact} from './compact.mjs'
// Keep coordinates for each printed marker even if PDF text runs span columns.
function markers(rows,left,top,width,height){
 const hits=[]
 for(const r of rows){
  if(r.y<top+4||r.y>=top+height)continue
  const re=/(?:^|\s|(?=[([]|[①②③④ⒶⒷⒸⒹ]))(?:[(\[]\s*([a-d1-4])\s*[)\]]|([a-d1-4])\s*(?:[):]|\.(?!\d))|([①②③④ⒶⒷⒸⒹ]))/gi
  for(const m of r.text.matchAll(re)){
   const pos=m.index+m[0].search(/\S/),x=r.at[pos]-left
   if(x<0||x>=width)continue
   const letter=(m[1]||m[2]||'1234ABCD'['①②③④ⒶⒷⒸⒹ'.indexOf(m[3].toUpperCase())]).toUpperCase(),numeric=letter<='4'
   const item=r.items?.find(w=>x+left>=w.x-.1&&x+left<w.x+w.w)
   const h=item?.h||r.h,y=(item?.y??r.y)-top
   const lead=r.text.slice(0,pos).trim()
   // Ignore references inside prose, but keep independent labels beside formulas.
   if(lead&&x>width*.33&&!hits.some(a=>Math.abs(a.y-y)<h*1.3)&&!item?.t.trim().startsWith(m[0].trim()))continue
   hits.push({x,y,h,numeric,id:numeric?+letter-1:'ABCD'.indexOf(letter),r,isolated:!lead||item?.t.trim()===m[0].trim()})
  }
 }
 return hits
}

// Resolve four labels geometrically. Both A B / C D and A C / B D are valid.
function layout(hits,width){
 const groups=[]
 for(const a of hits.filter(m=>m.id===0&&m.x<width*.43)){
  const nearby=hits.filter(b=>b.numeric===a.numeric&&b.y>=a.y-a.h*1.2)
  const candidates=[1,2,3].map(id=>nearby.filter(b=>b.id===id).slice(0,6))
  for(const b of candidates[0])for(const c of candidates[1])for(const d of candidates[2]){
   const set=[a,b,c,d],bands=[]
   for(const mark of [...set].sort((x,y)=>x.y-y.y)){
    let band=bands.at(-1)
    if(!band||mark.y-band[0].y>Math.max(mark.h,band[0].h)*1.15||band.some(p=>Math.abs(mark.x-p.x)<mark.h*1.5))bands.push(band=[])
    band.push(mark)
   }
   for(const band of bands)band.sort((x,y)=>x.x-y.x)
   const signature=bands.flat().map(m=>m.id).join('')
   if(signature!=='0123'&&!(signature==='0213'&&bands.length===2&&bands[0].length===2))continue
   if(bands.some(row=>Math.abs(row[0].x-a.x)>Math.max(a.h*2,width*.09)))continue
   if(bands.some(row=>row.at(-1).x>width-a.h*1.2))continue
   // When A–D describe statements and 1–4 are answers, use the
   // complete later group. Do not mix a statement with an answer.
   if(set.some(m=>m.r!==a.r&&/^(?:choose|select|which of|given below)/i.test(m.r.text.trim())))continue
   const score=set.filter(m=>m.isolated).length+Number(bands.every(row=>row.length===bands[0].length))*3
   groups.push({bands,set,score})
  }
 }
 const last=Math.max(...groups.map(g=>g.set[0].y))
 return groups.filter(g=>g.set[0].y>=last-g.set[0].h).sort((a,b)=>b.score-a.score||b.set[0].y-a.set[0].y)[0]
}

export function numericChoices(rows,width,height){
 const skip=new Set()
 // Bare 1) through 4) can be questions themselves. Require a preceding
 // question and indentation, a shared baseline, or a numbering restart.
 for(let i=0;i<rows.length;i++){
  const r=rows[i]
  if(!/^\s*1\s*[).:](?!\d)/.test(r.text))continue
  const prev=rows.slice(0,i).findLast(p=>/^\s*(?:Q(?:uestion)?\s*\.?\s*)?\d{1,3}\s*[).:]/i.test(p.text)&&!skip.has(p))
  if(!prev)continue
  const block=[]
  for(const next of rows.slice(i,i+40)){
   // Do not borrow labels from the next numbered problem.
   if(/^\s*Q(?:uestion)?\s*\.?\s*(?:No\.?)?\s*[:.#–-]?\s*\d+/i.test(next.text))break
   if(next!==r&&next.at[0]+r.h*.4<r.at[0]&&/^\s*\d{1,3}\s*[).:](?!\d)/.test(next.text))break
   block.push(next)
  }
  const g=layout(markers(block,0,r.y-r.h,width,height).filter(m=>m.numeric),width)
  if(!g||g.set[0].r!==r)continue
  const restart=/^\s*\d/.test(prev.text)||/[?：:]\s*$/.test(prev.text)||/^[Qq]/.test(prev.text.trim())
  if(g.bands.length<4||r.at[0]>prev.at[0]+r.h*.45||restart)
   for(const m of g.set)skip.add(m.r)
 }
 return skip
}

// Prefer a white gutter above the next label. Never slice through the
// previous label, or move so far that the next label leaves its own cell.
export function gutter(ctx,x,width,lo,hi,target){
 lo=Math.max(0,Math.ceil(lo));hi=Math.floor(hi)
 const fallback=Math.round(target)
 if(!ctx||hi<=lo||width<=0)return fallback
 const pixels=ctx.getImageData(x,lo,width,hi-lo+1).data
 let best=-Infinity,cut=fallback,start=lo
 for(let y=lo;y<=hi+1;y++){
  let ink=0
  if(y<=hi)for(let j=(y-lo)*width*4,end=j+width*4;j<end;j+=4){
   if(Math.min(pixels[j],pixels[j+1],pixels[j+2])<213&&++ink>2)break
  }
  if(y===hi+1||ink>2){
   const size=y-start,mid=Math.round((start+y-1)/2)
   const score=Math.min(size,16)-Math.abs(mid-target)*.43
   if(size>=2&&score>best){best=score;cut=mid}
   start=y+1
  }
 }
 return cut
}

export function options(rows,[left,top,width,height],ctx,report,backup=[]){
 const hits=markers(rows,left,top,width,height)
 let g=layout(hits,width)
 if(!g){
  const extra=looseLabels(rows,left,top,width,height,hits)
  // Combine complementary reads of the same crop only when at least
  // two labels agree in position, numbering and style.
  if(backup.length){
   const second=markers(backup,left,top,width,height)
   const matches=m=>hits.some(n=>n.id===m.id&&m.numeric===n.numeric&&Math.abs(n.x-m.x)<m.h&&Math.abs(n.y-m.y)<m.h)
   if(new Set(second.filter(matches).map(m=>m.id)).size>=2){
    for(const m of second)if(!matches(m))extra.push({...m,soft:true})
   }
  }
  if(extra.length){
   const recovered=layout([...hits,...extra],width)
   if(recovered&&recovered.set.some(m=>m.soft)&&recovered.set.filter(m=>m.misread).length<=1){
    g=recovered
    if(report)report.recovered=true
    if(g.set.some(m=>m.bare)){
     const explicit=g.set.every(m=>m.bare&&m.hasValue)&&g.bands.every(b=>b.length===g.bands[0].length)
     if(!explicit)g.inferred=true
    }
   }
  }
 }
 if(!g&&hits.length<2)g=compact(rows,left,top,width,height)
 if(!g)return []
 const {bands}=g,parts=[]
 // Different labels in the same column cannot share a baseline. Reject
 // accidental clusters from references to choices within a paragraph.
 if(g.set.some(m=>m.y<0||m.y+m.h*.65>height))return []
 const starts=bands.map((band,i)=>{
  const y=Math.min(...band.map(m=>m.y)),h=band[0].h
  const min=i?Math.max(...bands[i-1].map(m=>m.y+m.h*.8)):12
  return gutter(ctx,left,width,top+Math.max(min,y-3*h),top+y-1,top+Math.max(min,y-.37*h))-top
 })
 if(starts[0]<12)return []
 parts[0]=[0,0,width,starts[0]]
 for(const [i,band] of bands.entries()){
  const bottom=starts[i+1]??height
  const edges=band.map(m=>Math.max(0,Math.floor(m.x-m.h*.23)))
  for(const [j,m] of band.entries()){
   const end=edges[j+1]??width
   if(starts[i]>m.y||bottom<m.y+m.h*.65||end-edges[j]<m.h)return []
   parts[m.id+1]=[edges[j],starts[i],end-edges[j],bottom-starts[i]]
  }
 }
 if(report&&g.inferred)report.inferred=true
 return parts
}
