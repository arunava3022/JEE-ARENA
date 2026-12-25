// Recover lightly damaged labels from individual PDF or OCR words.
// Require a complete, spatially ordered set before accepting the recovery.
export function looseLabels(rows,left,top,width,height,hits){
 const extra=[]
 for(const r of rows){
  if(r.y<top+12||r.y>=top+height)continue
  const words=r.items||[]
  for(const [i,w] of words.entries()){
   const x=w.x-left,y=w.y-top,h=w.h
   if(x<0||x>=width||y<12||y>=height||!h)continue
   if(hits.some(m=>Math.abs(m.x-x)<h*.75&&Math.abs(m.y-y)<h))continue
   const text=w.t.trim().normalize('NFKC')
   const m=/^(?:[([{<|]\s*([a-d1-4¢@])(?:\s*[)\]}>|.:]|\s|$)|([a-d1-4¢@])\s*[)\]}>|:–-]|([a-d])(?:\s|$))/i.exec(text)
   if(!m){
    const damaged=/^[(\[]([Il!|ZzƷ])\s*[)\]]/.exec(text)
    if(damaged)extra.push({x,y,h,numeric:true,id:'Zz'.includes(damaged[1])?1:damaged[1]==='Ʒ'?2:0,r,soft:true,misread:true,isolated:true})
    continue
   }
   const prev=words[i-1]
   if(prev&&w.x-prev.x-prev.w<h*.65&&m[3])continue
   const label=(m[1]||m[2]||m[3]).replace('¢','c').replace('@','a').toUpperCase()
   const numeric=/\d/.test(label)
   extra.push({x,y,h,numeric,id:numeric?Number(label)-1:'ABCD'.indexOf(label),r,isolated:true,soft:true,bare:!!m[3],hasValue:/^[A-D]\s+[-+−(√π0-9]/.test(text)})
  }
 }
 return extra
}

// Shift a shared boundary together on both cells. Never overlap cells or
// move outside the original question. Use only a nearby clear strip.
export function refineCuts(ctx,[x,y,w,h],areas){
 if(areas.length!==5)return areas
 const parts=areas.map(p=>[...p])
 const data=ctx.getImageData(x,y,w,h).data
 const radius=Math.max(4,Math.min(15,Math.round(w*.014)))
 for(const axis of [1,0]){
  const limit=axis?h:w
  const edges=new Map()
  for(const p of parts){
   for(const end of [false,true]){
    const pos=p[axis]+(end?p[axis+2]:0)
    if(pos<2||pos>limit-2)continue
    if(!edges.has(pos))edges.set(pos,[])
    edges.get(pos).push({p,end})
   }
  }
  for(const [pos,group] of edges){
   const dirty=edge=>{
    let dark=0
    for(const {p} of group){
     const a=1-axis
     for(let k=p[a];k<p[a]+p[a+2];k++){
      const idx=4*(axis?edge*w+k:k*w+edge)
      if(data[idx]<180&&data[idx-(axis?w:1)*4]<180&&++dark>=3)return true
     }
    }
    return false
   }
   if(!dirty(pos))continue
   let moved=false
   for(let d=1;d<=radius&&!moved;d++)for(const delta of [-d,d]){
    const to=pos+delta
    if(to<2||to>limit-2||dirty(to)||dirty(to-1)||dirty(to+1))continue
    if(group.some(({p,end})=>p[axis+2]+(end?delta:-delta)<12))continue
    for(const {p,end} of group){
     if(!end)p[axis]+=delta
     p[axis+2]+=end?delta:-delta
    }
    moved=true;break
   }
  }
 }
 return parts
}
