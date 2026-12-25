// Locate the start of the entire printed line, including stacked fractions,
// exponents and vector marks which can sit above the numbered baseline.
export function questionTop(ctx,width,row,previous,priorRows){
 const h=Math.max(8,row.h),y=row.y
 const floor=Math.max(0,previous+18,Math.floor(y-3.1*h))
 const end=Math.max(0,Math.floor(y)-1)
 const fallback=Math.max(0,Math.round(y-.4*h))
 if(!ctx||end<=floor)return fallback
 const pixels=ctx.getImageData(0,floor,width,end-floor+1).data
 // Include closely stacked maths above the first line. Stop at ordinary
 // lines of prose, option markers or a wide gap between text runs.
 let top=y
 for(let i=priorRows.length-1;i>=0;i--){
  const r=priorRows[i]
  if(r.y>=y)continue
  if(r.y<floor||top-r.y>1.17*h||/\([1-4A-D]\)|[a-z]{5}/i.test(r.text))break
  if(r.items?.some(t=>t.x<width*.04&&t.w>h*2))break
  top=r.y
 }
 const target=top-.33*h
 let best=-Infinity,cut=fallback,start=floor
 for(let line=floor;line<=end+1;line++){
  let ink=0
  if(line<=end)for(let k=(line-floor)*width*4,stop=k+width*4;k<stop;k+=4){
   if(Math.min(pixels[k],pixels[k+1],pixels[k+2])<213&&++ink>1)break
  }
  if(ink>1||line>end){
   const gap=line-start
   if(gap>=2){
    const mid=Math.round((start+line-1)/2)
    const score=Math.min(gap,h*1.15)-Math.abs(mid-target)*.54
    if(score>best){best=score;cut=mid}
   }
   start=line+1
  }
 }
 return cut
}

// Some digital papers omit the punctuation after every question number.
// Only accept that pattern with aligned neighbours and a distinct text run.
export function plainNumbers(rows,width){
 const candidates=[]
 for(const row of rows){
  const m=/^\s*(\d{1,3})\s+(?=[A-Za-z])/.exec(row.text)
  if(!m||row.at[0]>width*.25||!m[1]||+m[1]===0)continue
  if(row.text.length<10||!row.items?.[0]||row.items[0].t.trim()!==m[1])continue
  candidates.push({row,n:+m[1]})
 }
 return new Set(candidates.filter(({row,n})=>candidates.some(b=>
  Math.abs(n-b.n)===1&&(n-b.n)*(row.y-b.row.y)>0&&
  Math.abs(row.at[0]-b.row.at[0])<row.h*.48&&Math.abs(row.y-b.row.y)>row.h*2
 )).map(c=>c.row))
}
