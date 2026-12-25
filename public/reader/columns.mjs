// Decide the reading order on the original page, before OCR or line grouping.
// A scanned page can have zero text objects, or just a few overlaid numbers.
export function pageDivider(ctx,width,height,words=[],mode=0,previous=0){
 if(mode===1)return 0
 const mid=Math.floor(width/2)
 const marks=words.filter(w=>/^(?:Q(?:uestion)?\s*\.?\s*(?:No\.?)?\s*[:.#–-]?\s*\d{1,3}\b|\d{1,3}(?:[.)](?!\d)|$))/i.test(w.t.trim()))
 const sides=[marks.filter(m=>m.x<width*.22),marks.filter(m=>m.x>=width*.43&&m.x<width*.68)]
 const anchors=sides.map(group=>group.map(m=>group.filter(q=>Math.abs(q.x-m.x)<width*.014)).sort((a,b)=>b.length-a.length)[0]||[])
 const numbered=anchors.every(group=>group.length)&&anchors.flat().length>=3&&anchors.flat().some(m=>/[Q.)]/i.test(m.t))
 // Count vertical runs of printed material. Ignore a few headings, page
 // borders and horizontal rules which may cross an otherwise empty gutter.
 const lo=Math.floor(width*.28),hi=Math.ceil(width*.72),span=hi-lo
 const y0=Math.floor(height*.14),h=Math.floor(height*.81)
 const data=ctx.getImageData(lo,y0,span,h).data
 const ink=new Uint32Array(span),rows=new Uint8Array(24)
 for(let y=0,k=0;y<h;y++){
  let l=0,r=0
  for(let x=0;x<span;x++,k+=4){
   if(data[k]*.299+data[k+1]*.587+data[k+2]*.114>173)continue
   ink[x]++
   if(x<span*.32)l++
   if(x>span*.68)r++
  }
  if(l+r<width*.21){
   const band=Math.floor(y*rows.length/h)
   if(l>width*.009)rows[band]|=1
   if(r>width*.009)rows[band]|=2
  }
 }
 const activity=rows.filter(v=>v===3).length
 const sorted=Array.from(ink).sort((a,b)=>a-b)
 const baseline=sorted[Math.floor(span*.065)],typical=sorted[Math.floor(span*.7)]
 const threshold=baseline+Math.max(1,(typical-baseline)*.12)
 let best=null,begin=0
 for(let i=0;i<=span;i++){
  if(i<span&&ink[i]<=threshold)continue
  const gap=i-begin,center=Math.round(lo+(begin+i)/2)
  if(gap>=width*.008&&Math.abs(center-mid)<=width*.105){
   const score=Math.min(gap,width*.08)-Math.abs(center-mid)*.55
   if(!best||score>best.score)best={gap,center,score,from:lo+begin,to:lo+i}
  }
  begin=i+1
 }
 const crossed=x=>words.filter(w=>w.x<x-width*.005&&w.x+w.w>x+width*.005&&w.t.trim().length>=4).length
 const divider=!best||best.gap<width*.017||mid>=best.from+2&&mid<=best.to-2?mid:best.center
 const crossing=crossed(divider)
 const clear=best&&best.gap>=width*.019&&baseline<typical*.52&&typical>height*.024&&activity>=6
 const aligned=numbered&&anchors[1].some(w=>w.x>=divider-width*.005)&&anchors[0].some(w=>/[Q.)]/i.test(w.t))
 if(mode===2)return best&&baseline<typical*.6?divider:mid
 if(crossing>Math.max(2,words.length*.024))return 0
 if(clear||aligned)return divider
 if(previous&&crossed(previous)<=1&&baseline<typical*.38&&best&&Math.abs(best.center-previous)<width*.06)return divider
 return 0
}

// When a figure sits alongside vertically stacked choices, keep it intact.
// Use a clear vertical gap and require ink spanning two choice boundaries.
export function besideFigure(ctx,box,parts){
 if(parts.length!==5)return false
 const [a,b,c,d]=parts.slice(1)
 const [left,top,width,height]=box
 if(!(a[1]<b[1]&&b[1]<c[1]&&c[1]<d[1])||parts.slice(1).some(p=>Math.abs(p[0]-a[0])>width*.035))return false
 const y=a[1],h=height-y
 if(h<20)return false
 const data=ctx.getImageData(left,top+y,width,h).data
 const ink=new Uint32Array(width)
 for(let k=0;k<data.length;k+=4)if(data[k]<185)ink[(k/4)%width]++
 let gap=0,x=0
 for(let i=Math.floor(width*.28),start=i;i<width;i++){
  if(!ink[i])continue
  if(i-start>gap&&start<width*.76&&i<width*.93){gap=i-start;x=Math.floor((start+i)/2)}
  start=i+1
 }
 if(gap<width*.044||x<a[0]+width*.12)return false
 const span=parts.slice(2).filter(p=>{
  for(let j=p[1]-y-2;j<=p[1]-y+2;j++){
   let count=0
   for(let i=x;i<width;i++)if(data[(j*width+i)*4]<185)count++
   if(!count)return false
  }
  return true
 })
 if(span.length<2)return false
 for(const p of parts.slice(1))p[2]=x-p[0]
 parts[0]=[0,0,width,height]
 return true
}
