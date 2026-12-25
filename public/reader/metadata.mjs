// Keep coordinates in the original page/column coordinate system. The image
// remains authoritative for equations, graphs and non-text choices.
export function scanMetadata(page,cut){
 const [x,y,w,h]=cut.box
 function extract([left,top,width,height],limit){
  const text=[]
  for(const row of page.rows){
   const cy=row.y+row.h/2
   if(cy<y+top||cy>=y+top+height)continue
   const line=row.text.split('').filter((_,i)=>{
    const cx=row.at?.[i]??x
    return cx>=x+left&&cx<x+left+width
   }).join('').trim()
   if(line)text.push(line)
  }
  return text.join(' ').slice(0,limit)
 }
 const split=!cut.num&&cut.parts?.length===5
 return {page:page.pageNo,number:cut.n??null,area:cut.box,ocr:!!page.ocr,
  stem:extract(split&&cut.parts[0][3]===h?[0,0,w,cut.parts[1][1]]:split?cut.parts[0]:[0,0,w,h],1200),
  choices:split?cut.parts.slice(1).map(box=>extract(box,300)):[]}
}
export function recognizedWords(data){
 const words=data.words?.length?data.words:(data.blocks||[]).flatMap(b=>
  b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)))
 if(!words.length)throw Error('No text recognized')
 return words.map(({text:t,bbox:b})=>({t,x:b.x0,y:b.y0,w:b.x1-b.x0,h:b.y1-b.y0}))
}
