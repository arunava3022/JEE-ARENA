// Only shorten a blank trailing margin. Preserve diagrams without a text layer.
export function trimBottom(ctx,[x,y,w,h],parts=[]){
 if(h<48)return h
 const limit=Math.max(24,...parts.map(([,top,,height])=>top+height))
 if(limit>=h)return h
 const pixels=ctx.getImageData(x,y,w,h).data
 for(let i=pixels.length-4;i>=limit*w*4;i-=4){
  if(Math.min(pixels[i],pixels[i+1],pixels[i+2])<225)
   return Math.min(h,Math.floor(i/(4*w))+17)
 }
 if(parts.length)return Math.min(h,limit+16)
 return h
}
