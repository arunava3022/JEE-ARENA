// Keep the original question rectangle. Only discard the optional inner cuts.
export function crossesPrint(ctx,[x,y,w,h],parts){
 if(parts.length!==5)return false
 for(const [l,t,a,b] of parts.slice(1)){
  for(const edge of [t,t+b]){
   if(edge<=1||edge>=h-1)continue
   const data=ctx.getImageData(x+l,y+edge-1,a,2).data
   let dark=0
   for(let i=0;i<a;i++)if(data[i*4]<180&&data[(i+a)*4]<180)dark++
   if(dark>=3)return true
  }
  for(const edge of [l,l+a]){
   if(edge<=1||edge>=w-1)continue
   const data=ctx.getImageData(x+edge-1,y+t,2,b).data
   let dark=0
   for(let i=0;i<b;i++)if(data[i*8]<180&&data[i*8+4]<180)dark++
   if(dark>=3)return true
  }
 }
 return false
}

export function useWhole(c,rows,invalid=false){
 if(c.num||c.cropWarning)return
 const text=rows.filter(r=>r.y>=c.box[1]&&r.y<c.box[1]+c.box[3]).map(r=>r.text).join(' ').normalize('NFKC')
 const labelled=/(?:\(\s*a\s*\)|\ba[).:]).*?(?:\(\s*b\s*\)|\bb[).:]).*?(?:\(\s*c\s*\)|\bc[).:]).*?(?:\(\s*d\s*\)|\bd[).:])/i.test(text)||/\(\s*1\s*\).*?\(\s*2\s*\).*?\(\s*3\s*\).*?\(\s*4\s*\)/.test(text)
 const separated=c.parts.length===5
 // Type confidence, answer availability and side diagrams do not
 // determine whether a set of image rectangles is usable.
 if(separated&&!invalid&&!c.inkRisk)return
 if(separated&&!invalid&&c.inkRisk)c.reviewParts=c.parts
 const onlyLayout=c.reason?.startsWith('Check choice boundaries')&&labelled&&!/numerical answer|nearest integer|integer type/i.test(text)
 if(onlyLayout)c.check=false
 c.whole=true
 c.parts=[]
 if(!c.check)c.reason=c.inkRisk?'An option edge still crosses print after adjustment.':invalid?'Option rectangles overlap.':'Could not locate four separate option areas.'
}
