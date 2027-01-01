import {trimBottom} from './edges.mjs'
import {refineCuts} from './retry-options.mjs'
import {crossesPrint,useWhole} from './whole.mjs?v=36'
import {streamDivider,checkCrop,validParts,cutThroughInk,clearDivider} from './crop-check.mjs'
export {validParts}
import {pageDivider,besideFigure} from './columns.mjs'
import './compat.mjs'
import {scanMetadata,recognizedWords} from './metadata.mjs?v=31'
import {options,numericChoices} from './markers.mjs?v=38'
import {questionTop,plainNumbers} from './boundaries.mjs'
export {options}
import {keyStart,inlineKey,matchKeys,attachSolutions as matchSolutions,attachPublishedSolutions as matchPublishedSolutions} from './keys.mjs?v=21'
import {hasNumberedText,reconcileSequence} from './sequence.mjs?v=21'
function attachSolutions(pages,extra,subject,auto){
 const report=auto?reconcileSequence(pages,extra):null
 // A key can resolve the type, but cannot verify the image boundaries.
 for(const pg of pages)for(const c of pg.cuts){
  if(c.cropWarning){c.check=true;c.reason=c.cropWarning}
  else if(c.inferred){
   c.check=true;c.reason='Four unlabelled values found. Confirm their order before grading.'
  }else if(!c.num&&!c.whole&&c.parts.length!==5){
   c.check=true
   c.reason='Four option areas could not be separated. Check the full image or draw the choices.'
  }
 }
 matchSolutions(pages,extra,subject,auto)
 return report
}
import {classify,sectionBefore,reconcileTypes} from './types.mjs?v=20'
import * as pdf from './pdf.min.mjs'
pdf.GlobalWorkerOptions.workerSrc='/reader/worker-entry.mjs'
function canvas(w,h){
 const el=document.createElement('canvas');el.width=Math.ceil(w);el.height=Math.ceil(h)
 const c=el.getContext('2d');if(!c)throw Error('Low device memory. Try scanning fewer pages at a time.');c.fillStyle='#fff';c.fillRect(0,0,w,h)
 return [el,c]
}
export function lines(words){
 const rows=[]
 for(const w of words.sort((a,b)=>a.y-b.y)){
 if(!w.t.trim())continue
 let r=rows.findLast(x=>Math.abs(x.y-w.y)<Math.max(5,0.45*w.h))
 if(!r)rows.push(r={y:w.y,h:w.h,items:[]})
 r.items.push(w)
 }
 return rows.map(r=>{
 let text='',at=[],right=-1
 for(let w of r.items.sort((a,b)=>a.x-b.x)){
 if(right>=0&&w.x-right>w.h*.13){text+=' ';at.push(right)}
 for(let k=0;k<w.t.length;k++){text+=w.t[k];at.push(w.x+w.w*k/w.t.length)}
 right=w.x+w.w
 }
 return {...r,text,at}
 })
}
export function detect(rows,width,height,ctx){
 const choices=numericChoices(rows,width,height),plain=plainNumbers(rows,width)
 let start=[],subject=''
 const numbered=rows.some(r=>/^Q(?:uestion)?\s*\.?\s*\d+/i.test(r.text.trim()))
 if(!numbered&&rows.some(r=>/^answers?\s*key\s*$/i.test(r.text.trim())))return []
 for(const r of rows){
 if(choices.has(r))continue
 const pos=r.text.search(/\bQ(?:uestion)?\s*\.?\s*(?:No\.?)?\s*[:.#–-]?\s*\d{1,3}\b/i)
 const offset=pos>=0&&r.at[pos]<width*.32?pos:Math.max(0,r.text.search(/\S/))
 let line=r.text.slice(offset).trim(),header=/^(?:section\s*[\w]*\s*[:-]?\s*)?(physics|chemistry|mathematics|maths)\b/i.exec(line)
 if(header&&line.length<55){subject=header[1].toLowerCase().startsWith('math')?'Mathematics':header[1][0].toUpperCase()+header[1].slice(1).toLowerCase()}
 const m=/^(?:(Q(?:uestion)?\s*\.?\s*(?:No\.?)?\s*[:.#–-]?\s*))?(\d{1,3})(?:\s*[.)\]:–-](?!\d)|(?=\s)|$)/i.exec(line)
 if(!m||(!m[1]&&!plain.has(r)&&!/[.)\]:–-]/.test(m[0])))continue
 if(!m[1]&&(r.at[offset]>width*.25||numbered&&(!start.length||+m[2]!==start.at(-1).n+1||Math.abs(start.at(-1).x-r.at[offset])>r.h)))continue
 if(!m[1]&&Number(m[2])<5&&m[0].includes(')')&&start.length&&r.at[0]>start.at(-1).x+12)continue
 start.push({label:line.slice(m[0].length),n:+m[2],x:r.at[offset],y:questionTop(ctx,width,r,start.at(-1)?.y??-40,rows.slice(0,rows.indexOf(r))),subject})
 }
 return start.map((q,i)=>{
 let bottom=start[i+1]?.y||height
 const tail=rows.find(r=>r.y>q.y+25&&r.y<bottom&&/^(?:keep practising on|(?:physics|chemistry|mathematics)\s+\d+ questions|answer\s*key|ans(?:wer)?\s*[:.]|sol(?:ution)?\s*[:.]|page\s+\d+|section\s*[-:]?\s*[a-z0-9]\b)/i.test(r.text.trim()))
 if(tail)bottom=Math.floor(tail.y-Math.max(5,tail.h*.25))
 return {...q,box:[0,q.y,width,bottom-q.y]}
 }).filter(x=>x.box[3]>20)
}
function tight(ctx,box,part){
 const [left,top]=box,[x,y,w,h]=part
 if(w<2||h<2)return part
 const pixels=ctx.getImageData(left+x,top+y,w,h).data
 let topInk=h,base=-1,end=-1
 for(let row=0;row<h;row++){
 for(let col=0;col<w;col++){
 const k=(row*w+col)*4
 if(pixels[k]<200||pixels[k+1]<200||pixels[k+2]<200){
 topInk=Math.min(topInk,row);base=row;end=Math.max(end,col)
 }
 }
 }
 if(base<0)return part
 let offset=Math.max(0,topInk-12)
 return [x,y+offset,Math.min(w,Math.max(260,end+22)),Math.min(h,base+15)-offset]
}
function grid(ctx,rows,a,w,h){
 const [_,y,,height]=a.box
 const lines=[]
 const pixels=ctx.getImageData(0,y,w,height).data
 for(let r=0;r<height&&r+y<h*.94;r++){
 let dark=0
 for(let i=r*w*4;i<(r+1)*w*4;i+=4)if(pixels[i]<211)dark++
 if(dark>w*.5&&(!lines.length||r-lines.at(-1)>4))lines.push(r)
 }
 if(lines.length<2)return null
 const bottom=lines.at(-1)
 const box=[0,y,w,Math.min(height,bottom+3)]
 const marks=[]
 for(const row of rows){
 if(row.y<y||row.y>y+bottom)continue
 for(const m of row.text.matchAll(/\(([A-D])\)/g)){
 const x=row.at[m.index]
 const top=lines.findLast(v=>v<=row.y-y+2)
 if(top!=null&&row.y-y-top<32)marks.push({x,top,l:m[1]})
 }
 }
 const found=[]
 for(const m of marks)if(m.l==='ABCD'[found.length])found.push(m)
 if(found.length!==4)return null
 const first=found[0].top
 const parts=[[0,0,w,first-2]]
 for(const m of found){
 const next=found.find(o=>o.top===m.top&&o.x>m.x)
 const left=Math.floor(m.x-12),right=next?Math.floor(next.x-12):w
 const end=lines.find(r=>r>m.top+8)
 if(!end||right<=left||left<0)return null
 parts.push([left,m.top,right-left,end-m.top+1])
 }
 return {box,parts}
}
async function decode(url){
 const image=new Image();image.src=url;await image.decode();return image
}
async function repair(pages,settings){
 // A centred heading extends across both columns, including the end of the previous subject.
 for(const p of pages){
  if(!p.label.endsWith('left'))continue
  const right=pages[pages.indexOf(p)+1]
  if(!right||right.pageNo!==p.pageNo)continue
  for(const row of p.rows){
   if(!/^(mathematics|chemistry|physics)$/i.test(row.text.trim())||row.at[0]<p.w*.68)continue
   const prior=p.cuts.filter(c=>c.y<row.y)
   for(const side of [p,right]){
    const before=side.cuts.filter(c=>c.y<row.y)
    if(prior.length)for(const c of before)c.subject=prior.at(-1).subject
    const c=before.at(-1)
    if(c&&!c.parts.length)c.box[3]=Math.min(c.box[3],Math.floor(row.y-row.h*.53)-c.y)
   }
  }
 }
 const all=pages.flatMap(p=>p.cuts)
 const sequential=all.every(c=>c.n>0)&&new Set(all.map(c=>c.n)).size===all.length&&Math.max(...all.map(c=>c.n))-Math.min(...all.map(c=>c.n))===all.length-1
 if(sequential)for(const c of all)c.order=c.n
 for(let i=1;i<pages.length;i++){
  const prev=pages[i-1],p=pages[i],a=prev.cuts.at(-1),b=p.cuts[0]
  if(!a||!b||a.num||a.parts.length||a.n+1!==b.n||a.box[1]+a.box[3]<prev.h*.88)continue
  const lead=p.rows.filter(r=>r.y<b.y&&!/^(?:page |section |answer|solution|physics|chemistry|mathematics)/i.test(r.text))
  if(!lead.length||!lead.some(r=>/(?:^|\s)[(\[]?[1-4a-d]\s*[)\].:](?!\d)/i.test(r.text)))continue
  // Drop trailing blank space and thin footer rules before joining the
  // continuation. Preserve diagrams even if they have no text layer.
  const old=await decode(prev.url)
  const tail=Math.min(prev.h,Math.ceil(Math.max(a.y+25,...prev.rows.map(r=>r.y+r.h))+10))
  const from=Math.max(0,Math.floor(lead[0].y-lead[0].h*.78))
  let dest=prev.h
  if(tail<prev.h-20){
   const [strip,ink]=canvas(prev.w,prev.h-tail)
   ink.drawImage(old,0,-tail)
   const data=ink.getImageData(0,0,prev.w,prev.h-tail).data
   let last=tail
   for(let y=0;y<prev.h-tail;y++){
    let count=0
    for(let k=y*prev.w*4;k<(y+1)*prev.w*4;k+=4)if(data[k]<210)count++
    if(count>1&&count<prev.w*.55)last=tail+y+1
   }
   strip.width=1;dest=Math.min(prev.h,last+12)
  }
  if(from>=b.y)continue
  const [sheet,ctx]=canvas(prev.w,dest+b.y-from)
  ctx.drawImage(old,0,0,prev.w,dest,0,0,prev.w,dest)
  ctx.drawImage(await decode(p.url),0,from,p.w,b.y-from,0,dest,prev.w,b.y-from)
  const ratio=prev.w/p.w
  const extended=prev.rows.concat(lead.map(r=>({...r,y:r.y+dest-from,at:r.at.map(x=>x*ratio),items:r.items.map(t=>({...t,x:t.x*ratio,w:t.w*ratio,y:t.y+dest-from}))})))
  const box=[0,a.y,prev.w,sheet.height-a.y],parts=options(extended,box,ctx)
  if(parts.length!==5){sheet.width=1;continue}
  prev.rows=extended;prev.h=sheet.height;prev.url=sheet.toDataURL('image/jpeg',.96)
  a.parts=parts.map(part=>tight(ctx,box,part));a.box=box;delete a.trimmed;sheet.width=1
  a.reason='Four choices across a column or page break';a.check=false
 }
}
export async function read(file,settings,progress){
 const doc=await pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),standardFontDataUrl:new URL('./standard_fonts/',import.meta.url).pathname,isEvalSupported:false,stopAtErrors:false}).promise
 let previousDivider=0
 let ocr,pages=[],subject=settings.subject,section=0,context=null,main=false
 async function ensureOCR(){
 if(ocr)return
 if(!window.Tesseract)await new Promise((resolve,reject)=>{let s=document.createElement('script');s.onload=resolve;s.onerror=reject;s.src='/reader/tesseract.min.js';document.head.append(s)})
 const path=location.origin+'/reader/'
 ocr??=await window.Tesseract.createWorker('eng',1,{workerPath:path+'worker.min.js',corePath:path+'tesseract-core-lstm.wasm.js',langPath:path.slice(0,-1),gzip:false,workerBlobURL:false})
 }
 try{
 for(let n=Math.max(1,settings.from||1);n<=Math.min(settings.to||doc.numPages,doc.numPages);n++){
 progress('Reading page '+n+' of '+doc.numPages)
 const page=await doc.getPage(n),base=page.getViewport({scale:1}),scale=Math.min(1600/base.width,3000/base.height),view=page.getViewport({scale})
 const [sheet,ctx]=canvas(view.width,view.height)
 await page.render({canvasContext:ctx,viewport:view}).promise
 const text=await page.getTextContent()
 const words=text.items.filter(w=>w.str?.trim()).map(w=>{
 const [x,y]=view.convertToViewportPoint(w.transform[4],w.transform[5])
 return {x,y:y-w.height*scale*.85,h:w.height*scale,t:w.str,w:w.width*scale}
 })
 let divider=pageDivider(ctx,sheet.width,sheet.height,words,settings.cols,Math.round(previousDivider*sheet.width))
 if(!settings.cols&&!settings.solutionFile){
  const boundary=streamDivider(words,sheet.width)
  if(boundary&&(!divider||Math.abs(boundary-divider)>sheet.width*.018))divider=boundary
 }
 if(divider&&!settings.split)divider=clearDivider(ctx,sheet.width,sheet.height,divider)
 if(settings.cols===2&&settings.split)divider=Math.round(sheet.width*settings.split/100)
 previousDivider=divider/sheet.width
 let cols=divider?2:1
 let scannedPage=null
 for(let col=0;col<cols;col++){
 const left=col?divider:0,right=col?sheet.width:divider||sheet.width
 const w=right-left,h=sheet.height,[part,c]=canvas(w,h)
 c.drawImage(sheet,-left,0)
 let items=words.filter(a=>a.x>=left-1&&a.x<right-1).map(a=>({...a,x:a.x-left}))
 let rows=lines(items),warn='',usedOCR=false
 if(scannedPage){
  rows=lines(scannedPage.filter(a=>a.x>=left&&a.x<right).map(a=>({...a,x:a.x-left})))
  usedOCR=true
 }else if(settings.ocr&&(!hasNumberedText(rows)&&!detect(rows,w,h).length&&!rows.some(r=>/answer key|solutions?|^\s*(?:Q\.?\s*)?\d{1,3}\s*[.)]/i.test(r.text))||items.length<3||(items.length<14&&!detect(rows,w,h).length&&!/answer key/i.test(rows.map(x=>x.text).join(' '))&&page.getViewport({scale:1}).width>0&&!rows.some(r=>/section|JEE\s*Main|ExamGOAL/i.test(r.text))))){
 progress('Scanning page '+n+' of '+doc.numPages+' · OCR')
 try{
 await ensureOCR()
 const {data}=await ocr.recognize(part,{},{text:true,blocks:true})
 const recognized=recognizedWords(data)
 const boundary=!divider&&!settings.cols&&!settings.solutionFile&&streamDivider(recognized,w)
 if(boundary){
  scannedPage=recognized;divider=clearDivider(ctx,sheet.width,sheet.height,boundary);previousDivider=divider/sheet.width
  cols=2;col=-1;part.width=1;continue
 }
 const scanned=lines(recognized)
 if(items.length<14||hasNumberedText(scanned)||detect(scanned,w,h).length||scanned.length>rows.length){
 rows=scanned;usedOCR=true
 }
 }catch{warn='OCR unavailable. Draw the question areas manually.'}
 }
 if(settings.solutionFile){
 pages.push({pageNo:n,rows:rows.map(({text})=>({text})),warn,cuts:[]});part.width=1;continue
 }
 const rawRows=rows
 const keyIndex=keyStart(rows)
 if(keyIndex>=0)rows=rows.slice(0,keyIndex)
 const clipHeight=keyIndex<0?h:Math.max(1,Math.floor(rawRows[keyIndex].y-rawRows[keyIndex].h*.45))
 const textLines=rows.map(r=>r.text).join(' ')
 const advanced=/JEE\s*\(Advanced\)\s*2026/i.test(textLines)&&cols===1
 const heading=textLines.match(/SECTION\s*([1-4])\s*\(Maximum/i)
 if(heading)section=+heading[1]
 if(advanced&&doc.numPages===34&&settings.subject==='Auto')subject=n<=10?'Mathematics':n<=24?'Physics':'Chemistry'
 main=main||/JEE\s*Main\b/i.test(textLines)
 let previous=-1
 const starts=detect(rows,w,clipHeight,c)
 // Remove detected solution links before encoding any question or option pixels.
 if(/examgoal/i.test(textLines)){
 for(const row of rows){
 const j=row.text.search(/open solution/i)
 if(j<0)continue
 const x=row.at[j]
 if(x>w*.82&&x<w*.92){
 c.fillStyle='white'
 c.fillRect(Math.floor(x-w*.012),Math.floor(row.y-w*.101),w*.115,w*.117)
 }
 }
 }
 const crosses=cols===2?cutThroughInk(c,w,h,col?'right':'left'):null
 const cuts=starts.map((a,i)=>{
 const answer=rows.find(r=>r.y>a.y&&r.y<(starts[i+1]?.y??clipHeight)&&inlineKey(r.text))
 if(answer){
 a.inline=inlineKey(answer.text)
 a.box[3]=Math.min(a.box[3],Math.max(1,Math.floor(answer.y-answer.h*.45)-a.y))
 }

 context=sectionBefore(rows,previous,a.box[1],context,main)
 previous=a.box[1]
 if(settings.subject==='Auto')subject=a.subject||subject
 const sec=advanced?section:0
 const num=sec===3
 const layout=advanced&&!num?grid(c,rows,a,w,h):null
 let box=layout?.box||a.box
 if(advanced&&!layout){
 // Keep content below the usual footer line when the page has no footer.
 const footer=rows.find(r=>r.y>h*.94&&r.y>box[1]+20&&/^(?:page\s+)?\d+\s*(?:of|\/)\s*\d+$/i.test(r.text.trim()))
 if(footer)box=[0,box[1],w,Math.min(box[3],Math.floor(footer.y-5)-box[1])]
 if(num)box=tight(c,[0,0,w,h],box)
 }
 // Freeze both boundaries before looking for choices. A neighbouring
 // question must never supply a missing label, even on a shared text row.
 const block=rows.filter(r=>r.y>=box[1]&&r.y<box[1]+box[3])
 const areas=num?[]:(layout?.parts||options(block,box,c,a))
 const figure=!layout&&besideFigure(c,box,areas)
 let parts=areas.map((part,i)=>figure&&i===0?part:tight(c,box,part))
 if(!layout&&crossesPrint(c,box,parts)){
  const retry=refineCuts(c,box,areas).map((part,i)=>figure&&i===0?part:tight(c,box,part))
  if(validParts(box,retry)&&!crossesPrint(c,box,retry))parts=retry
 }
 const decision=classify(rows,a,parts,sec||context,!!sec)
 if(a.recovered)decision.reason='Recovered four printed labels'
 if(figure)decision.reason='Side diagram kept with the question'
 if(a.inferred){decision.check=true;decision.reason='Four unlabelled values found. Confirm their order before grading.'}
 if(!parts.length&&!sec&&rows.some(r=>r.y>=a.y&&r.y<a.y+box[3]&&/æ{3,}/i.test(r.text))){
  Object.assign(decision,{num:true,multi:false,check:false,reason:'Printed numerical answer blank'})
 }
 if(!decision.num&&parts.length!==5){
 decision.check=true
 decision.reason='Check choice boundaries. Keep the full image or draw the stem and four options.'
 }
 return {...a,box,sideFigure:figure,inkRisk:!decision.num&&crossesPrint(c,box,parts),subject:subject==='Auto'?'Physics':subject,parts,key:'',...decision,points:sec===1?3:4,zero:sec===3&&decision.num,grid:!!layout}
 })
 context=sectionBefore(rows,previous,Infinity,context,main)
 for(const cut of cuts)cut.trimmed=trimBottom(c,cut.box,cut.parts)
 pages.push({w,h,crosses,divider:divider?Math.round(1000*divider/sheet.width)/10:50,rows:rawRows,ocr:usedOCR,pageNo:n,cuts,warn,side:cols===2?(col?'right':'left'):null,label:'Page '+n+(cols===2?(col?' · right':' · left'):''),url:part.toDataURL('image/jpeg',.92)})
 part.width=1
 }
 page.cleanup();sheet.width=1
 }
 if(!settings.solutionFile){
 progress('Checking question boundaries and cross-page options…')
 await repair(pages,settings);reconcileTypes(pages)
 let ocrUnavailable=false
 for(const pg of pages){
 let image
 for(const cut of pg.cuts){
  if(cut.trimmed)cut.box[3]=Math.min(cut.box[3],cut.trimmed)
  delete cut.trimmed
  const issue=pg.crosses?.(cut.box)?'The column divider crosses printed content. Check the split.':checkCrop(cut,pg.rows,pg.side)
  if(issue){
   cut.parts=[];cut.check=true;cut.cropWarning=issue;cut.reason=issue
   continue
  }
  // A whole page can have a readable text layer but broken option glyphs.
  // Retry the single question with its own local coordinates and larger text.
  if(settings.ocr&&!settings.wholePaper&&!ocrUnavailable&&!cut.num&&(!cut.parts.length||cut.inkRisk||!validParts(cut.box,cut.parts))){
   progress('Reading choices again · '+pg.label+' · Q'+cut.n)
   try{await ensureOCR()}catch{ocrUnavailable=true}
   if(ocr){
    let patch,zoom
    try{
     image??=await decode(pg.url)
     const [x,y,w,h]=cut.box,local=[0,0,w,h]
     const scale=Math.min(2.4,1900/w,2600/h)
     const [base,ctx]=canvas(w,h);patch=base
     ctx.drawImage(image,x,y,w,h,0,0,w,h)
     const [large,scaled]=canvas(w*scale,h*scale);zoom=large
     scaled.drawImage(base,0,0,w*scale,h*scale)
     const result=await ocr.recognize(large,{tessedit_pageseg_mode:'6'},{text:true,blocks:true})
     const retryRows=lines(recognizedWords(result.data).map(t=>({t:t.t,x:t.x/scale,y:t.y/scale,h:t.h/scale,w:t.w/scale})))
     const original=pg.rows.filter(r=>r.y>=y&&r.y<y+h).map(r=>({...r,y:r.y-y,at:r.at.map(a=>a-x),items:r.items.map(m=>({...m,x:m.x-x,y:m.y-y}))}))
     const report={},areas=options(retryRows,local,ctx,report,original)
     if(areas.length===5&&!report.inferred){
      const figure=besideFigure(ctx,local,areas)
      const fixed=refineCuts(ctx,local,areas).map((part,i)=>figure&&i===0?part:tight(ctx,local,part))
      if(validParts(local,fixed)&&!crossesPrint(ctx,local,fixed)&&![original,retryRows].some(rows=>checkCrop({n:cut.n,box:local,parts:fixed},rows,pg.side))){
       cut.parts=fixed;cut.sideFigure=figure;cut.inkRisk=false;cut.recovered=true
       if(cut.reason.startsWith('Check choice boundaries')||cut.inferred&&cut.reason.startsWith('Four unlabelled')){
        cut.check=false;cut.inferred=false
       }
       cut.reason='Four choices located on a second scan'
      }
     }
    }catch{/* Preserve the first pass if local recognition fails. */}
    finally{if(patch)patch.width=1;if(zoom)zoom.width=1}
   }
  }
  useWhole(cut,pg.rows,!validParts(cut.box,cut.parts))
 }
 }
 }
 for(const pg of pages)delete pg.crosses
 progress('Matching printed answers…')
 const extra=[]
 if(settings.autoKeys!==false&&settings.to&&settings.to<doc.numPages){
 for(let n=settings.to+1;n<=doc.numPages;n++){
 const page=await doc.getPage(n),view=page.getViewport({scale:2})
 const content=await page.getTextContent()
 const words=content.items.filter(i=>i.str?.trim()).map(i=>{
 const [x,y]=view.convertToViewportPoint(i.transform[4],i.transform[5])
 return {x,y:y-i.height*1.7,h:i.height*2,w:i.width*2,t:i.str}
 })
 extra.push({pageNo:n,rows:lines(words),cuts:[]});page.cleanup()
 }
 }
 if(settings.autoKeys!==false)matchKeys([...pages,...extra],settings.subject)
 return pages
 }finally{await ocr?.terminate();await doc.destroy()}
}
export async function crop(page,box){
 const im=new Image();im.src=page.url;await im.decode()
 const [x,y,w,h]=box
 if(!box.every(Number.isFinite)||x<0||y<0||w<1||h<1||x+w>im.naturalWidth||y+h>im.naturalHeight)throw Error('Crop outside the page. Redraw the question before saving.')
 const [out,c]=canvas(w,h)
 c.drawImage(im,-x,-y)
 try{return out.toDataURL('image/jpeg',.93)}finally{out.width=1;im.removeAttribute('src')}
}
window.arenaPDF={validParts,scanMetadata,read,crop,options,attachSolutions,attachPublishedSolutions:matchPublishedSolutions}
