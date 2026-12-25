// Look for the final aligned run of four short values, never a long
// paragraph or a list of statements inside the question.
export function compact(rows,left,top,width,height){
 const block=rows.filter(r=>r.y>=top&&r.y<top+height&&r.text.trim())
 const cell=/^(?=.{1,42}$)(?=.*[\dπθxyzαβ])[\d.,+−–×÷±√%°πθxyzαβ²³⁰¹⁴⁵⁶⁷⁸⁹()=<>≤≥/^*\s-]+(?:\s+(?:m|cm|mm|s|kg|g|J|N|V|A|K|Hz|mol|Ω))?$/u
 for(const count of [1,2,4]){
  const head=block.slice(0,-count).map(r=>r.text).join(' ')
  if(!head||!/\?|:|\b(?:equals?|is|are|options?|value|choose|find|select|calculate|evaluate)\b/i.test(head)||/nearest integer|numerical answer|_{3,}|æ{3,}/i.test(head))continue
  const bands=[]
  for(const r of block.slice(-count)){
   const cells=[]
   for(const item of r.items||[]){
    if(item.x<left||item.x>=left+width)continue
    const last=cells.at(-1)
    if(last&&item.x-last.end<r.h*1.65){last.text+=' '+item.t;last.end=item.x+item.w}
    else cells.push({text:item.t,x:item.x-left,end:item.x+item.w,y:r.y-top,h:r.h,id:bands.length*4/count+cells.length})
   }
   if(cells.length!==4/count||cells.some(c=>!cell.test(c.text.trim())))break
   if(bands.length&&cells.some((c,i)=>Math.abs(c.x-bands[0][i].x)>Math.max(width*.05,r.h*1.5)))break
   if(bands.length&&cells[0].y-bands.at(-1)[0].y<r.h*1.17)break
   bands.push(cells)
  }
  if(bands.length!==count||bands[0][0].y<bands[0][0].h*1.4)continue
  const set=bands.flat()
  if(new Set(set.map(c=>c.text.trim())).size<3)continue
  return {bands,set,inferred:true}
 }
}
