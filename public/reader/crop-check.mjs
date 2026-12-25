// Find a second independently numbered stream, even when a PDF stores
// question numbers and punctuation as separate, slightly offset glyphs.
function starts(words,width){
 const hits=[]
 for(const w of words){
  const m=/^\s*(?:Q(?:uestion)?\s*[.:]?\s*)?(\d{1,3})[.)](?!\d)/i.exec(w.t)
  if(!m||!+m[1]||w.x>width*.75)continue
  hits.push({...w,n:+m[1]})
 }
 return hits
}
export function streamDivider(words,width){
 const hits=starts(words,width)
 const aligned=hit=>hits.filter(o=>Math.abs(o.x-hit.x)<width*.013&&o.y>=hit.y).sort((a,b)=>a.y-b.y)
 const left=hits.filter(w=>w.x<width*.25)
 const right=hits.filter(w=>w.x>width*.36&&w.x<width*.73)
 for(const start of right){
  const run=aligned(start)
  if(!run.some(other=>other.n===start.n+1&&other.y-start.y>start.h*2))continue
  if(!left.some(l=>l.n<start.n&&aligned(l).some(other=>other.n===l.n+1&&other.y-l.y>l.h*2)))continue
  if(!run.some(w=>w.n>4)&&run.some(w=>/^\s*\d\)/.test(w.t)))continue
  // Locate the right edge of the first column from text lines. A wide
  // heading can cross the margin, so it should not dictate the split.
  const edge=Math.min(...run.map(w=>w.x))
  const ends=words.filter(w=>w.x<edge-width*.04&&w.x+w.w<=edge&&w.x+w.w>edge-width*.16).map(w=>w.x+w.w)
  const x=Math.round((edge+(ends.length?Math.max(...ends):edge-width*.022))/2)
  if(words.filter(w=>w.x<x-3&&w.x+w.w>x+3&&w.t.trim().length>3).length>Math.max(3,words.length*.04))continue
  return x
 }
 return 0
}

export function checkCrop(cut,rows,side){
 const [x,y,w,h]=cut.box
 const items=rows.filter(r=>r.y>=y&&r.y<y+h).flatMap(r=>r.items||[])
 // A numbered sentence starting in the middle of a choice is not a
 // normal option. Do not confuse decimals or numbered choice labels.
 for(const p of cut.parts.slice(1)){
  const [l,t,pw,ph]=p
  const inside=items.filter(m=>m.x>=x+l&&m.x<x+l+pw&&m.y+m.h/2>=y+t&&m.y+m.h/2<y+t+ph)
  if(inside.some(m=>m.x>x+l+pw*.24&&/^\s*(?:Q(?:uestion)?\s*\.?\s*)?\d{1,3}\.\s*[A-Z][a-z]{1,}/.test(m.t)))return 'Another numbered question may be inside an option.'
 }
 if(!side){
  const second=starts(items,w).filter(m=>m.x>x+w*.36&&m.n!==cut.n&&m.n>4)
  if(second.some(m=>items.some(t=>t.x>=m.x&&Math.abs(t.y-m.y)<m.h&&/[a-z]{4,}/i.test(t.t))))return 'A second column may be inside this question.'
 }
 return ''
}

// Verify actual image coordinates before an option is rendered or saved.
export function validParts(box,parts){
 if(!parts?.length)return true
 const [,,width,height]=box
 if(parts.length!==5||!parts.every(p=>Array.isArray(p)&&p.length===4&&p.every(Number.isFinite)&&p[0]>=0&&p[1]>=0&&p[2]>=2&&p[3]>=2&&p[0]+p[2]<=width&&p[1]+p[3]<=height))return false
 return parts.slice(1).every(([x,y,w,h],i)=>parts.slice(i+2).every(([a,b,c,d])=>
  Math.min(x+w,a+c)-Math.max(x,a)<=1||Math.min(y+h,b+d)-Math.max(y,b)<=1))
}

// A narrow fragment of a neighbouring question may have no OCR text.
// Check the original pixels along the inner page edge before cropping.
export function cutThroughInk(ctx,width,height,side){
 const x=side==='left'?width-2:0
 const pixels=ctx.getImageData(x,0,2,height).data
 const lines=new Uint32Array(height+1)
 for(let row=0;row<height;row++){
  const i=row*8
  lines[row+1]=lines[row]+Number(pixels[i]<175&&pixels[i+4]<175)
 }
 return box=>{
  const y=Math.max(0,Math.floor(box[1])),bottom=Math.min(height,Math.ceil(box[1]+box[3]))
  return lines[bottom]-lines[y]>=Math.max(6,(bottom-y)*.035)
 }
}

// Move a proposed split out of text before rendering the two columns.
// Use the nearest continuous white strip, not a gap between two letters.
export function clearDivider(ctx,width,height,guess){
 const radius=Math.floor(width*.055),lo=guess-radius,w=radius*2
 const top=Math.floor(height*.13),h=Math.floor(height*.81)
 const data=ctx.getImageData(lo,top,w,h).data
 const count=new Uint32Array(w)
 for(let i=0;i<w*h;i++)if(data[i*4]<175)count[i%w]++
 const limit=Math.max(3,Math.round(h*.008))
 if(count[radius]<=limit&&count[radius-1]<=limit&&count[radius+1]<=limit)return guess
 let chosen=guess,score=Infinity,begin=0
 for(let i=0;i<=w;i++){
  if(i<w&&count[i]<=limit)continue
  const size=i-begin,center=lo+Math.floor((i+begin)/2)
  const cost=Math.abs(center-guess)-Math.min(size,width*.03)*.4
  if(size>=width*.011&&cost<score){chosen=center;score=cost}
  begin=i+1
 }
 return chosen
}
