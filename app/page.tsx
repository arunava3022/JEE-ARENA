// @ts-nocheck
"use client"
import {saveImport,loadImport,clearImport,savedImports} from './import-cache.mjs'
import {filterTests} from './test-search.mjs'
import {shiftEdge} from './crop-edge.mjs'
import {checkPDF} from './pdf-file.mjs'
import PYQ,{BankQuestion} from './PYQ'
import PaperPicker from './PaperPicker'
import {pyqScore} from './api/paper-pyq.mjs'
import {solveInput,forReview,reviewPrompt,parseReview} from './solve-input.mjs'
import {normalizeKey,modelInfo,enableModel,suggest} from './assist.mjs'
import {useLayoutEffect,useRef,useState as state,useEffect as effect} from 'react'
import {Search as SearchIcon,LockKeyhole,Moon,Sun,Radio,Swords,Notebook,Maximize,PanelRight,RotateCcw,ZoomIn,Type,LayoutDashboard,Files,ChartNoAxesColumn,Plus,ArrowRight,ImagePlus,Clock,Copy,Trash2,GraduationCap,BookOpen,CheckCircle2,ChevronRight,ClipboardList,Users,Target} from 'lucide-react'
const subjects=['Physics','Chemistry','Mathematics'],opts=['A','B','C','D'],blank={mode:'photo',text:'',key:'',subject:'Physics',solution:'',num:false}
const sample=[
['A body starts from rest with acceleration 3 m/s². Find the displacement in 4 seconds (m).','24','s = at²/2'],
['A resistance of 6 Ω is connected across 12 V. Find current (A).','2','I = V/R'],
['Which quantity has the dimensions of impulse?',['Power','Momentum','Torque','Energy'],'B','Impulse equals the change in momentum.'],
['For a spring oscillator, quadrupling the mass multiplies the period by',['4','2','1/2','1/4'],'B','T is proportional to √m.'],
['Find the pH of 0.001 M HCl at 25°C.','3','pH = −log₁₀[H⁺]'],
['How many radial nodes are in a 5p orbital?','3','n − l − 1 = 5 − 1 − 1'],
['Which molecule is linear?',['H₂O','SO₂','CO₂','NH₃'],'C','Carbon has two bonding domains.'],
['Which ion is diamagnetic?',['Fe³⁺','Cu²⁺','Mn²⁺','Zn²⁺'],'D','Zn²⁺ has a filled d subshell.'],
['If f(x) = x³ − 2x, find f′(2).','10','f′(x) = 3x² − 2'],
['Find the sum of the roots of 2x² − 8x + 1 = 0.','4','Sum = −b/a'],
['Evaluate ∫₀¹ x³ dx.',['1/2','1/3','1/4','1'],'C','Evaluate x⁴/4 at the limits.'],
['How many distinct arrangements of ARENA exist?',['60','120','24','30'],'A','5! / 2! = 60']
].map(([text,b,c,d],i)=>({text,options:d?b:null,key:d?c:b,solution:d||c,num:!d,subject:subjects[Math.floor(i/4)]}))
let teacherSession=""
let queue=Promise.resolve()
function api(op,params={}){
 const call=async()=>{const r=await fetch('/api',{signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(op==='upload'?60000:20000):undefined,method:'POST',headers:{'Content-Type':'application/json','x-teacher-session':location.search.includes('test=')?'':teacherSession,'x-student-test':(new URLSearchParams(location.search).get('test')||'').replace(/[^a-zA-Z0-9-]/g,''),'x-arena-mode':(new URLSearchParams(location.search).has('test')||new URLSearchParams(location.search).has('student'))?'student':'teacher'},body:JSON.stringify({op,classCode:new URLSearchParams(location.search).get('class'),...params})});if(r.status===403&&location.search.includes('teacher='))throw Error('Workspace locked. Reload and use your teacher password.');if(r.status===401)throw Error('Sign in to JEE Arena');if(!r.ok)throw Error('Connection failed. Reload to retry.');const x=await r.json();if(x.error)throw Error(x.error);return x}
 if(["monitor","pulse","subjectPercentiles"].includes(op)||params.background)return call()
 queue=queue.then(call,call);return queue
}
function toggle(q,current,o){return q.multi?opts.filter(l=>l===o?!current.includes(l):current.includes(l)).join(''):o}
function scheme(q){return (q.multi?'Multiple correct · Select all that apply':q.num?'Numerical':'Single correct')+' · +'+(q.points||4)+' / '+(q.zero?'0':'−1')+(q.multi?' · Partial credit for correct subsets':'')}
function maxMarks(qs){return qs.reduce((sum,q)=>sum+(q.points||4),0)}
// Keep a small, tab-local window of decoded images. Every crop shares its source.
const pool=new Map()
function sourceFor(key){return '/api?key='+encodeURIComponent(key)+(teacherSession?'&teacher=1':'')}
function loadPicture(src,priority='high'){
 const current=pool.get(src)
 if(current){pool.delete(src);pool.set(src,current);if(priority==='high')current.img.fetchPriority='high';return current.promise}
 const img=new Image()
 img.fetchPriority=priority
 img.decoding='async'
 const item={img}
 item.promise=new Promise((resolve,reject)=>{
 let retry=0,timeout,finished=false
 function fail(){
 if(finished)return
 clearTimeout(timeout)
 if(!retry++&&src.startsWith('/api?')){begin();return}
 finished=true
 if(pool.get(src)===item)pool.delete(src)
 reject(Error('Image unavailable'))
 }
 function begin(){
 timeout=setTimeout(fail,10000)
 img.onload=()=>{if(!img.naturalWidth)return fail();finished=true;clearTimeout(timeout);item.ready=true;resolve(img)}
 img.onerror=fail
 img.src=retry?src+'&retry='+Date.now():src
 }
 begin()
 })
 pool.set(src,item)
 while(pool.size>8)pool.delete(pool.keys().next().value)
 return item.promise
}
function validBox(image,b){
 return Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]>=0&&b[1]>=0&&b[2]>1&&b[3]>1&&b[0]+b[2]<=image.naturalWidth+1&&b[1]+b[3]<=image.naturalHeight+1
}
function paint(canvas,image,box){
 const [x,y,w,h]=box.map(Math.round)
 canvas.width=w;canvas.height=h
 const context=canvas.getContext('2d')
 context.fillStyle='#fff';context.fillRect(0,0,w,h)
 context.drawImage(image,x,y,w,h,0,0,w,h)
}
function figureMask(parts){
 if(parts?.length!==5)return
 const [stem,...choices]=parts
 if(stem[0]||stem[1]||!choices.every(p=>p[1]>=0&&p[1]+p[3]<=stem[3]&&p[0]+p[2]<stem[2]*.93))return
 return choices
}
function Bitmap({image,box,label='Question',mask}){
 const ref=useRef(null)
 const [x,y,w,h]=box
 useLayoutEffect(()=>{paint(ref.current,image,[x,y,w,h])
 if(mask)for(const part of mask)ref.current.getContext('2d').fillRect(...part)
 },[image,x,y,w,h,mask])
 return <canvas ref={ref} className="slice" role="img" aria-label={label} style={{width:'100%',maxWidth:Math.max(180,w*.76),height:'auto',aspectRatio:w+'/'+h}}/>
}
function Slice({src,box,mask}){
 const ref=useRef(null),[loaded,L]=state(null),[tries,retry]=state(0)
 effect(()=>{
 let live=true,watch
 function begin(){
 watch?.disconnect()
 loadPicture(src).then(image=>{if(live)L({src,image})}).catch(()=>{if(live)L({src,error:true})})
 }
 if(src.startsWith('data:')||!window.IntersectionObserver)begin()
 else{watch=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))begin()},{rootMargin:'450px'});watch.observe(ref.current)}
 return()=>{live=false;watch?.disconnect()}
 },[src,tries])
 const r=loaded?.src===src?loaded:null
 return <span className="imageSlot" ref={ref}>{r?.image?(validBox(r.image,box)?<Bitmap image={r.image} mask={mask} box={box}/>:<span role="alert">Crop outside image. Redraw this area.</span>):r?.error?<span role="button" tabIndex={0} onClick={e=>{e.stopPropagation();L(null);retry(tries+1)}}>Image unavailable · Retry</span>:<span className="shimmer">Loading image…</span>}</span>
}
function QuestionBody({q,qs,idx,val,review,update}){
 const src=q.img?sourceFor(q.img):'', [image,L]=state(()=>pool.get(src)?.ready?pool.get(src).img:null),[failed,F]=state(false),[tries,T]=state(0),[whole,W]=state(false),[scale,Z]=state(1)
 const dialog=useRef(null)
 effect(()=>{
 if(!src)return
 let live=true
 loadPicture(src).then(im=>{if(live)L(im)}).catch(()=>{if(live)F(true)})
 return()=>{live=false}
 },[src,tries])
 effect(()=>{
 if(src&&!image)return
 let cancel=false
 const timer=setTimeout(async()=>{
 for(const n of [idx+1,idx+2,idx-1]){
 if(cancel)return
 if(qs[n]?.img)await loadPicture(sourceFor(qs[n].img),'low').catch(()=>{})
 }
 },160)
 return()=>{cancel=true;clearTimeout(timer)}
 },[image,idx,qs,src])
 const split=image&&!whole&&!q.num&&q.parts?.length===5&&q.parts.every(b=>validBox(image,b))
 const full=image&&[0,0,image.naturalWidth,image.naturalHeight]
 return <>
 {q.pyq&&<BankQuestion n={q.pyq} review={review}/>}
 {q.text&&<h3>{q.text}</h3>}
 {src&&!image&&(failed?<div className="recover" role="alert"><b>Question image couldn’t load.</b><p>Retry here or move to another question and return later.</p><button onClick={()=>{F(false);T(tries+1)}}>Retry image</button> <a target="_blank" rel="noreferrer" href={src}>Open original</a></div>:<div role="status" className="shimmer waitImage">Loading question {idx+1}…</div>)}
 {image&&<><div className="imageTools">{q.parts?.length===5&&!q.num&&<button aria-pressed={whole} onClick={()=>W(!whole)}>{whole?'Separate choices':'Full question'}</button>}<button onClick={()=>{Z(1);dialog.current.showModal()}}><ZoomIn/> Enlarge</button></div>
 <div className="stem"><Bitmap image={image} mask={split?figureMask(q.parts):null} box={split?q.parts[0]:full}/></div>
 <dialog className="magnify" ref={dialog} aria-label="Full question image"><header><b>Question {idx+1}</b><div><button aria-label="Zoom out" disabled={scale<=1} onClick={()=>Z(scale-.5)}>−</button> {scale*100}% <button aria-label="Zoom in" disabled={scale>=3} onClick={()=>Z(scale+.5)}>+</button> <button onClick={()=>dialog.current.close()}>Close</button></div></header><div className="pan">{scale&&<img src={image.src} alt="Full question with original options" style={{width:(scale*100)+'%'}}/>}</div></dialog></>}
 {image&&!q.num&&!split&&!q.options?.length&&<small className="wholeLegend">{q.multi?'Select all correct choices':'Select one choice'} · A = 1 · B = 2 · C = 3 · D = 4</small>}
 {q.num?<input disabled={review} aria-label="Numerical answer" placeholder="Enter numerical answer" inputMode="decimal" value={val} onChange={e=>{if(/^-?\d*\.?\d*$/.test(e.target.value))update({v:e.target.value})}}/>:<div className={'answers '+(!split&&!q.options?.length?'compact':'')}>
 {opts.map((o,i)=><button key={o} disabled={review} className="answerTile" aria-pressed={val.includes(o)} onClick={()=>update({v:toggle(q,val,o)})}><span className={q.multi?'square':''}>{val.includes(o)?'✓ '+o:o}</span>{split?<Bitmap image={image} box={q.parts[i+1]} label={'Option '+o}/>:q.options?.[i]}</button>)}</div>}
 </>
}
function optionView(q,i){return q.parts?.length===5&&!q.num?<Slice src={sourceFor(q.img)} box={q.parts[i+1]}/>:q.options?.[i]}
function Worked({q}){
 const [pics,show]=state([]),[msg,set]=state('')
 if(!q.workedId)return null
 async function load(){
 set('Loading…')
 try{const res=await api('worked',{id:q.workedId});show(res.pages);set('')}catch(e){set(e.message)}
 }
 return <div>{!pics.length?<button disabled={msg==='Loading…'} onClick={load}>View worked solution</button>:pics.map((src,i)=><img key={i} src={src} alt={'Worked solution, part '+(i+1)} style={{display:'block',width:'100%',maxWidth:680,height:'auto',margin:'8px auto'}}/>)}{msg&&<small>{msg}</small>}</div>
}
function KeyEntry({q,apply}){
 const [input,set]=state('')
 const key=normalizeKey(input,q)
 return <div className="row"><input style={{width:155}} aria-label="Answer by number or letter" placeholder={q.multi?'1,3 or A,C':'1–4 or A–D'} value={input} maxLength={15} onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&key){e.preventDefault();apply(key);set('')}}}/>
 <button disabled={!key} onClick={()=>{apply(key);set('')}}>Set {key||'answer'}</button></div>
}
function Proposed({item,apply,skip}){
 return <div className="proposal"><b>{item.source} · Suggested answer {item.key}</b><p>{item.why}</p><div className="row"><button className="blue" onClick={()=>apply(item.key)}>Use {item.key}</button><button onClick={skip}>Enter manually</button></div></div>
}
function EditorSolver({q,apply}){
 const [result,set]=state(null),[busy,B]=state(false)
 const signature=JSON.stringify(q)
 effect(()=>{set(null)},[signature])
 async function solve(){
 B(true)
 try{
 const info=await modelInfo()
 const item=await suggest(q,q.text||'',q.options,q.img?async()=>{const r=await fetch(sourceFor(q.img));if(!r.ok)throw Error();return r.blob()}:null,info,new AbortController().signal)
 set({signature,item})
 }finally{B(false)}
 }
 return result?.signature===signature?(result.item?<Proposed item={result.item} apply={apply} skip={()=>set({signature})}/>:<p>Enter the answer manually. No reliable suggestion was available.</p>):<button disabled={busy} onClick={solve}>{busy?'Checking…':'Try solving'}</button>
}
function PDFPicker({title,file,select,busy,reading,onRead}){
 const [error,fail]=state(''),[all,showAll]=state(false)
 async function browse(){
 try{
 const [handle]=await window.showOpenFilePicker({multiple:false})
 await choose([await handle.getFile()])
 }catch(e){if(e.name!=='AbortError')fail('The system picker is unavailable here. Try Choose PDF or open the site in Chrome.')}
 }
 async function choose(files){
 if(busy||!files?.length)return
 fail('')
 if(files.length!==1)return fail('Choose one PDF for this field.')
 onRead(true)
 try{select(await checkPDF(files[0]))}
 catch(e){fail(e.message)}
 finally{onRead(false)}
 }
 return <div className="pdfPicker" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();choose(e.dataTransfer.files)}}>
 <b>{title}</b>
 <div className="pdfControl">
 <Files aria-hidden="true"/>{reading?'Checking PDF…':file?'Replace PDF':all?'Browse all files':'Choose PDF'}
 <input type="file" aria-label={title} disabled={busy} accept={all?undefined:'.pdf,application/pdf'} onChange={e=>{
 const files=Array.from(e.currentTarget.files||[])
 e.currentTarget.value=''
 choose(files)
 }}/>
 </div>
 <div role="status">{file?<span><CheckCircle2 size={16}/> {file.name} · {Math.max(1,Math.round(file.size/1024))} KB</span>:'Select a PDF saved on this device.'}</div>
 {error&&<p role="alert">{error}</p>}
 <div className="row"><button type="button" disabled={busy} onClick={()=>showAll(!all)}>{all?'Filter by PDF':'Show all file types'}</button>
 {typeof window!=='undefined'&&window.isSecureContext&&window.self===window.top&&typeof window.showOpenFilePicker==='function'&&<button type="button" disabled={busy} onClick={browse}>System picker</button>}
 {file&&<button type="button" disabled={busy} onClick={()=>{select(null);fail('')}}>Remove</button>}</div>
 </div>
}
function ChatReview({all,refresh}){
 const [offset,shift]=state(0),[raw,input]=state(''),[msg,tell]=state(''),[batch,keep]=state(null)
 const total=all.filter(({c})=>!c.key&&!c.keyIssue&&!c.check&&!c.proposal).length
 const start=offset<total?offset:0
 const available=batch?[]:forReview(all,window.arenaPDF.scanMetadata,start)
 if(!available.length&&!batch)return null
 function apply(){
 try{
 if(batch.some(it=>all[it.id-1]?.c!==it.c||it.c.key||it.c.check||it.c.keyIssue||it.c.proposal||JSON.stringify(solveInput(window.arenaPDF.scanMetadata(all[it.id-1].pg,it.c)))!==JSON.stringify({text:it.text,choices:it.choices})))throw Error('Questions changed. Reset this group and copy again.')
 const items=parseReview(batch,raw)
 if(!items.length)throw Error('No answers to review yet.')
 for(const {c,...item} of items)c.proposal=item
 input('');keep(null);tell('');refresh()
 }catch(e){tell(e.message)}
 }
 return <details className="importNote"><summary>Review unsolved questions with ChatGPT</summary>
 <p>Copy up to 10 questions into ChatGPT. Check the text first and include a screenshot for diagrams or stacked equations. Nothing is sent automatically.</p>
 {!batch?<div className="row"><button onClick={()=>{keep(available);tell('')}}>Prepare questions {start+1}–{start+available.length} of {total}</button>{total>10&&<button onClick={()=>shift(start+10>=total?0:start+10)}>{start+10>=total?'First group':'Next group'}</button>}</div>:<>
 <textarea aria-label="Questions for ChatGPT" readOnly rows={7} value={reviewPrompt(batch)} onFocus={e=>e.target.select()}/>
 <div className="row"><button onClick={async()=>{try{await navigator.clipboard.writeText(reviewPrompt(batch));tell('Copied. Paste into ChatGPT.')}catch{tell('Select the question text above and copy it.')}}}>Copy questions</button><a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a></div>
 <textarea aria-label="Paste numbered suggestions" rows={4} placeholder="Paste the reply here, e.g. Q5: B | explanation" value={raw} onChange={e=>input(e.target.value)}/>
 <div className="row"><button disabled={!raw.trim()} onClick={apply}>Load suggestions for review</button><button onClick={()=>{keep(null);input('');tell('')}}>Reset group</button></div>
 {msg&&<p role="status">{msg}</p>}</>}</details>
}
async function ensureReader(){
 if(!window.arenaPDF?.validParts)await new Promise((resolve,reject)=>{let s=document.createElement('script');s.type='module';s.src='/reader/import.mjs?v=39';s.onload=()=>window.arenaPDF?resolve():reject(Error('PDF reader unavailable. Try an updated Chrome or Safari.'));s.onerror=()=>reject(Error('PDF reader did not load. Check your connection and use an updated Chrome or Safari.'));document.head.append(s)})
}
function ImportButton({paper,open}){
 const [resume,mark]=state(false)
 effect(()=>{
  let mounted=true
  loadImport(paper.id,true).then(x=>{if(mounted)mark(!!x&&paper.lastImport!==x.batch)}).catch(()=>{})
  return ()=>{mounted=false}
 },[paper.id,paper.lastImport])
 return <button className="pdfButton draftPDF" onClick={open}><Files/> {resume?'Resume PDF import':'Import PDF'}</button>
}
function PDFImport({paper,save,close,updatePaper}){
 const [loading,loadingSet]=state(true),[cacheStatus,showCache]=state('')
 const initialTitle=useRef(paper.title),initialMin=useRef(paper.min)
 const source=useRef(null),sequence=useRef(0),finished=useRef(false),batch=useRef('')
 const [blocked,setBlocked]=state(false)

 const [wholePaper,setWholePaper]=state(false)
 const splitChoices=c=>!wholePaper&&!c.num&&c.parts.length===5
 const [divider,setDivider]=state(50)
 const [drawing,setDrawing]=state(false),sheetRef=useRef(null)
 const [checking,check]=state('')
 const [bulk,pasteKeys]=state('')
 const [info,model]=state({state:'checking'}),[auto,autoSet]=state(true),[working,work]=state(false),stop=useRef(null)
 effect(()=>{modelInfo().then(model);return ()=>stop.current?.abort()},[])
 async function enable(){
 progress('Preparing on-device AI…')
 try{await enableModel(info.vision);model(await modelInfo())}catch{fail('AI could not start. You can still use calculations and manual entry.')}finally{progress('')}
 }
 async function assist(data){
 const jobs=data.flatMap(pg=>pg.cuts.filter(c=>!c.check&&!c.key&&!c.keyIssue&&!c.proposal).map(c=>({pg,c})))
 if(!jobs.length)return
 const control=new AbortController()
 stop.current=control;work(true)
 try{
 const provider=await modelInfo();model(provider)
 for(const [i,{pg,c}] of jobs.entries()){
 if(control.signal.aborted)break
 progress('Checking missing answers · '+(i+1)+' of '+jobs.length)
 const {text,choices}=solveInput(window.arenaPDF.scanMetadata(pg,c))
 const item=await suggest(c,text,choices,async()=>{const url=await window.arenaPDF.crop(pg,c.box);return (await fetch(url)).blob()},provider,control.signal)
 if(control.signal.aborted)break
 if(item){c.proposal=item;delete c.manual}
 else c.manual=provider.state==='available'?'No verified suggestion. Check the equation or diagram.':'No matching calculation. Use ChatGPT review or enter the answer.'
 }
 }finally{work(false);progress('');change([...data])}
 }
 const [solFile,sol]=state(null),[solCols,columns]=state(0),[scanNote,note]=state('')
 const [file,setFile]=state(null),[settings,set]=state({cols:0,subject:'Auto',from:1,to:0,ocr:true,autoKeys:true}),[pages,change]=state([]),[idx,go]=state(0),[status,progress]=state(''),[error,fail]=state(''),[drag,draw]=state(null),[fix,adjust]=state(null)
 const page=pages[idx],busy=!!status||!!checking,all=pages.flatMap(pg=>pg.cuts.map(c=>({pg,c}))),ready=all.filter(e=>e.c.key)
 if(all.every(it=>it.c.order))all.sort((a,b)=>a.c.order-b.c.order)
 effect(()=>{
 let mounted=true
 async function resume(){
  try{
   const x=await loadImport(paper.id)
   if(!mounted||!x)return
   if(x.batch===paper.lastImport){await clearImport(paper.id);return}
   if(x.pages.length)await ensureReader()
   if(!mounted)return
   batch.current=x.batch
   source.current=[x.file,x.solFile,x.pages[0]]
   setFile(x.file);sol(x.solFile);set(x.settings);columns(x.solCols);note(x.scanNote)
   change(x.pages);go(x.idx);pasteKeys(x.bulk);autoSet(x.auto);setWholePaper(x.wholePaper)
   updatePaper(old=>old?.id===paper.id?{...old,title:old.title===x.initialTitle||old.title==='Untitled test'?x.title:old.title,min:old.min===x.initialMin||old.min===180?x.min:old.min}:old)
  }catch(e){if(mounted){setBlocked(true);fail('Could not restore local work. Retry or continue without restoring.')}}
  finally{if(mounted)loadingSet(false)}
 }
 resume()
 return ()=>{mounted=false}
 },[paper.id])
 async function checkpoint(){
  if(finished.current||!file||loading||blocked)return false
  const serial=++sequence.current
  batch.current ||= crypto.randomUUID()
  const stamp=[file,solFile,pages[0]]
  const writeSource=stamp.some((v,i)=>v!==source.current?.[i])
  showCache('Saving on this device…')
  try{
   await saveImport(paper.id,{file,solFile,pages,idx,settings,solCols,scanNote,bulk,auto,wholePaper,title:paper.title,min:paper.min,initialTitle:initialTitle.current,initialMin:initialMin.current,batch:batch.current},writeSource)
   if(sequence.current===serial){
    source.current=stamp
    showCache('Saved in this browser · '+new Date().toLocaleTimeString())
   }
   return true
  }catch{
   if(sequence.current===serial)showCache('Local save failed. Keep this tab open and add to draft before leaving.')
   return false
  }
 }
 effect(()=>{void checkpoint()},[file,solFile,pages,idx,settings,solCols,scanNote,bulk,auto,wholePaper,paper.title,paper.min,loading,blocked])
 async function pauseImport(){
  progress('Saving import…')
  try{
   if(!await checkpoint()){
    if(confirm('Local save failed. Leave without saving recent changes?'))close()
    return
   }
   if(paper.title.trim()&&paper.min>=1&&paper.min<=360)await save(paper)
   close()
  }catch(e){fail('Import saved locally. Could not update the draft. '+e.message)}
  finally{progress('')}
 }
 async function discard(){
  if(!confirm('Discard this local PDF import and its edits? Questions already in the draft will stay.'))return
  finished.current=true
  try{await clearImport(paper.id);close()}catch{finished.current=false;fail('Could not discard the local copy.')}
 }
 const unsure=all.filter(({c})=>c.check)
 const simpleChecks=unsure.filter(({c})=>c.inferred&&!c.num&&!c.multi&&!c.cropWarning&&!c.inkRisk&&!c.keyIssue&&c.reason?.startsWith('Four unlabelled')&&splitChoices(c))
 const missing=all.filter(({c})=>!c.key)
 const values=bulk.trim()?bulk.trim().split(/\r?\n/):[]
 const additions=values.length===all.length?values.map((raw,i)=>({c:all[i].c,key:normalizeKey(raw,all[i].c),raw:raw.trim()})).filter(x=>x.raw&&x.raw!=='-'&&!x.c.key):[]
 const invalid=additions.filter(x=>!x.key||x.c.check)
 function applyBulk(){
 if(invalid.length||!additions.length)return
 for(const {c,key} of additions){c.key=key;delete c.proposal;delete c.keyIssue;delete c.manual}
 change([...pages]);pasteKeys('')
 }
 const proposals=missing.filter(x=>x.c.proposal)
 const matched=all.filter(({c})=>c.keySource)
 function modify(c,patch){
 if(['key','num','subject','box','parts'].some(k=>k in patch)){delete c.proposal;delete c.manual}
 if((patch.subject&&patch.subject!==c.subject||patch.box)&&c.solutionPage){delete c.solutionPage;c.solution=''}
 if(c.keySource&&(patch.subject||patch.box)&&!('key' in patch))patch.key=''
 if('key' in patch&&patch.key!==c.key){delete c.keySource;delete c.keyIssue}
 Object.assign(c,patch);change([...pages])
 }
 function findBlank(){
 const item=missing[0]
 if(!item)return
 adjust(null);go(pages.indexOf(item.pg))
 requestAnimationFrame(()=>requestAnimationFrame(()=>document.querySelector('.cut.noKey')?.scrollIntoView({block:'center'})))
 }
 function inspect(){
 const item=unsure[0]
 if(!item)return
 adjust(null);go(pages.indexOf(item.pg))
 requestAnimationFrame(()=>requestAnimationFrame(()=>document.querySelector('.cut.needsCheck')?.scrollIntoView({block:'center'})))
 }
 function setKind(c,type){
 const num=type==='1',multi=type==='2'
 const same=num===c.num&&multi===!!c.multi
 modify(c,{num,multi,inferred:false,check:false,reason:'Teacher confirmed',zero:same&&c.zero,points:same?c.points:4,key:same?c.key:''})
 }
 async function scan(cols=settings.cols,split=0){
 if(!Number.isInteger(settings.from)||settings.from<1||!Number.isInteger(settings.to)||settings.to!==0&&settings.to<settings.from){fail('Enter whole page numbers starting at 1. The last page must be at or after the first.');return}
 if(pages.length&&!confirm('Rescan the question paper? This replaces unsaved cuts and answers in this preview. Saved drafts are unchanged.'))return
 try{
 fail('');progress('Opening PDF…')
 await ensureReader()
 let data=await window.arenaPDF.read(file,{...settings,cols,split,wholePaper},progress)
 if(!data.length)throw Error('Choose a valid page range.')
 for(const page of data)for(const c of page.cuts){c.chapter=suggestTopic(page.rows.filter(r=>r.y>=c.box[1]&&r.y<c.box[1]+c.box[3]).map(r=>r.text).join(' '))}
 if(solFile){
 if(file===solFile||file.name===solFile.name&&file.size===solFile.size&&file.lastModified===solFile.lastModified)throw Error('Select different files for questions and solutions.')
 const extra=await window.arenaPDF.read(solFile,{...settings,cols:solCols,from:1,to:0,autoKeys:false,solutionFile:true},msg=>progress('Solutions · '+msg))
 const report=window.arenaPDF.attachSolutions(data,extra,settings.subject,settings.autoKeys)
 note(extra.some(p=>p.warn)?'Some solution pages could not be scanned. Check the answers manually.':report?'Checked question numbers 1–'+report.expected+' against the solutions. '+(report.removed?report.removed+' extra cuts merged.':''):'')
 }
 adjust(null);draw(null);setDrawing(false);set({...settings,cols});pasteKeys('');change(data);go(Math.max(0,data.findIndex(pg=>pg.cuts.length)))
 if(auto)await assist(data)
 }catch(e){fail(e.message||'Could not open this PDF. Try an unlocked PDF.')}finally{progress('')}
 }
 function xy(e){
 const svg=e.currentTarget, matrix=svg.getScreenCTM()
 if(matrix){
 const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
 return [Math.max(0,Math.min(page.w,Math.round(point.x))),Math.max(0,Math.min(page.h,Math.round(point.y)))]
 }
 let r=svg.getBoundingClientRect();return [Math.max(0,Math.min(page.w,Math.round((e.clientX-r.left)*page.w/r.width))),Math.max(0,Math.min(page.h,Math.round((e.clientY-r.top)*page.h/r.height)))]}
 function rect(d){return [Math.min(d.x,d.a),Math.min(d.y,d.b),Math.abs(d.x-d.a),Math.abs(d.y-d.b)]}
 effect(()=>{setDrawing(false);draw(null);setDivider(page?.divider||50)},[idx,page?.url])
 effect(()=>{if(fix){setDrawing(false);sheetRef.current?.scrollIntoView({block:'center'})}},[fix])
 function reframe(c,box){
 // A manually selected rectangle should be shown in full for review.
 modify(c,{box,parts:[],reviewParts:null,cropWarning:null,inkRisk:false,check:true,reason:'Check the adjusted image and answer'})
 }
 function finish(e){
 if(!drag)return
 let [a,b]=xy(e),box=rect({...drag,a,b});draw(null)
 if(box[2]<18||box[3]<12)return
 if(fix){
 const {c,i}=fix
 if(i===-1)reframe(c,box)
 else{
 const [x,y,w,h]=c.box
 if(box[0]<x||box[1]<y||box[0]+box[2]>x+w||box[1]+box[3]>y+h){fail('Draw inside the selected question.');return}
 let parts=[...(fix.pending||c.parts)];parts[i]=[box[0]-x,box[1]-y,box[2],box[3]];if(fix.pending&&i<4){adjust({c,i:i+1,pending:parts});fail("");return}if(!window.arenaPDF.validParts(c.box,parts)){fail('These choices overlap. Draw the option inside its own area.');return}
 modify(c,{parts,cropWarning:null})
 }
 adjust(null)
 }else{
 setDrawing(false);page.cuts.push({box,key:'',check:true,reason:'Manual cut',num:false,subject:settings.subject==='Auto'?'Physics':settings.subject,parts:[]})
 page.cuts.sort((a,b)=>a.box[1]-b.box[1]);change([...pages])
 }
 fail('')
 }
 async function commit(){
 fail('')
 try{
 let qs=[...paper.qs]
 for(const {c} of all)if(splitChoices(c)&&!window.arenaPDF.validParts(c.box,c.parts))throw Error('Check overlapping choices in Q'+c.n+' before saving.')
 for(const {pg,c} of all){
 progress('Adding question '+(qs.length-paper.qs.length+1)+' of '+all.length)
 const bounds=c.box.join(',')
 if(!c.upload||c.upload.bounds!==bounds){
  const image=await window.arenaPDF.crop(pg,c.box)
  const {key}=await api('upload',{image})
  c.upload={key,bounds}
  await checkpoint()
 }
 const {key}=c.upload
 qs.push({mode:'photo',source:window.arenaPDF.scanMetadata(pg,c),chapter:c.chapter,subject:c.subject,img:key,text:'',key:(c.key??"").trim(),num:c.num,multi:!!c.multi,points:c.points||4,zero:!!c.zero,solution:c.solution||'',parts:splitChoices(c)?c.parts:[]})
 }
 progress("Saving draft…")
 await save({...paper,qs,lastImport:batch.current})
 finished.current=true
 await clearImport(paper.id).catch(()=>{})
 close();scrollTo(0,0)
 }catch(e){fail(e.message)}finally{progress('')}
 }
 if(loading)return <article className="pdfUI" role="status">Checking for saved work…</article>
 if(blocked)return <article className="pdfUI"><p role="alert">{error}</p><button onClick={close}>Close and retry</button><button onClick={()=>{fail('');setBlocked(false)}}>Continue without restoring</button></article>
 return <article className="pdfUI"><header><h2>Import questions & solutions</h2><div className="row">
 {file?<><button disabled={busy} onClick={pauseImport}>← Back to editor (save)</button>
 <button disabled={busy} onClick={discard}>Discard import</button></>:<button disabled={busy} onClick={close}>← Back to editor</button>}</div></header>
 {file&&<p role="status">{cacheStatus} · Resume from Tests on this device. Use Add to draft to save the questions to your account.</p>}
 {!page?<><p>Choose a question paper and optionally a separate key or worked solutions. Both files are read on this device. Only question crops and reviewed text are added to your draft.</p>
 <div className="filePair">
 <PDFPicker title="1 · Question paper" file={file} select={setFile} busy={busy} reading={checking==='paper'} onRead={v=>check(v?'paper':'')}/>
 <PDFPicker title="2 · Solutions or key (optional)" file={solFile} select={sol} busy={busy} reading={checking==='key'} onRead={v=>check(v?'key':'')}/>
 </div>
 <details className="pickerHelp"><summary>File picker won’t open?</summary>
 <p>Open the <a href="/?teacher=1" target="_blank" rel="noopener noreferrer">teacher workspace</a> in Chrome or Safari and open your draft. If your PDF is greyed out, select “Show all file types” and browse again.</p>
 </details>

 {solFile&&<label>Solutions layout<select disabled={busy} value={solCols} onChange={e=>columns(+e.target.value)}><option value="0">Auto-detect columns</option><option value="1">One column</option><option value="2">Two columns</option></select></label>}
 <h3>Question paper settings</h3><p>You can import questions without a key and release marks later.</p>
 <label className="keySwitch"><input type="checkbox" checked={wholePaper} onChange={e=>setWholePaper(e.target.checked)}/> Keep every MCQ and its printed options in one image</label>
 <p className="autoHelp">Separate choices are the default. With OCR on, we retry unclear cuts before using the full question. Students answer with A–D below the image.</p>
 <div className="fields"><label>First page<input type="number" min={1} value={settings.from} onChange={e=>set({...settings,from:+e.target.value})}/></label><label>Last page<input type="number" min={1} placeholder="End of paper" value={settings.to||''} onChange={e=>set({...settings,to:+e.target.value})}/></label>
 <label>Layout<select value={settings.cols} onChange={e=>set({...settings,cols:+e.target.value})}><option value="0">Auto-detect columns</option><option value="1">One column</option><option value="2">Two columns</option></select></label></div>
 <div className="row"><select aria-label="Default subject" value={settings.subject} onChange={e=>set({...settings,subject:e.target.value})}><option value="Auto">Auto · full paper</option>{subjects.map(s=><option key={s}>{s}</option>)}</select><label><input type="checkbox" checked={settings.ocr} onChange={e=>set({...settings,ocr:e.target.checked})}/> Use English OCR for scans · keep clear printed numbering</label></div>
 <label className="keySwitch"><input type="checkbox" checked={settings.autoKeys} onChange={e=>set({...settings,autoKeys:e.target.checked})}/> Match printed answers automatically</label>
 <label className="keySwitch"><input type="checkbox" checked={auto} disabled={busy} onChange={e=>autoSet(e.target.checked)}/> Try solving missing answers</label>
 <p className="autoHelp">{info.state==='available'?(info.vision?'On-device AI can read question images and text.':'On-device AI can read extracted text only.'):info.state==='unavailable'?'This browser has no built-in AI. Local calculations still run. You can also copy unresolved questions to ChatGPT for review.':info.state==='checking'?'Checking on-device AI…':'Optional on-device AI requires a browser model download.'} Review suggestions before using them. Unresolved questions need a manual answer.</p>
 {['downloadable','downloading'].includes(info.state)&&<button disabled={busy} onClick={enable}>Enable on-device AI</button>}
 <p className="autoHelp">The reader separates numbered questions first, then looks for four options inside each question. Integer and decimal answers use a number field.</p>
 <button disabled={busy||!file} className="blue" onClick={()=>scan()}>Scan PDFs and review</button></>:<>
 {solFile&&<p className="importNote"><b>Solutions PDF · {all.filter(x=>x.c.external&&x.c.keySource).length} answers · {all.filter(x=>x.c.solution).length} text explanations</b><br/>{scanNote} Check numbered matches, formulas and page breaks. Explanations are text only. Remove unrelated text before saving.</p>}
 <div className="typeSummary"><b>{all.length} questions</b><span>{all.filter(x=>!x.c.num&&!x.c.multi).length} single correct</span><span>{all.filter(x=>x.c.num).length} numerical</span><span>{all.filter(x=>x.c.multi).length} multiple correct</span><span>{all.filter(x=>splitChoices(x.c)).length} split MCQs</span><span>{all.filter(x=>!x.c.num&&!splitChoices(x.c)).length} full-image MCQs</span>{!!unsure.length&&<button onClick={inspect}>Review uncertain ({unsure.length})</button>}</div>
 {simpleChecks.length>1&&<details className="importNote"><summary>Review {simpleChecks.length} sets of unlabelled options together</summary>
 {simpleChecks.map(({pg,c},i)=><div key={i}><b>{pg.label} · Q{c.n}</b><div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>{c.parts.slice(1).map(([x,y,w,h],j)=><div key={j}>{opts[j]}<Slice src={pg.url} box={[c.box[0]+x,c.box[1]+y,w,h]}/></div>)}</div></div>)}
 <button disabled={busy} onClick={()=>{for(const {c} of simpleChecks)Object.assign(c,{check:false,inferred:false,reason:'Teacher confirmed option order'});change([...pages])}}>Confirm these {simpleChecks.length} as single-choice in the order shown</button></details>}
 <div className="keySummary"><CheckCircle2/><b>{matched.length} matched from PDF</b><span>{ready.length-matched.length} confirmed</span>{missing.length?<button disabled={busy} onClick={findBlank}>Next missing answer ({missing.length})</button>:all.length>0?<b>All answers set</b>:null}</div>
 {!!missing.length&&<div className="row"><b>{proposals.length} suggestions · {missing.length-proposals.length} without a key · optional</b><button disabled={busy||missing.every(x=>x.c.check||x.c.keyIssue||x.c.proposal)} onClick={()=>assist(pages)}>Try unsolved questions</button></div>}
 {!!missing.length&&<p className="autoHelp">{info.state==='available'?'On-device AI and calculations enabled.':'Using local calculations. For more questions, use ChatGPT review below.'} {missing.filter(x=>x.c.check||x.c.keyIssue).length} blocked by type or answer conflicts.</p>}
 {!!proposals.length&&<div className="row"><button disabled={busy} onClick={()=>{adjust(null);go(pages.indexOf(proposals[0].pg));requestAnimationFrame(()=>requestAnimationFrame(()=>document.querySelector('.cut .proposal')?.scrollIntoView({block:'center'})))}}>Next suggestion</button><button disabled={busy} onClick={()=>{for(const {c} of proposals){delete c.proposal;c.manual=true}change([...pages])}}>Discard remaining suggestions</button></div>}
 <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0,margin:0}}>
 <ChatReview all={all} refresh={()=>change([...pages])}/>
 <details><summary>Paste an answer list</summary>
 <p>Use one line per question in import order. Enter 1–4 or A–D for choices, 1,3 for multiple answers, and the actual number for numerical questions. Use a dash to skip. Existing answers stay unchanged.</p>
 <textarea rows={5} aria-label="Answer list in import order" value={bulk} onChange={e=>pasteKeys(e.target.value)} placeholder={'1\n2\n1,3\n-\n42'}/>
 <p>{values.length} of {all.length} lines · {invalid.length?invalid.length+' entries need a valid answer or confirmed type':additions.length+' new answers'}</p>
 {!!additions.length&&<p>{additions.map(({c,key})=>c.subject+' Q'+(c.n||all.findIndex(x=>x.c===c)+1)+' → '+(c.check?'check type':key||'invalid')).join(' · ')}</p>}
 <button disabled={!additions.length||!!invalid.length} onClick={applyBulk}>Apply reviewed answers</button></details>
 <label className="keySwitch"><input type="checkbox" disabled={!!fix} checked={wholePaper} onChange={e=>setWholePaper(e.target.checked)}/> Use full images and A–D buttons for all MCQs</label>
 <div className="layoutReview">
 <div><b>{page.label} · {page.side?'Two columns':'One column'}</b>
 <small>{page.side?'Each column is read separately, left first.':'If two columns appear in this preview, rescan them separately.'}</small></div>
 {page.side&&<button disabled={busy||!!fix} onClick={()=>go(idx+(page.side==='left'?1:-1))}>View {page.side==='left'?'right':'left'} column</button>}
 <button disabled={busy||!!fix} onClick={()=>scan(page.side?1:2)}>Rescan as {page.side?'one column':'two columns'}</button>
 </div>
 <details className="splitAdjust" key={page.pageNo}>
 <summary>Adjust column divider</summary>
 <p>Move the line into the blank space between columns. Rescanning applies that position to all question pages.</p>
 <div className="paperStrip">
 {pages.filter(pg=>pg.pageNo===page.pageNo).map(pg=><img key={pg.label} src={pg.url} alt={pg.label} style={{width:(pg.side?(pg.side==='left'?pg.divider:100-pg.divider):100)+'%'}}/>)}
 <span style={{left:divider+'%'}}/>
 </div>
 <label>Left column width · {divider}%<input aria-label="Column divider position" disabled={busy} type="range" min="30" max="70" step="0.1" value={divider} onChange={e=>setDivider(+e.target.value)}/></label>
 <button type="button" disabled={busy||!!fix} onClick={()=>scan(2,divider)}>Rescan at this divider</button>
 </details>
 <p>Check flagged questions, especially diagrams and page breaks. Tap Add area, then drag around a missed question. Review the preselected answers. Change any tick or enter a missing answer here or in the draft.</p>
 <div className="row"><button disabled={!idx||!!fix||busy} onClick={()=>go(idx-1)}>← Previous page or column</button><button disabled={idx>=pages.length-1||!!fix||busy} onClick={()=>go(idx+1)}>Next page or column →</button><select disabled={busy||!!fix} aria-label="PDF page" value={idx} onChange={e=>{adjust(null);go(+e.target.value)}}>{pages.map((pg,i)=><option value={i} key={i}>{pg.label} · {pg.cuts.length} cuts{pg.cuts.some(x=>!x.key)?' · Missing key':''}{pg.cuts.some(x=>x.check)?' · Check type':''}</option>)}</select><b>{ready.length} of {all.length} keyed</b>
 <button type="button" disabled={busy||!all.length||!!fix||!!unsure.length} className="blue" onClick={commit}>{status||('Add '+all.length+' to draft')}</button></div>
 {error&&<p role="alert">{error}</p>}
 {!busy&&!error&&!fix&&!!unsure.length&&<p>Review the {unsure.length} flagged questions above before adding to draft. Answers are optional.</p>}
 {!busy&&!error&&!fix&&!unsure.length&&!!proposals.length&&<p>Unconfirmed suggestions will be left blank. You can add the key later.</p>}
 {fix&&<div className="row"><b>{fix.pending&&<>Step {fix.i+1} of 5 · </>}Draw the new {fix.i<0?'question area':fix.i===0?'question stem':'option '+opts[fix.i-1]} on the page.</b><button onClick={()=>adjust(null)}>Cancel redraw</button></div>}
 {page.warn&&<p>{page.warn}</p>}
 {!fix&&<button type="button" aria-pressed={drawing} className={drawing?'blue':'pdfButton'} onClick={()=>{setDrawing(!drawing);draw(null)}}>{drawing?'Cancel drawing':'＋ Add area'}</button>}
 {drawing&&<p>Drag around one question. Scrolling resumes after you draw.</p>}
 <div className="pdfGrid"><svg ref={sheetRef} viewBox={'0 0 '+page.w+' '+page.h} className={'sheet'+(drawing||fix?' drawing':'')} onPointerDown={e=>{if(busy||!e.isPrimary||e.button!==0||(!drawing&&!fix))return;e.currentTarget.setPointerCapture(e.pointerId);let [x,y]=xy(e);draw({x,y,a:x,b:y})}} onPointerMove={e=>{if(drag){let [a,b]=xy(e);draw({...drag,a,b})}}} onPointerCancel={()=>draw(null)} onPointerUp={finish}>
 <image href={page.url} width={page.w} height={page.h}/>{[...page.cuts,...(drag?[{box:rect(drag)}]:[])].map((c,i)=><rect key={i} x={c.box[0]} y={c.box[1]} width={c.box[2]} height={c.box[3]} fill={fix?.c===c?'#ffba3425':'#355aff0b'} stroke={fix?.c===c?'orange':c.key?'#0ab37e':'#345de9'} strokeWidth="4"/>)}<g pointerEvents="none">{page.cuts.map((c,k)=>!wholePaper&&!c.num&&(fix?.c===c&&fix.pending?fix.pending:c.parts).map(([x,y,w,h],j)=><rect key={k+'-'+j} x={x+c.box[0]} y={y+c.box[1]} width={w} height={h} stroke={j?'#008672':'#6353db'} strokeWidth="3" fill={j?'#00ba8c0c':'none'} />))}</g></svg>
 <div className="cutList" key={idx}>{!page.cuts.length&&<p>No cuts found. Tap Add area to draw around a question.</p>}{page.cuts.map((c,i)=><div className={'cut '+(c.check?'needsCheck ':'')+(c.key?'':'noKey')} key={i}>
 <header><b>Q{c.n||i+1} · {c.num?'Numerical':c.multi?'Multiple correct':'Single correct'}</b><button onClick={()=>{page.cuts.splice(i,1);adjust(null);change([...pages])}}>Remove</button></header>
 {c.cropWarning&&<p role="alert">{c.cropWarning} Check the full image, adjust the column divider or redraw the question before confirming.</p>}
 <div className="whyType"><small>{c.check?'Check type · ':''}{c.reason}</small>{c.check&&<button onClick={()=>setKind(c,c.num?'1':c.multi?'2':'0')}>Confirm {c.num?'numerical':c.multi?'multiple':'MCQ'}</button>}</div>
 <div className="row"><select aria-label="Subject" value={c.subject} onChange={e=>modify(c,{subject:e.target.value})}>{subjects.map(s=><option key={s}>{s}</option>)}</select>
 <select aria-label="Question type" value={c.multi?2:+c.num} onChange={e=>setKind(c,e.target.value)}><option value={0}>MCQ</option><option value={1}>Integer / Numerical</option><option value="2">Multiple correct</option></select></div>
 <Slice src={page.url} mask={splitChoices(c)?figureMask(c.parts):null} box={splitChoices(c)?[c.box[0]+c.parts[0][0],c.box[1]+c.parts[0][1],...c.parts[0].slice(2)]:c.box}/>
 <input aria-label="Chapter" placeholder="Chapter (optional)" value={c.chapter||''} onChange={e=>modify(c,{chapter:e.target.value})}/>
 {c.proposal&&<Proposed item={c.proposal} apply={key=>modify(c,{key})} skip={()=>modify(c,{proposal:null,manual:true})}/>}
 {!c.num&&!wholePaper&&!c.parts.length&&c.reviewParts&&!c.cropWarning&&<button type="button" onClick={()=>modify(c,{parts:c.reviewParts,reviewParts:null,check:true,reason:'Check each restored option before confirming.'})}>Review separate choices</button>}
 {!c.num&&<KeyEntry key={String(c.n)+'-'+c.multi} q={c} apply={key=>modify(c,{key})}/>}
 <div className="keySource"><b>{c.keySource?(c.external?'✓ Solutions page ':'✓ Paper page ')+c.keySource+' · '+c.key:c.key?'✓ Confirmed · '+c.key:c.keyIssue||(c.proposal?'Review suggestion':typeof c.manual==='string'?c.manual:c.manual?'Enter manually':'Set answer manually')}</b>{c.key&&<button onClick={()=>modify(c,{key:''})}>Clear</button>}</div>
 {solFile&&<details open={!!c.solution}><summary>Explanation {c.solutionPage?'· solutions page '+c.solutionPage:'· add manually'}</summary><textarea aria-label="Review explanation" rows={4} maxLength={4000} value={c.solution||''} onChange={e=>modify(c,{solution:e.target.value})}/></details>}
 {c.num?<input type="number" step="any" placeholder="Correct answer" value={c.key} onChange={e=>modify(c,{key:e.target.value})}/>:<>
 <small>{!splitChoices(c)&&'Full image · '}{c.multi?'Select every correct option.':'1 = A · 2 = B · 3 = C · 4 = D'}</small><div className={splitChoices(c)?'':'wholeKeys'}>{opts.map((o,j)=><button className={'option '+(c.key.includes(o)?'picked':'')} key={o} aria-pressed={c.key.includes(o)} onClick={()=>modify(c,{key:toggle(c,c.key,o)})}>{c.key.includes(o)?'✓ '+o:o}{splitChoices(c)&&<Slice src={page.url} box={[c.box[0]+c.parts[j+1][0],c.box[1]+c.parts[j+1][1],...c.parts[j+1].slice(2)]}/>}</button>)}</div></>}
 <details><summary>Adjust crop edges</summary>
 <small>Move an edge by 8 pixels. This switches to the full image and clears any automatically matched answer and solution.</small>
 {['Left','Top','Right','Bottom'].map((name,edge)=><div className="row" key={name}><b style={{minWidth:68}}>{name}</b>{[-8,8].map(delta=>{
 const box=shiftEdge(c.box,edge,delta,page.w,page.h)
 return <button key={delta} disabled={!box||!!fix||drawing} onClick={()=>reframe(c,box)}>{edge%2?(delta<0?'↑ Up':'↓ Down'):(delta<0?'← Left':'→ Right')}</button>
 })}</div>)}</details>
 <div className="row"><button onClick={()=>adjust({c,i:-1})}>Redraw</button>{!wholePaper&&!c.num&&<button onClick={()=>{if(c.parts.length)modify(c,{reviewParts:c.parts,parts:[]});else adjust({c,i:0,pending:[]})}}>{c.parts.length?'Use full image':'Draw stem and choices'}</button>}</div>
 {splitChoices(c)&&<div className="row">Redraw {['Stem',...opts].map((o,i)=><button key={i} onClick={()=>adjust({c,i})}>{o}</button>)}</div>}
 </div>)}</div></div></fieldset></>}
 {working&&<button onClick={()=>stop.current?.abort()}>Stop and review</button>}
 {status&&<output>{status}</output>}{!page&&error&&<p role="alert">{error}</p>}</article>
}
function pic(q){if(q.pyq)return <BankQuestion n={q.pyq}/>;if(q.img&&q.parts?.length===5&&!q.num)return <Slice src={sourceFor(q.img)} mask={figureMask(q.parts)} box={q.parts[0]}/>;return q.img&&<a href={sourceFor(q.img)} target="_blank"><img loading="lazy" src={sourceFor(q.img)}/></a>}
function Editor({q,Q,busy,upload,commit}){
 const photo=(q.mode|| (q.img?'photo':'text'))==='photo',options=q.options||['','','','']
 const [preview,show]=state(false),[choice,choose]=state('')
 const set=patch=>{Q({...q,...patch});choose('')}
 const ready=photo?q.img:q.text.trim()&&(q.num||options.every(x=>x.trim()))
 const clean={...q,chapter:q.chapter??suggestTopic(q.text),parts:photo?q.parts||[]:[],mode:photo?'photo':'text',text:photo?q.caption??(q.img?q.text:''):q.text,img:photo?q.img:null,options:photo||q.num?null:options}
 delete clean.i;delete clean.caption
 return <article className="editor"><header><h2>{q.i==null?'Add question':'Edit question'}</h2><button onClick={()=>{show(!preview);choose('')}}>{preview?'Back to editor':'Student preview'}</button></header>
 {preview?<><small>{q.subject} · {scheme(q)}</small><h3 style={{whiteSpace:'pre-wrap'}}>{clean.text}</h3>{pic(clean)}{photo&&!q.img&&<p>Upload a photo to preview it.</p>}{q.num?<input type="number" placeholder="Numerical answer" value={choice} onChange={e=>choose(e.target.value)}/>:opts.map((o,i)=><button className={'option '+(choice.includes(o)?'blue':'')} key={o} onClick={()=>choose(toggle(q,choice,o))}>{o}　{optionView(clean,i)}</button>)}<small>Preview only · responses are not recorded</small></>:<>
 <div className="modes">{[['photo',ImagePlus,'Photo','Upload or paste a screenshot'],['text',Type,'Text','Write the question and options']].map(([mode,Icon,title,hint])=><button key={mode} disabled={busy} aria-pressed={photo===(mode==='photo')} onClick={()=>{if(photo!==(mode==='photo'))set({mode,key:'',caption:q.caption??(q.img&&photo?q.text:''),text:photo&&!q.mode?'':q.text})}}><Icon/><span>{title}<small>{hint}</small></span></button>)}</div>
 <div className="fields"><label>Subject<select value={q.subject} onChange={e=>set({subject:e.target.value})}>{subjects.map(s=><option key={s}>{s}</option>)}</select></label>
 <label>Answer type<select value={q.multi?2:+q.num} onChange={e=>set({num:e.target.value==='1',multi:e.target.value==='2',zero:false,points:4,key:''})}><option value="0">MCQ</option><option value="1">Integer / Numerical</option><option value="2">Multiple correct</option></select></label>
 <label>Chapter<input placeholder="Optional" value={q.chapter??suggestTopic(q.text)} onChange={e=>set({chapter:e.target.value})}/></label></div>
 {photo?<><label className="drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)upload(e.dataTransfer.files[0])}}><ImagePlus/> {busy?'Saving…':q.img?'Replace photo':'Drop a photo, browse or paste with Ctrl+V'}<small>{q.num?'Include the entire question.':'Include all four options in the photo.'} PNG, JPG or WebP.</small><input aria-label="Choose question photo" type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)upload(f)}}/></label>{pic(q)}<input placeholder="Caption (optional)" value={clean.text} onChange={e=>set({caption:e.target.value})}/></>:<>
 <b>Question</b><textarea value={q.text} placeholder="Enter your question…" onChange={e=>set({text:e.target.value})}/>
 {!q.num&&<><b>Options</b><p>Select the correct letter or letters, or leave the key blank for later.</p>{opts.map((o,i)=><div className="answer" key={o}><button aria-label={'Mark '+o+' correct'} aria-pressed={q.key.includes(o)} onClick={()=>set({key:toggle(q,q.key,o)})}>{o}</button><input aria-label={'Option '+o} placeholder={'Option '+o} value={options[i]} onChange={e=>set({options:options.map((x,j)=>j===i?e.target.value:x)})}/></div>)}</>}</>}
 {q.num?<label>Correct numerical answer (optional)<input type="number" step="any" value={q.key} onChange={e=>set({key:e.target.value})}/></label>:photo?<div className="row"><b>Correct answer</b>{opts.map(o=><button key={o} aria-pressed={q.key.includes(o)} onClick={()=>set({key:toggle(q,q.key,o)})}>{o}</button>)}</div>:<p>{q.key?'Correct answer · '+q.key:'You can add the key later.'}</p>}
 {!q.num&&<KeyEntry q={q} apply={key=>set({key})}/>}
 {!q.key&&<p>Answer optional. Marks will stay hidden until you complete and release the key.</p>}
 {!q.key&&(photo?q.img:q.text.trim())&&<EditorSolver q={clean} apply={key=>set({key})}/>}
 <Worked key={q.workedId} q={q}/>
 <textarea placeholder="Explain the solution (optional)" value={q.solution} onChange={e=>set({solution:e.target.value})}/>
 <div className="row">{['Save question','Save & add next'].map((s,j)=><button className={j?'':'blue'} key={s} disabled={busy||!ready} onClick={()=>commit(clean,j)}>{s}</button>)}<button disabled={busy} onClick={()=>Q(null)}>Cancel</button></div></>}</article>
}
function summary(values){
 const c=values.filter(v=>v===4||v?.kind==='correct').length,w=values.filter(v=>v===-1||v?.kind==='wrong').length,n=values.length,partial=values.filter(v=>v?.kind==='partial').length
 const score=values.reduce((a,v)=>a+(v?.points??v),0),loss=values.filter(v=>v===-1).length
 return {c,w,n,partial,loss,skip:n-c-w-partial,score,accuracy:c+w+partial?Math.round(100*c/(c+w+partial))+'%':'—'}
}
function Bar({values}){
 const {c,w,n,partial}=summary(values)
 return <div className="meter"><div style={{width:c*100/n+'%'}}/><div style={{width:w*100/n+'%'}}/><div style={{width:partial*100/n+'%',background:'#efa621'}}/></div>
}
function Ring({value,caption,percent,color,segments}){
 const fill=Math.min(100,Math.max(0,percent))
 return <div className="dial"><div className="arc" style={{background:segments||'conic-gradient('+color+' '+fill+'%,#e9eef8 0)'}}><div><b>{value}</b><small>{caption}</small></div></div></div>
}
function Outcomes({tot}){
 const right=tot.c*100/tot.n,wrong=(tot.c+tot.w)*100/tot.n
 return <div className="outcomes"><Ring segments={'conic-gradient(#07ad87 '+right+'%,#fa586e 0 '+wrong+'%,#efa621 0 '+((tot.c+tot.w+tot.partial)*100/tot.n)+'%,#dbe2f2 0)'} value={tot.accuracy} caption="Accuracy"/>
 <div><b>Response breakdown</b><div className="keys">{[['Correct',tot.c,'#07ad87'],['Incorrect',tot.w,'#fa586e'],['Partial',tot.partial,'#efa621'],['Skipped',tot.skip,'#a5b4d2']].map(([l,n,c])=><div key={l}><span style={{background:c}}/>{l}<b>{n}</b></div>)}</div><small>+{tot.score+tot.loss} earned · −{tot.loss} in penalties</small></div></div>
}
function Retry({t,history=[],start,details=false}){
 const sessions=history.filter(x=>x.pid===t.id),active=sessions.find(x=>x.score===null),finished=sessions.filter(x=>x.score!==null)
 if(t.live!==3)return <small className="retryHint">Reattempt unlocks when solutions are released.</small>
 return <div className="practiceBox"><button className="retryButton" onClick={()=>{if(active||confirm('Start a fresh '+t.min+'-minute practice attempt? Your original score and class rank stay unchanged.'))start(t.id,'retry')}}><RotateCcw/>{active?(active.end>Date.now()?'Resume practice':'Finish expired attempt'):'Reattempt'}</button>
 {details&&<><p>Private practice · Only the first submission counts toward class rank and percentile.</p>
 {finished.length>0&&<details><summary>Practice history · Best {Math.max(...finished.map(x=>x.score))} / {t.maxMarks??4*t.n}</summary>
 {finished.map((x,i)=><header key={x.id}><b>Reattempt {finished.length-i}</b><span>{x.score} / {t.maxMarks??4*t.n}</span><button onClick={()=>start(t.id,'start',x.id)}>Review</button></header>)}</details>}</>}
 </div>
}
function SubjectPercentiles({id,total}){
 const [data,set]=state(null),[retry,reload]=state(0)
 effect(()=>{
   let active=true
   set(null)
   api('subjectPercentiles',{id}).then(x=>{if(active)set(x.breakdown||false)})
     .catch(()=>{if(active)set(false)})
   return ()=>{active=false}
 },[id,total,retry])
 return <section className="subjectResults">
   <h3>Subject percentiles</h3>
   {data===null?<small>Loading subject results…</small>:!data?
    <button onClick={()=>reload(retry+1)}>Retry subject results</button>:
    <><table><thead><tr><th>Subject</th><th>Marks</th><th>Percentile</th></tr></thead>
    <tbody>{Object.entries(data).map(([subject,b])=>
      <tr key={subject}><th scope="row">{subject}</th><td>{b.score} / {b.max}</td>
      <td><strong>{b.percentile.toFixed(2)}</strong></td></tr>)}</tbody></table>
    <small>Each percentile shows the share of students who scored the same or lower in that subject. Only first submissions count.</small></>}
 </section>
}
function PublishedKey({paper,status,refresh,replace}){
 const [keys,setKeys]=state(()=>paper.qs.map(q=>String(q.key??'')))
 const [bulk,paste]=state(''),[busy,work]=state(false),[message,tell]=state('')
 const normalized=keys.map((k,i)=>paper.qs[i].pyq?paper.qs[i].key:normalizeKey(k,paper.qs[i]))
 const count=normalized.filter(Boolean).length
 const invalid=keys.findIndex((k,i)=>k.trim()&&!normalized[i])
 const dirty=normalized.some((k,i)=>k!==(paper.qs[i].key||''))
 async function act(op){
 if(op==='release'&&!confirm('Release the answer key, marks and rankings to students? This closes the test permanently.'))return
 work(true);tell('')
 try{
 await api(op,{id:paper.id,...(op==='saveKey'?{p:{keys:normalized}}:{})})
 if(op==='saveKey'){
 replace({...paper,qs:paper.qs.map((q,i)=>({...q,key:normalized[i]}))})
 setKeys(normalized);tell('Key saved privately. Marks are still hidden.')
 }else await refresh(op)
 }catch(e){tell(e.message)}finally{work(false)}
 }
 return <article className="lateKey">
 <h2>Answer key · {count} / {keys.length}</h2>
 <p>Students see “Result pending” until you release the key. Save partial answers anytime. Pause new attempts and wait for active timers to finish before release.</p>
 <details><summary>Paste an answer list</summary><p>One answer per question, in order. Use A–D or 1–4, AC for multiple choices, the actual number for numerical answers and a dash to skip. PYQ keys stay fixed.</p>
 <textarea rows={5} aria-label="Published paper answer list" value={bulk} onChange={e=>paste(e.target.value)}/>
 <button disabled={busy} onClick={()=>{
 const lines=bulk.trim().split(/\r?\n/)
 if(lines.length!==keys.length)return tell('Enter exactly '+keys.length+' lines.')
 setKeys(keys.map((v,i)=>paper.qs[i].pyq||!lines[i].trim()||lines[i].trim()==='-'?v:lines[i].trim()));tell('Check the answers and save the key.');paste('')
 }}>Fill answers</button></details>
 <div className="lateGrid">{paper.qs.map((q,i)=><label key={i}>Q{i+1} · {q.pyq?'PYQ':q.num?'Number':q.multi?'Multiple':'Single'}
 <input disabled={busy||!!q.pyq} aria-invalid={!!keys[i]&&!normalized[i]} placeholder={q.num?'Value':q.multi?'AC':'A–D'} value={keys[i]} onChange={e=>{setKeys(keys.map((k,j)=>i===j?e.target.value:k));tell('')}}/></label>)}</div>
 {invalid>=0&&<p role="alert">Check the answer to Q{invalid+1}.</p>}
 <div className="row"><button className="blue" disabled={busy||invalid>=0||!dirty} onClick={()=>act('saveKey')}>Save key</button>
 {status===1?<button disabled={busy||dirty||invalid>=0} onClick={()=>act('pause')}>Pause new attempts</button>:<button className="blue" disabled={busy||dirty||count!==keys.length} onClick={()=>act('release')}>Release key &amp; marks</button>}</div>
 <small role="status">{message||(dirty?'Unsaved changes. Save your key before leaving.':'')}</small></article>
}
function Results({tests,done,teacher,start,refresh,focus,history,pending=[]}){
 const [pick,select]=state(focus),[query,search]=state('')
 const available=tests.filter(t=>done.some(r=>r.pid===t.id))
 const t=available.find(x=>x.id===pick)||available[0]
 const head=<><header><h1>{teacher?'Class results':'My results'}</h1><button onClick={refresh}>Refresh results</button></header>
 {pending.map(t=><article key={t.id} className="pendingScore"><b>{t.title} · Result pending</b><p>{teacher?'Complete the answer key in Tests and release marks.':'Submission saved. Your score, rank and answers will appear when your teacher releases the key.'}</p></article>)}</>
 if(!t&&pending.length)return head
 if(teacher&&!t&&tests.some(x=>x.locked)&&!tests.some(x=>!x.locked))return <>{head}<article className="empty"><i><LockKeyhole/></i><h2>Select a paper</h2><p>Go to Tests and open a paper to see its class results.</p></article></>
 if(!t)return <>{head}<article className="empty"><i><ChartNoAxesColumn/></i><h2>No submissions yet</h2><p>Scores, rank and percentile appear after the first submission.</p></article></>
 const group=done.filter(r=>r.pid===t.id).sort((a,b)=>b.score-a.score)
 const r=group[0],max=t.maxMarks??t.n*4,delta=+(r.score-r.mean).toFixed(1)
 const bins=['Below 0','0–24%','25–49%','50–74%','75–100%'].map((label,i)=>({label,n:group.filter(row=>row.score<0?i===0:1+Math.min(3,Math.floor(row.score*4/max))===i).length}))
 return <div className="results">{head}<div className="picker"><select aria-label="Choose test" value={t.id} onChange={e=>{select(e.target.value);search('')}}>{available.map(x=><option value={x.id} key={x.id}>{x.title}</option>)}</select><small>{t.n} questions · {max} marks · {r.total} submitted</small></div>
 <div className="scoreHero"><div><label>{teacher?'CLASS AVERAGE':'YOUR SCORE'}</label><div className="big">{teacher?r.mean:r.score}<span> / {max}</span></div>
 <div>{teacher?'Highest score '+r.best+' · Lowest '+r.lowest:delta===0?'At the class average':Math.abs(delta)+' marks '+(delta>0?'above':'below')+' average'}</div></div>
 <div className="heroRank"><label>{teacher?'SUBMISSIONS':'CLASS RANK'}</label><h2>{teacher?r.total:'#'+r.ranking}<small>{teacher?'':' of '+r.total}</small></h2>{teacher?group.filter(x=>x.score===r.best).length+' at the top score':'Highest score · '+r.best}</div></div>
 {teacher?<article><h3>Score distribution</h3><small>Students grouped by percentage of total marks</small><div className="histogram">{bins.map(({n,label},i)=><div key={label}><b>{n}</b><div style={{background:['#fc5d7c','#ff9f43','#8b67fc','#3284ff','#05af91'][i],height:Math.max(3,n*110/Math.max(...bins.map(x=>x.n)))}}/><small>{label}</small></div>)}</div></article>:
 <article><div className="rings"><Ring value={(100*r.score/max).toFixed(1)+'%'} percent={100*r.score/max} caption="Score" color="#4266ff"/><Ring value={Number(r.percentile).toFixed(2)} percent={r.percentile} caption="Class percentile" color="#9553ef"/><Ring value={r.attempted+'/'+t.n} percent={100*r.attempted/t.n} caption="Attempted" color="#00ad99"/></div>
 {t.live===3?<SubjectPercentiles key={t.id} id={t.id} total={r.total}/>:<p className="locked">Subject percentiles will appear when your teacher releases results.</p>}
 <div className="compare"><h3>Score comparison</h3>{[['You',r.score,'#496bff'],['Class average',r.mean,'#9156ee'],['Highest',r.best,'#08b799']].map(([l,n,c])=><div key={l}><span>{l}</span><div className="meter"><div style={{background:c,width:Math.max(0,n/max*100)+'%'}}/></div><b>{n}</b></div>)}</div>
 <Retry t={t} history={history} start={start} details/>
 {t.live===3?<button className="blue" onClick={()=>start(t.id)}>Review answers & subject accuracy</button>:<p className="locked">Your teacher will release solutions and detailed accuracy after the test closes.</p>}</article>}
 <p className="note">Class percentile is the percentage of submitted scores at or below yours on this paper. Ties share a rank. This is a classroom comparison. Official NTA scores are separate.{r.total===1?' Only one submission so far.':''}</p>
 {teacher&&<article key={t.id}><ClassReport id={t.id}/><header><h2>Leaderboard</h2><input type="search" placeholder="Search students" aria-label="Search students" value={query} onChange={e=>search(e.target.value)}/></header>
 <div className="ladder"><div><b>Rank</b><b>Student</b><b>Marks</b><b>Percentile</b></div>{group.filter(x=>(x.name||'').toLowerCase().includes(query.toLowerCase())).map((x,i)=><div key={i}><b className={'place p'+x.ranking}>#{x.ranking}</b><span>{x.name}</span><b>{x.score}</b><strong>{Number(x.percentile).toFixed(2)}</strong></div>)}</div></article>}</div>
}

function Report({qs,entries,teacher=false}){
 const [filter,F]=state('all')
 const group=filter==='all'?entries:[entries[+filter]||entries[0]]
 const values=group.flatMap(e=>e.values),tot=summary(values),avg=+(tot.score/group.length).toFixed(1)
 const topics=[...new Set(qs.map(q=>q.chapter?.trim()?q.subject+' · '+q.chapter.trim():null).filter(Boolean))]
 const hardest=qs.map((q,i)=>({q,i,values:group.map(e=>e.values[i])})).sort((a,b)=>summary(a.values).c-summary(b.values).c)
 function download(){
 const grid=[['Name','Score','Rank','Class percentile','Correct','Wrong','Partial','Skipped','Accuracy',...qs.map((q,i)=>'Q'+(i+1))],...entries.map(e=>{let s=summary(e.values);return ["'"+e.name,s.score,entries.findIndex(x=>summary(x.values).score===s.score)+1,(100*(entries.length-entries.findIndex(x=>summary(x.values).score===s.score))/entries.length).toFixed(2),s.c,s.w,s.partial,s.skip,s.accuracy,...e.values.map(v=>v?.points??v)]})]
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\uFEFF'+grid.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')],{type:'text/csv'}));link.download='JEE-results.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
 }
 return <div className="report">{teacher&&<header><select aria-label="Select student" value={filter} onChange={e=>F(e.target.value)}><option value="all">Whole class ({entries.length})</option>{entries.map((e,i)=><option key={i} value={i}>{e.name} · {summary(e.values).score} marks</option>)}</select><button onClick={download}>Export class CSV</button></header>}
 <div className="summary">{[[teacher&&filter==='all'?'Mean score':'Score',avg+' / '+maxMarks(qs)],['Accuracy',tot.accuracy],['Correct',tot.c],['Wrong',tot.w],['Partial',tot.partial],['Skipped',tot.skip]].map(([l,v])=><div key={l}>{l}<b>{v}</b></div>)}</div>
 <Outcomes tot={tot}/><h3>Subject breakdown</h3><small>Green = correct · Coral = wrong · Amber = partial · Grey = skipped. Accuracy excludes skips.</small>
 {[...subjects,...topics].map(s=>{let vs=group.flatMap(e=>e.values.filter((_,i)=>qs[i].subject===s||qs[i].subject+' · '+qs[i].chapter?.trim()===s));let a=summary(vs);return vs.length?<div key={s} className="metric"><header><b>{s}</b><small>{a.c} correct · {a.w} wrong · {a.partial} partial · {a.skip} skipped · {a.accuracy} accuracy</small></header><Bar values={vs}/></div>:null})}
 <details><summary>{teacher&&filter==='all'?'Question analysis · lowest correct rate first':'Review missed questions'} </summary>
 {hardest.filter(x=>teacher&&filter==='all'||!summary(x.values).c).map(({i,q,values})=>{let a=summary(values);return <details key={i}><summary>Q{i+1} · {q.subject} · {Math.round(100*a.c/a.n)}% correct · {a.c}/{a.n} correct · {a.w} wrong · {a.partial} partial · {a.skip} skipped</summary><p>Mean visible time · {duration(group.reduce((sum,e)=>sum+(e.times?.[i]||0),0)/Math.max(1,group.filter(e=>e.times?.[i]).length))}</p><p>{q.text}</p>{pic(q)}{(q.parts?.length===5&&!q.num?opts:q.options)?.map((o,j)=><div key={j}>{opts[j]}. {optionView(q,j)}</div>)}<b>Answer · {q.key}</b><p>{q.solution}</p><Worked key={q.workedId} q={q}/></details>})}
 {tot.c===tot.n&&group.length===1&&<p>Every question correct.</p>}</details></div>
}
function ClassReport({id}){
 const [data,set]=state(null)
 return <details onToggle={async e=>{if(e.currentTarget.open&&!data)set(await api('report',{id}))}}><summary>View class analysis</summary>{data?.entries?.length?<Report {...data} teacher/>:<p>Loading results…</p>}</details>
}

function duration(seconds){
 if(!seconds)return '—'
 return Math.floor(seconds/60)+'m '+Math.floor(seconds%60)+'s'
}
function stamp(ms){return ms?new Date(ms).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):''}
function localDate(ms){return ms?new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16):''}
function Options({p,P,db}){
 return <details className="settings" open={!!p.qs.some(q=>q.source)||!!p.opens}><summary>Schedule and student access</summary><div className="fields">{['opens','closes'].map(k=><label key={k}>{k==='opens'?'Opens':'Closes'} · local time<input type="datetime-local" value={localDate(p[k])} onChange={e=>P({...p,[k]:e.target.value?+new Date(e.target.value):null})}/></label>)}
 <label>Show in<select value={p.batch||(p.listed?'listed':'')} onChange={e=>P({...p,listed:e.target.value==='listed',batch:e.target.value==='listed'?'':e.target.value})}><option value="listed">My classroom</option><option value="">Student link only</option>{db.groups.map(g=><option key={g.code} value={g.code}>{g.title}</option>)}</select></label></div>
 <p>{p.batch?'Batch members will see this in Tests.':p.listed?'Students who unlock your classroom will see this in Tests.':'Share the student link after publishing.'} {p.opens>Date.now()?'Questions unlock on '+stamp(p.opens)+'.':'The test opens on publication.'} Closing time ends active attempts.</p>
 <div className="row">{[['shuffle','Shuffle within each subject'],['mix','Shuffle independent text options']].map(([k,l])=><label key={k}><input type="checkbox" checked={!!p[k]} onChange={e=>P({...p,[k]:e.target.checked})}/> {l}</label>)}</div>
 <small>Keep shuffling off for linked passages, ordered choices and questions referring to letters.</small></details>
}
function Groups({db,teacher,home}){
 const [groups,G]=state([]),[title,T]=state(''),[label,L]=state(db.brand?.title||'JEE Arena'),[image,B]=state(db.brand?.image||'')
 async function load(x={}){G((await api('groups',x)).groups)}
 effect(()=>{if(teacher)load()},[])
 return <><h1>Batches</h1><article><h3>{teacher?'Create a batch':'Join your class'}</h3><input placeholder={teacher?'Batch name':'Teacher’s batch code'} value={title} onChange={e=>T(e.target.value)}/>
 <button className="blue" disabled={!title.trim()} onClick={async()=>{if(teacher)await load({title});else await api('join',{code:title.trim().toUpperCase()});T('');home(location.search.includes('test=')?'Tests':'Batches')}}>{teacher?'Create batch':'Join batch'}</button></article>
 {(teacher?groups:db.groups).map(g=><article key={g.code}><h3>{g.title}</h3>{teacher&&<><p>Join code　<b>{g.code}</b></p><small>{g.members.length} students</small>{g.members.map(m=><header key={m.id}>{m.name}<button onClick={()=>{if(confirm('Remove this member from the batch?'))load({remove:m.id})}}>Remove</button></header>)}</>}</article>)}
 {db.canBrand&&<article><h3>Institute branding</h3><input maxLength={40} value={label} onChange={e=>L(e.target.value)}/><small>Logo · PNG, JPEG or WebP under 85 KB</small><input type="file" accept="image/png,image/webp,image/jpeg" onChange={e=>{const f=e.target.files[0];if(!f)return;if(f.size>85000)return alert('Choose a smaller logo.');let r=new FileReader();r.onload=()=>B(r.result);r.readAsDataURL(f)}}/>{image&&<button onClick={()=>B('')}>Remove logo</button>} <button className="blue" onClick={async()=>{await api('brand',{title:label,image});home(location.search.includes('test=')?'Tests':'Batches')}}>Save branding</button></article>}</>
}
function Monitor({tests}){
 const choices=tests.filter(t=>t.live>0),[id,set]=state(choices[0]?.id),[people,D]=state([]),[last,L]=state(0)
 const test=choices.find(t=>t.id===id)
 effect(()=>{if(!id)return;let stop=false;D([]);async function refresh(){if(document.hidden)return;const x=await api('monitor',{id});if(!stop){D(x.people);L(Date.now())}}refresh();let timer=setInterval(refresh,12000);return()=>{stop=true;clearInterval(timer)}},[id])
 return <><h1>Live monitor</h1>{test?<><select value={id} onChange={e=>set(e.target.value)}>{choices.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select>
 <p>Refreshes every 12 seconds · {last?new Date(last).toLocaleTimeString():'Connecting'} · {people.length} attempts</p>
 <p>Visibility changes can happen for many reasons. Review the activity with the student before drawing conclusions.</p>
 {people.map((r,i)=><article key={i}><header><b>{r.name}</b><span className="badge">{r.score!=null?'Submitted · '+r.score+' marks':r.end===0?'Submitted · Pending':r.end<=last?'Time ended':last-r.last<35000?'Active':'No recent signal'}</span></header>
 <div className="meter"><div style={{width:100*r.answered/test.n+'%'}}/></div><p>{r.answered} / {test.n} answered · {r.flags} marked · {r.score==null?duration(Math.max(0,(r.end-last)/1000))+' left':'Finished'}</p>
 {!!r.events.length&&<details><summary>Activity log ({r.events.length})</summary>{r.events.map((e,j)=><p key={j}>{stamp(e.time)} · {e.event==='hidden'?'Tab hidden':'Left fullscreen'}</p>)}</details>}</article>)}
 {!people.length&&<article>Waiting for the first attempt.</article>}</>:<article>Publish a test to monitor attempts.</article>}</>
}
function Drill({questions,exit}){
 const [i,I]=state(0),[values,A]=state({}),[done,D]=state(false)
 const q=questions[i],correct=(q,j)=>!!values[j]&&(q.pyq?pyqScore(q,values[j])===4:q.num?+values[j]===+q.key:values[j]===q.key)
 return <article className="questionCard"><header><b>Revision · {i+1} / {questions.length}</b><button onClick={exit}>Exit</button></header><p>{q.subject} · {scheme(q)}</p>
 <QuestionBody key={i} q={q} idx={i} qs={questions} val={values[i]||''} review={done} update={({v})=>A({...values,[i]:v})}/>
 {done&&<><h3>{questions.filter(correct).length} of {questions.length} fully correct</h3><b>{correct(q,i)?'Correct':'Review'} · Answer {q.key}</b><p>{q.solution}</p><Worked key={q.workedId} q={q}/></>}
 <div className="row"><button disabled={!i} onClick={()=>I(i-1)}>Previous</button><button disabled={i===questions.length-1} onClick={()=>I(i+1)}>Next</button>{!done&&<button className="blue" onClick={()=>{D(true);I(0)}}>Check revision</button>}</div></article>
}
function Study({db}){
 const [tests,set]=state(null),[pick,F]=state(''),[topic,T]=state(''),[drill,D]=state(null),[showFixed,S]=state(false)
 effect(()=>{api('study').then(r=>set(r.tests))},[])
 if(!tests)return <article>Loading your notebook…</article>
 if(!tests.length)return <article><h2>Mistake notebook</h2>Your missed questions appear here once your teacher releases solutions.</article>
 if(drill)return <Drill questions={drill} exit={()=>D(null)}/>
 const test=tests.find(t=>t.id===pick)||tests[0],questions=test.questions
 const label=q=>q.subject+(q.chapter?' · '+q.chapter:'')
 const all=tests.flatMap(t=>t.questions.map(q=>({...q,title:t.title})))
 const topics=[...new Set(all.map(label))].map(name=>{const list=all.filter(q=>label(q)===name);return {name,rate:Math.round(100*list.filter(q=>q.earned===q.max).length/list.length),n:list.length}}).sort((a,b)=>a.rate-b.rate)
 const missed=all.filter(q=>q.earned<q.max&&(!topic||label(q)===topic)&&(showFixed||!q.note?.fixed))
 async function note(q,patch){
 const obj={...q.note,...patch};await api('note',{id:q.k,...obj});set(old=>old.map(t=>({...t,questions:t.questions.map(x=>x.k===q.k?{...x,note:obj}:x)})))
 }
 const lost=questions.reduce((s,q)=>s+Math.max(0,-q.earned),0)
 return <div className="study"><header><h1>My progress</h1><button onClick={()=>window.print()}>Print / Save PDF</button></header>
 <article className="trend"><h3>Score trend</h3><small>First attempts · oldest to newest · select a bar for details</small><div>{[...tests].reverse().map((t,i)=><button key={t.id} title={t.title} onClick={()=>F(t.id)} aria-pressed={test.id===t.id}><b>{Math.round(100*t.score/t.max)}%</b><span style={{height:Math.max(4,100*t.score/t.max)}}/>{i+1}</button>)}</div></article>
 <article className="paperReport"><h2>{test.title}</h2><p>{db.name} · {db.brand?.title||'JEE Arena'}</p><div className="summary">{[['Marks',test.score+' / '+test.max],['Penalty',lost],['Without wrong attempts',test.score+lost],['Time on wrong answers',duration(questions.filter(q=>q.earned<0||q.earned===0&&q.mine.v).reduce((s,q)=>s+(q.mine.seconds||0),0))]].map(([l,v])=><div key={l}>{l}<b>{v}</b></div>)}</div>
 {Object.entries(test.breakdown).map(([s,b])=><header key={s}><b>{s}</b>{b.score} / {b.max} · Class percentile {b.percentile}</header>)}
 <h3>Question analysis</h3><small>Time estimates count time with the test tab visible. A dash means no recorded time.</small>
 <div className="qtable"><b>Question</b><b>Marks</b><b>Time</b><b>Class correct</b>{questions.map(q=><div key={q.k}><span>{q.i+1} · {q.subject}</span><span>{q.earned} / {q.max}</span><span>{duration(q.mine.seconds)}</span><span>{q.rate}%</span></div>)}</div></article>
 <article><h2>Chapter heatmap</h2><p>Fully correct across released papers · select a topic to filter mistakes.</p>
 {topics[0].rate<100&&<p>Start with <b>{topics[0].name}</b>. Redo the missed questions below.</p>}
 <div className="row"><button onClick={()=>T('')}>All</button>{topics.map(x=><button key={x.name} className={x.rate<50?'weak':x.rate<80?'mid':'strong'} aria-pressed={topic===x.name} onClick={()=>T(x.name)}>{x.name} · {x.rate}% ({x.n})</button>)}</div></article>
 <header><h2>Mistake notebook · {missed.length}</h2><button onClick={()=>S(!showFixed)}>{showFixed?'Hide resolved':'Include resolved'}</button><button className="blue" disabled={!missed.length} onClick={()=>{D(missed.slice().sort((a,b)=>b.rate-a.rate).slice(0,10));scrollTo(0,0)}}>Practise up to 10</button></header>
 {missed.map(q=><article key={q.k}><b>{q.title} · Q{q.i+1}</b><p>{label(q)} · Your response {q.mine.v||'skipped'} · {duration(q.mine.seconds)}</p><p>{q.text}</p>{pic(q)}
 <details><summary>Answer & explanation</summary>{opts.map((o,i)=>!q.num&&<p key={o}>{o} {optionView(q,i)}</p>)}<b>Answer {q.key}</b><p>{q.solution}</p><Worked key={q.workedId} q={q}/></details><div className="row"><select aria-label="Mistake reason" value={q.note?.reason||''} onChange={e=>note(q,{reason:e.target.value})}><option value="">Classify mistake</option>{['Concept','Calculation','Careless error','Time pressure'].map(x=><option key={x}>{x}</option>)}</select><button onClick={()=>note(q,{fixed:!q.note?.fixed})}>{q.note?.fixed?'Reopen':'Mark resolved'}</button></div></article>)}</div>
}
function Duel({tests,mine}){
 const choices=tests.filter(t=>t.live===3&&mine.some(r=>r.pid===t.id&&r.score!=null))
 const [id,P]=state(choices[0]?.id),[code,C]=state(''),[room,R]=state(null),[idx,I]=state(0),[now,N]=state(Date.now()),[answers,A]=state({}),seq=useRef(0)
 async function send(args,initial=false){
 const ticket=++seq.current
 const x=await api('duel',args)
 if(seq.current!==ticket)return
 if(initial){A(x.mine?.a||{});I(0);sessionStorage.setItem('room',x.code);C(x.code)}
 R(x)
 }
 effect(()=>{C(sessionStorage.getItem('room')||'')},[])
 effect(()=>{if(!room||room.over)return
 const poll=setInterval(()=>{if(!document.hidden)send({code:room.code})},5000)
 const timer=setInterval(()=>N(Date.now()),1000)
 return()=>{clearInterval(poll);clearInterval(timer)}
 },[room?.code,room?.over])
 if(!room)return <><h1>Battle mode</h1><article><h2>Challenge a friend</h2><p>Up to 10 questions · 15 minutes · unranked. Choose a released paper you both completed. The timer starts when your friend joins.</p><div className="row"><select value={id||''} onChange={e=>P(e.target.value)}>{choices.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select><button className="blue" disabled={!id} onClick={()=>send({id},true)}>Create private room</button></div>{!id&&<p>No eligible papers yet.</p>}</article><article><h3>Join or resume</h3><input value={code} onChange={e=>C(e.target.value.toUpperCase().trim())} placeholder="Room code"/><button disabled={!code} onClick={()=>send({code,join:true},true)}>Enter room</button></article></>
 const leave=<button onClick={()=>{seq.current++;R(null)}}>Leave room</button>
 if(!room.questions)return <article><h2>Room · {room.code}</h2><p>{room.title} · Share the code privately. Waiting for your friend…</p>{leave}</article>
 const {questions:qs,deadline,over,scores,mine:me}=room,q=qs[idx],totals=scores?.map(xs=>xs.reduce((a,b)=>a+b,0))
 return <article className="questionCard"><header><b>{room.title} · {room.code}</b>{leave}</header>
 {over?<><h2>{totals[0]===totals[1]?'Draw':totals[0]>totals[1]?'You won':'Your friend won'} · {totals.join(' – ')}</h2>{qs.map((q,i)=><p key={i}>Q{i+1} · You {scores[0][i]} · Friend {scores[1][i]} · Answer {q.key}</p>)}</>:<><h2>{new Date(Math.max(0,deadline-now)).toISOString().slice(14,19)} left</h2><p>You {Object.values(answers).filter(x=>x.v).length} / {qs.length} · Friend {room.opponent} / {qs.length}</p>
 {me.done?<p>Submitted. Waiting for the other player or the timer.</p>:<><p>Q{idx+1} · {scheme(q)}</p><QuestionBody key={idx} {...{q,qs,idx}} val={answers[idx]?.v||''} review={false} update={x=>{const a={...answers,[idx]:x};A(a);send({code:room.code,a})}}/>
 <div className="row"><button disabled={!idx} onClick={()=>I(idx-1)}>Previous</button><button disabled={idx===qs.length-1} onClick={()=>I(idx+1)}>Next</button><button className="blue" onClick={()=>{if(confirm('Finish your battle?'))send({code:room.code,a:answers,finish:true})}}>Finish</button></div></>}</>}</article>
}
function suggestTopic(text=''){
 const rules=[['Electrostatics',/electric (field|potential)|coulomb|capacitor/i],['Current electricity',/resistivity|ammeter|kirchhoff|wheatstone/i],['Gravitation',/escape velocity|gravitational|satellite/i],['Optics',/focal length|refractive index|prism/i],['Oscillations',/harmonic motion|pendulum/i],['Thermodynamics',/entropy|enthalpy|adiabatic|isothermal/i],['Electrochemistry',/nernst|electrolysis|electrode potential/i],['Ionic equilibrium',/buffer solution|solubility product|pH of/i],['Chemical bonding',/hybridi[sz]ation|bond order|dipole moment/i],['Probability',/probability|random variable/i],['Matrices',/matrix|determinant/i],['Conic sections',/ellipse|parabola|hyperbola/i],['Calculus',/differentia|integral|derivative/i],['Vectors',/scalar product|vector product/i]]
 return rules.find(r=>r[1].test(text))?.[0]||''
}
function prepareRun(r){
 if(r.score!==null||!r.data.shuffle&&!r.data.mix)return
 let seed=r.seed||1
 function shuffle(list){for(let i=list.length-1;i>0;i--){seed=(Math.imul(1664525,seed)+1013904223)>>>0;let j=seed%(i+1);[list[i],list[j]]=[list[j],list[i]]}return list}
 let source=r.data.qs.map((q,i)=>({...q,original:i}))
 if(r.data.shuffle)source=subjects.flatMap(s=>shuffle(source.filter(q=>q.subject===s))).concat(source.filter(q=>!subjects.includes(q.subject)))
 const mapped={}
 source.forEach((q,i)=>{
 const response=r.answers[q.original]
 if(response)mapped[i]={...response}
 if(r.data.mix&&!q.num&&!q.img&&q.options?.length===4&&!/\b(above|below|both|neither|all of|option [a-d])\b/i.test(q.options.join(' '))){
 q.order=shuffle([0,1,2,3]);q.options=q.order.map(j=>q.options[j])
 if(response?.v)mapped[i].v=opts.filter((o,j)=>response.v.includes(opts[q.order[j]])).join('')
 }
 })
 r.data.qs=source;r.answers=mapped
}
function canonical(qs,a){
 const out={}
 qs.forEach((q,i)=>{if(a[i]){const x={...a[i]};if(q.order&&x.v)x.v=[...x.v].map(o=>opts[q.order[opts.indexOf(o)]]).sort().join('');out[q.original??i]=x}})
 return out
}

async function account(op,params={}){
 const result=await fetch('/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,...params})})
 const body=await result.json()
 if(!result.ok)throw Error(body.error||'Please try again.')
 return body
}
const classroomURL=code=>'https://jee-arena-students.arunava3022.workers.dev/?student=1&class='+encodeURIComponent(code)
function ClassroomSettings({db,onSave}){
 const [pass,setPass]=state(''),[error,err]=state(''),[busy,wait]=state(false),[copied,copy]=state(false)
 const current=db.ownClass
 const link=useRef(null)
 async function submit(e){
  e.preventDefault()
  if(current&&!confirm('Changing the student password locks all current student sessions, including active tests. Continue?'))return
  wait(true);err('')
  try{const saved=await api('setClassPassword',{password:pass});setPass('');onSave(saved);err('Student password saved. Share it separately from the link.')}
  catch(e){err(e.message)}finally{wait(false)}
 }
 return <article className="classBox"><h2><LockKeyhole size={19}/> Student access</h2>
 <p>{current?'Students can join with this classroom link or code and your student password.':'Set a student password before publishing. It protects all your tests, including direct links.'} Keep your teacher password to yourself.</p>
 {current&&<><div className="classLine"><label>Classroom code <b>{current.code}</b></label><button onClick={async()=>{try{await navigator.clipboard.writeText(classroomURL(current.code));copy(true)}catch{link.current.select()}}}>{copied?'Link copied':'Copy classroom link'}</button></div>
 <input ref={link} readOnly aria-label="Classroom link" value={classroomURL(current.code)} onFocus={e=>e.target.select()}/></>}
 <form className="classLine" onSubmit={submit}>
 <input aria-label="Student password" type="password" autoComplete="new-password" required minLength={8} maxLength={64} placeholder={current?'New student password':'Student password · 8+ characters'} value={pass} onChange={e=>setPass(e.target.value)}/>
 <button disabled={busy} className="blue">{busy?'Saving…':current?'Change password':'Set student password'}</button></form>
 {error&&<p role="status">{error}</p>}</article>
}
function StudentAccount({name}){
 const [mode,setMode]=state(''),[error,show]=state(''),[busy,wait]=state(false)
 const guest=/^Student [A-F0-9]{8}$/.test(name)
 async function send(op,fields={}){
  if(busy)return
  wait(true);show('')
  try{
   const response=await fetch('/student-account',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,...fields}),signal:AbortSignal.timeout(20000)})
   if(!response.ok)throw Error('Connection failed. Reload and try again.')
   const answer=await response.json()
   if(answer.error)throw Error(answer.error)
   location.reload()
  }catch(e){show(e.message);wait(false)}
 }
 return <div className="row"><small>{name}</small>
 {guest?<><button onClick={()=>setMode('create')}>Create student ID</button><button onClick={()=>setMode('login')}>Sign in</button></>:<button disabled={busy} onClick={()=>send('logout')}>Sign out</button>}
 {!mode&&error&&<span role="alert">{error}</span>}
 {mode&&<div className="veil"><article role="dialog" aria-modal="true"><form onSubmit={e=>{e.preventDefault();send(mode,Object.fromEntries(new FormData(e.currentTarget)))}}>
 <h2>{mode==='create'?'Create student ID':'Student sign in'}</h2>
 <p>{mode==='create'?'Keep this guest’s tests and results in your account.':'Signing in replaces this guest session. Register first to keep guest results.'} One device can be signed in at a time.</p>
 <label>Username<input name="username" autoComplete="username" required pattern="[A-Za-z0-9_]{3,30}" placeholder="3–30 letters, digits or underscores"/></label>
 <label>Password<input name="password" type="password" required minLength={8} maxLength={64} autoComplete={mode==='create'?'new-password':'current-password'} placeholder="At least 8 characters"/></label>
 {error&&<p role="alert">{error}</p>}
 <button disabled={busy} className="blue">{busy?'Please wait…':mode==='create'?'Create account':'Sign in'}</button>
 <button disabled={busy} type="button" onClick={()=>{show('');setMode('')}}>Cancel</button>
 </form></article></div>}</div>
}
function ClassGate({gate}){
 const [pass,setPass]=state(''),[error,err]=state(''),[busy,wait]=state(false)
 async function submit(e){
  e.preventDefault();wait(true);err('')
  try{await api('unlockClass',{classCode:gate.code,password:pass});location.reload()}
  catch(e){err(e.message);wait(false)}
 }
 return <main className="arenaEntry"><div className="teacherGate">
 <a href="/" className="arenaWord"><img src="/favicon.svg" width="40" height="40" alt=""/>JEE Arena</a>
 <form onSubmit={submit}><span><LockKeyhole size={17}/> STUDENT ACCESS</span>
 {gate.unavailable?<><h1>Test unavailable</h1><p>Ask the teacher to check the link and set a classroom password.</p></>:<>
 <h1>{gate.label||'Join classroom'}</h1><p>Enter the student password your teacher gave you. Access lasts up to 8 hours on this browser.</p>
 <label>Student password<input type="password" autoComplete="off" required value={pass} onChange={e=>setPass(e.target.value)}/></label>
 {error&&<p role="alert">{error}</p>}<button className="blue" disabled={busy}>{busy?'Checking…':'Enter classroom'}</button></>}
 </form><a href="/">← Back to JEE Arena</a></div></main>
}
function JoinedClasses({db}){
 const code=new URLSearchParams(location.search).get('class')
 return db.classes?.filter(c=>!code||c.code===code).map(c=><article className="classBox classLine" key={c.code}>
 <a href={classroomURL(c.code)}><strong>{c.label}</strong> · {c.code}</a>
 <button onClick={async()=>{await api('leaveClass',{classCode:c.code});location.assign('/?student=1')}}>Leave classroom</button>
 </article>)
}

function JoinTest(){
 const [code,setCode]=state(''),[error,setError]=state(''),[busy,setBusy]=state(false)
 async function submit(event){
  event.preventDefault();setBusy(true);setError('')
  try{
   const short=code.replace(/[ -]/g,'').toUpperCase()
   if(/^[A-F0-9]{10}$/.test(short)){location.assign('/?student=1&class='+short);return}
   const res=await fetch('/api',{method:'POST',headers:{'content-type':'application/json','x-arena-mode':'student'},body:JSON.stringify({op:'resolveTest',code})})
   const data=await res.json()
   if(!data.id)throw Error(data.error||'Refresh the page and try again.')
   location.assign('/?test='+encodeURIComponent(data.id))
  }catch(e){setError(e.message);setBusy(false)}
 }
 return <form className="joinPaper" onSubmit={submit}>
 <label htmlFor="join-paper">Classroom or test code</label>
 <input id="join-paper" placeholder="10 or 12 characters" autoComplete="off" maxLength={16} value={code} onChange={e=>{setCode(e.target.value.toUpperCase());setError('')}}/>
 <button className="blue" disabled={busy||!code.trim()}>{busy?'Checking…':'Join'} <ArrowRight size={17}/></button>
 {error&&<small role="alert">{error}</small>}</form>
}
function TeacherEntry({enter}){
 const [mode,change]=state('check'),[busy,setBusy]=state(false),[error,err]=state(''),[existing,setExisting]=state('')
 effect(()=>{let active=true;account('status').then(x=>{
  if(!active)return
  if(x.transfer){setExisting(x.name);change('transfer')}
  else if(x.legacy||x.name)enter()
  else change('login')
 }).catch(()=>{if(active)change('login')});return()=>{active=false}},[])
 async function submit(e){
  e.preventDefault();if(busy)return
  const fields=Object.fromEntries(new FormData(e.currentTarget))
  setBusy(true);err('')
  try{await account(mode,fields);enter()}catch(e){err(e.message)}finally{setBusy(false)}
 }
 function switchTo(next){change(next);err('')}
 const login=mode==='login'
 return <main className="arenaEntry"><div className="teacherGate">
 <a className="arenaWord" href="/"><img src="/favicon.svg" width="40" height="40" alt=""/>JEE Arena</a>
 <form key={mode} onSubmit={submit}>
 <span><LockKeyhole size={16}/> PRIVATE TEACHER WORKSPACE</span>
 <h1>{mode==='check'?'Opening…':login?'Teacher sign in':mode==='create'?'Create a workspace':'Choose your login'}</h1>
 {mode!=='check'&&<>
 {mode==='transfer'&&<><p>Keep {existing||'your existing workspace'} and all your results. Once you switch, your old key stops working.</p>
 {!existing&&<label>Old workspace key<input required type="password" name="key" autoComplete="off"/></label>}</>}
 {mode==='create'&&<label>Workspace name (optional)<input name="name" maxLength={48} placeholder="e.g. Physics · Class XII"/></label>}
 <label>Username<input required name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} minLength={3} maxLength={30} placeholder={login?'Your username':'3–30 letters, numbers or underscores'}/></label>
 <label>Teacher password<input required name="password" type="password" autoComplete={login?'current-password':'new-password'} minLength={8} placeholder={login?'Your password':'At least 8 characters'}/></label>
 {!login&&<p>Save your login privately. You’ll set a separate password for students inside your workspace.</p>}
 {error&&<p role="alert">{error}</p>}
 <button className="blue" disabled={busy}>{busy?'Please wait…':login?'Sign in':mode==='create'?'Create workspace':'Save login and open workspace'}</button>
 <button type="button" disabled={busy} onClick={()=>switchTo(login?'create':'login')}>{login?'Create a new workspace':'Back to sign in'}</button>
 {login&&<button type="button" disabled={busy} onClick={()=>switchTo('transfer')}>Switch an existing workspace to password login</button>}
 </>}
 </form><a href="/">← Back to JEE Arena</a></div></main>
}
function ShareTest({test,close}){
 const [copied,C]=state(false),field=useRef(null)
 const code=test.id.replaceAll('-','').slice(0,12).toUpperCase()
 const url='https://jee-arena-students.arunava3022.workers.dev/?test='+encodeURIComponent(test.id)
 async function copy(){try{await navigator.clipboard.writeText(url);C(true)}catch{field.current.select();C(null)}}
 return <div className="veil"><article role="dialog" aria-modal="true" aria-label="Share test"><header><i><CheckCircle2/></i><button onClick={close}>Close</button></header><h2>{test.title}</h2><b>{test.opens>Date.now()?'Scheduled for '+stamp(test.opens):'Student link'}</b>
 <p>Share your student password separately. The link and test code do not include it. {test.batch?'Only members of the assigned batch can start.':test.listed?'This paper appears in Tests for your classroom.':'Students need this link or test code.'}</p>
 <div className="paperInvite"><label>Test code<input aria-label="Test code" readOnly value={code} onFocus={e=>e.target.select()}/></label><button onClick={async e=>{const btn=e.currentTarget;try{await navigator.clipboard.writeText(code);btn.textContent='Copied'}catch{btn.parentElement.querySelector('input').select()}}}>Copy code</button></div>
 <input ref={field} aria-label="Student test link" readOnly value={url} onFocus={e=>e.target.select()}/>
 <div className="row"><button className="blue" onClick={copy}><Copy/>{copied?'Copied':copied===null?'Select and copy manually':'Copy student link'}</button><a target="_blank" rel="noopener noreferrer" href={url}>Preview student portal</a></div>
 <p>Answers stay locked until you release solutions.</p></article></div>
}
function WorkspacePicker(){
 return <main className="arenaEntry">
 <div className="entryWrap">
 <div className="arenaWord"><img src="/favicon.svg" width="40" height="40" alt=""/>JEE Arena</div>
 <div className="introOrbit" aria-hidden="true"><svg viewBox="0 0 360 240" fill="none">{[0,55,110].map(x=><ellipse key={x} cx="180" cy="120" rx="147" ry="48" stroke="currentColor" transform={'rotate('+x+' 180 120)'}/>)}<circle cx="180" cy="120" r="12" fill="#c5ff8d"/><circle cx="33" cy="120" r="5" fill="#68e8e1"/><circle cx="265" cy="66" r="6" fill="#a59eff"/></svg></div>
 <h1>Choose your workspace</h1>
 <p>JEE Main &amp; Advanced practice</p>
 <JoinTest/>
 <div className="entryCards">
 <a href="/?student=1"><div><i><GraduationCap/></i><span>Practice</span></div>
 <h2>Student</h2><p>Take timed tests, review your scores and practise missed questions.</p><strong>Enter student workspace <ArrowRight/></strong></a>
 <a href="/?teacher=1"><div><i><ClipboardList/></i><span><LockKeyhole/> Private papers</span></div>
 <h2>Teacher</h2><p>Import PDFs or build a test. Create a private workspace or sign in with your username and password.</p><strong>Enter teacher workspace <ArrowRight/></strong></a>
 </div></div></main>
}
export default function App(){
 const [entry,setEntry]=state(null)
 effect(()=>{
 const query=new URLSearchParams(location.search)
 setEntry(query.has('test')||query.has('student')?'workspace':query.has('teacher')?'teacher':'picker')
 },[])
 if(!entry)return <main aria-busy="true">Opening JEE Arena…</main>
 if(entry==='teacher')return <TeacherEntry enter={()=>setEntry('workspace')}/>
 return entry==='picker'?<WorkspacePicker/>:<Workspace/>
}
function Workspace(){

 const [menu,setMenu]=state(false)
 const [sharing,share]=state(null),[opening,setOpening]=state(false)
 async function lock(){
 if(db?.sharedPortal){await account('logout');teacherSession='';location.replace('/');return}
 try{await api('lock')}finally{teacherSession='';location.replace('/')}
 }

 const [dark,theme]=state(false),[collapsed,collapse]=state(false),[warning,warn]=state(''),[blocked,block]=state(false)
 const ticket=useRef(''),activeIndex=useRef(0),dirty=useRef(false)
 effect(()=>{ticket.current=crypto.randomUUID();try{theme(localStorage.getItem('arenaDark')==='1')}catch{}},[])
 effect(()=>{document.documentElement.classList.toggle('dark',dark)},[dark])
 const themeButton=<button title="Switch colour theme" aria-label="Switch colour theme" onClick={()=>{try{localStorage.setItem('arenaDark',dark?'0':'1')}catch{}theme(!dark)}}>{dark?<Sun/>:<Moon/>}</button>

 const [pdfOpen,openPDF]=state(false),[picking,pick]=state(false)
 const [focus,setFocus]=state('')
 const [search,Search]=state(''),[statusFilter,Filter]=state('all'),[pending,Pending]=state(null)
 const liveAnswers=useRef({})
 const [filter,setFilter]=state('All'),[submitting,setSubmitting]=state(false),latest=useRef(null),saving=useRef(false)
 const [db,D]=state(null),[view,V]=state('Overview'),[p,P]=state(null),[q,Q]=state(null),[idx,I]=state(0),[student,S]=state(false),[run,R]=state(null),[ans,A]=state({}),[now,N]=state(Date.now()),[msg,M]=state(''),[busy,B]=state(false)
 effect(()=>{setMenu(false);window.scrollTo(0,0)},[opening,p?.id,view])
 effect(()=>{if(pdfOpen)document.querySelector('.pdfUI')?.scrollIntoView({block:'start'})},[pdfOpen])
 const id=p?.id,qs=p?.qs||[],current=qs[idx],teacher=db?.admin&&!student
 const [resumable,showResumable]=state(new Set())
 effect(()=>{
  if(!teacher||p)return
  let mounted=true
  savedImports().then(ids=>{if(mounted)showResumable(ids)}).catch(()=>{})
  return ()=>{mounted=false}
 },[teacher,p?.id,view])
 // Refresh visible test cards without resetting search, an editor or a running test.
 effect(()=>{
 if(!db||teacher||run||p||!['Overview','Tests','Results'].includes(view))return
 let stopped=false,loading=false
 async function refresh(){
 if(document.hidden||loading)return
 loading=true
 try{const version=navigation.current,next=await api('list',{background:true});if(!stopped&&version===navigation.current)D(next)}
 catch{/* Keep the current list during a temporary connection failure. */}
 finally{loading=false}
 }
 const poll=setInterval(refresh,30000)
 const boundary=Math.min(...db.list.flatMap(t=>[t.opens,t.closes]).filter(ms=>ms>Date.now()))
 const wake=Number.isFinite(boundary)?setTimeout(()=>N(Date.now()),Math.min(2147483647,Math.max(0,boundary-Date.now()+50))):null
 document.addEventListener('visibilitychange',refresh)
 return()=>{stopped=true;clearInterval(poll);clearTimeout(wake);document.removeEventListener('visibilitychange',refresh)}
 },[db,teacher,run,p,view,now])
 activeIndex.current=idx
 effect(()=>{
 if(!run||run.score!==null||blocked)return
 let stopped=false
 function pulse(event){
 if(run.practiceId||Date.now()>=run.end)return
 api('pulse',{id,token:ticket.current,index:activeIndex.current,event}).catch(e=>{if(!stopped&&e.message.includes('taken over'))block(true)})
 }
 function record(){
 if(!dirty.current||Date.now()>=run.end)return
 dirty.current=false;latest.current={id,a:canonical(qs,liveAnswers.current),token:ticket.current,practiceId:run.practiceId};persist()
 }
 function visibility(){if(document.hidden){record();pulse('hidden');warn('Your timer kept running while this tab was hidden.');setTimeout(()=>warn(''),7000)}}
 function fullscreen(){if(!document.fullscreenElement)pulse('fullscreen exit')}
 const clock=setInterval(()=>{if(document.hidden||Date.now()>=run.end)return
 const i=activeIndex.current,old=liveAnswers.current[i]||{}
 liveAnswers.current={...liveAnswers.current,[i]:{...old,seen:true,seconds:(old.seconds||0)+1}};dirty.current=true
 },1000)
 const beat=setInterval(()=>{if(!document.hidden){record();pulse()}},15000)
 document.addEventListener('visibilitychange',visibility);document.addEventListener('fullscreenchange',fullscreen)
 return()=>{stopped=true;clearInterval(clock);clearInterval(beat);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('fullscreenchange',fullscreen)}
 },[run,blocked])
 const savedDraft=useRef(null),trail=useRef([]),origin=useRef(null),navigation=useRef(0)
 function snapshot(){return {view,search,statusFilter,scroll:window.scrollY}}
 async function home(v='Overview',restore=null){
 const serial=++navigation.current
 setMenu(false)
 if(db)M('Loading…')
 let data
 try{data=await api('list')}catch(e){if(serial===navigation.current)M(e.message);return}
 if(serial===navigation.current)M('')
 if(serial!==navigation.current)return
 if(restore){
  if(!restore.editor)trail.current.pop()
 }
 else if(v!==view)trail.current=[...trail.current.slice(-39),p&&!run&&origin.current?origin.current:snapshot()]
 setMenu(false);openPDF(false);pick(false);share(null);Search(restore?.search||'');Filter(restore?.statusFilter||'all');Pending(null);D(data);P(null);R(null);Q(null);V(v)
 if(restore)requestAnimationFrame(()=>requestAnimationFrame(()=>{if(serial===navigation.current)window.scrollTo(0,restore.scroll)}))
 }
 function navigateTo(destination){
 if(busy)return
 if(pdfOpen&&!confirm('Leave the PDF importer? Use Back to editor first to save your latest changes.'))return
 if((q||p&&!p.live&&savedDraft.current!==p)&&!confirm('Leave without saving your changes?'))return
 return home(destination)
 }
 function back(){
 if(picking)return pick(false)
 if(q){if(confirm('Discard unsaved changes to this question?'))Q(null);return}
 if(p&&!p.live&&savedDraft.current!==p&&!confirm('Leave without saving your draft changes?'))return
 if(p&&origin.current)return home(origin.current.view,{...origin.current,editor:true})
 const prev=trail.current.at(-1)
 return home(prev?.view||(target?'Tests':'Overview'),prev)
 }
 effect(()=>{const reset=e=>{if(e.persisted)location.reload()};window.addEventListener('pageshow',reset);return()=>window.removeEventListener('pageshow',reset)},[])
 effect(()=>{window.onunhandledrejection=e=>{B(false);alert(e.reason.message)};home().then(()=>{let t=new URLSearchParams(location.search).get('test');if(t||new URLSearchParams(location.search).has('class')){S(true);V('Tests')}else if(new URLSearchParams(location.search).has('student')&&new URLSearchParams(location.search).has('pyq'))V('PYQ Arena')}).catch(e=>M(e.message))},[])
 effect(()=>{if(!run||run.score!==null||blocked)return;let t=setInterval(()=>{N(Date.now());if(Date.now()>=run.end){clearInterval(t);start(id,'submit')}},1000);return()=>clearInterval(t)},[run,blocked])
 function notice(s){M(s);setTimeout(()=>M(''),3000)}
 async function upload(f){if(!f)return;if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>4400000)return alert('Choose a PNG, JPG or WebP under 4.4 MB.');B(true);let {key}=await api('upload',{image:await new Promise((res,reject)=>{let reader=new FileReader();reader.onerror=reader.onabort=()=>reject(Error('Could not read this image. Select it again.'));reader.onload=()=>res(reader.result);reader.readAsDataURL(f)})});Q(old=>old?{...old,img:key}:null);B(false)}
 async function save(x){B(true);try{const result=await api('save',{id:x.id,p:x})
 const imported=new Map((result.imported||[]).map(item=>[item.pyq,item]))
 savedDraft.current={...x,qs:x.qs.map(item=>imported.get(item.pyq)||item)};P(savedDraft.current);notice('Saved')}finally{B(false)}}
 function create(demo=false,add=false,pdf=false){openPaper({fresh:true,add,pdf,listed:!demo,title:demo?'JEE Main • Starter test':'Untitled test',min:demo?20:180,live:false,qs:demo?sample:[]})}
 async function openPaper(gate){
 if(opening)return
 origin.current=snapshot();navigation.current++;setOpening(true)
 try{
 const result=await api(gate.fresh?'newPaper':gate.setup?'setup':'openPaper',{id:gate.id})
 teacherSession=result.accessToken
 const pid=result.id
 if(gate.fresh){
 openPDF(false);Pending(null);share(null);Search('');Filter('all')
 const {fresh,add,pdf,...draft}=gate
 await save({...draft,id:pid})
 D(await api('list'));Q(add?blank:null);openPDF(!!pdf);V('Tests')
 }else{
 if(gate.live<0&&!gate.purge)await change(gate,'restore')
 else{
 await home(gate.live<0?'Trash':view)
 if(gate.purge)Pending(gate)
 if(gate.live>=0){const edit=await api('edit',{id:pid});savedDraft.current=edit;P(edit);openPDF(!!gate.resume&&!edit.live)}
 }
 }
 }catch(e){notice(e.message||'Unable to open paper. Please try again.')}
 finally{setOpening(false)}
 }
 async function closePaper(){await api('lock');teacherSession='';await home('Tests')}

 function scrollPaper(){document.getElementById('paperStart')?.scrollIntoView({block:'start'})}
 async function start(id,op='start',practiceId,takeover=false){
 const submit=op==='submit'
 if(submit)setSubmitting(true)
 try{
 const r=await api(op,{id,token:ticket.current,takeover,practiceId:submit?run?.practiceId:practiceId,...(submit?{a:canonical(qs,liveAnswers.current)}:{})})
 if(r.occupied){if(confirm('This attempt is active in another tab. Transfer it here and stop saves there?'))return start(id,op,practiceId,true);return}
 dirty.current=false;block(false);warn('');collapse(false);latest.current=null;setFocus(id)
 if(r.pending){await home('Results');notice('Submitted · Result pending');return}
 if(r.locked){setFocus(id);await home('Results');notice('Score '+r.score+' / '+r.total+' · Solutions locked');return}
 prepareRun(r);liveAnswers.current=r.answers;P(r.data);A(r.answers);R(r);N(Date.now());I(0);M('');setFilter('All');window.scrollTo(0,0)
 }finally{setSubmitting(false)}
 }
 async function persist(){
 if(saving.current)return
 saving.current=true
 try{
 while(latest.current){
 const snapshot=latest.current
 try{await api('saveAnswers',snapshot)}
 catch{if(latest.current===snapshot){M('Save failed');break}continue}
 if(latest.current===snapshot){latest.current=null;M('Saved')}
 }
 }finally{saving.current=false}
 }
 function update(changes,i=idx){
 if(submitting||Date.now()>=run.end)return
 const ans=liveAnswers.current;const a={...ans,[idx]:{...ans[idx],seen:true,...changes},...(i!==idx?{[i]:{...ans[i],seen:true}}:{})}
 liveAnswers.current=a;A(a);I(i);M('Saving…');dirty.current=false;latest.current={id,a:canonical(qs,a),token:ticket.current,practiceId:run.practiceId};persist()
 }
 if(!db)return <main style={{maxWidth:650,paddingTop:'10vh'}}><section><h2><img src="/favicon.svg" width="36" height="36" alt=""/> JEE Arena</h2><h1>{msg||'Opening JEE Arena…'}</h1>{msg&&<><p>Check your connection and allow cookies to continue.</p><button className="login" onClick={()=>location.reload()}>Try again</button><a className="chooseAgain" href="/">← Choose another workspace</a></>}</section></main>
 if(db.lockedClass)return <><StudentAccount name={db.name}/><ClassGate gate={db.lockedClass}/></>
 if(opening)return <main className="gate" role="status">Opening your paper…</main>
 const {list,rows}=db,done=rows.filter(r=>r.score!=null&&(teacher||r.mine)),mine=rows.filter(r=>r.mine),tests=list.filter(t=>teacher?t.live>=0:t.live>0),target=new URLSearchParams(location.search).get('test')
 tests.sort((a,b)=>Number(b.id===target)-Number(a.id===target))
 if(blocked&&run)return <main><article><h2>Attempt moved to another tab</h2><p>Continue there or refresh to resume here.</p><button onClick={()=>home('Tests')}>All tests</button></article></main>
 if(run){
 const review=run.score!==null,x=ans[idx]||{},next=Math.min(idx+1,qs.length-1),val=x.v||'',status=i=>ans[i]?.flag?ans[i]?.v?'both':'flag':ans[i]?.v?'yes':ans[i]?.seen||i===idx?'no':'',count=qs.filter((_,i)=>ans[i]?.v).length
 const correct=(q,i)=>!!ans[i]?.v&&(q.pyq?pyqScore(q,ans[i].v)===4:q.num?+ans[i].v===+q.key:ans[i].v===q.key)
 const jump=i=>{if(i>=0&&i<qs.length){review?I(i):update({},i);document.getElementById('paperStart')?.scrollIntoView({block:'start'})}}
 const flags=qs.filter((_,i)=>ans[i]?.flag).length
 const left=qs.length-count
 const timer=new Date(Math.max(0,run.end-now)).toISOString().slice(11,19)
 const palette=<article className="navigator" id="navigator"><header><b>{review?'Answer review':'Question palette'}</b><small>{idx+1} / {qs.length}</small></header>
 {!review&&<><div className="progress"><div style={{width:count*100/qs.length+'%'}}/></div><p>{count} answered · {left} left · {flags} marked</p>
 <div className="filters">{['All','Unanswered','Marked'].map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f}</button>)}</div></>}
 <div className="palette">{qs.map((q,i)=>!review&&(filter==='Marked'&&!ans[i]?.flag||filter==='Unanswered'&&ans[i]?.v)?null:<button key={i} aria-current={idx===i?'step':undefined} title={q.subject+' · Question '+(i+1)} className={(review?run.grades?.[i]?.kind==='partial'?'partial':correct(q,i)?'yes':ans[i]?.v?'no':'':status(i))+(i===idx?' active':'')} onClick={()=>jump(i)}>{i+1}</button>)}</div>
 {review?<small>Green = correct · Amber = partial · Red = wrong</small>:<>
 {((filter==='Marked'&&!flags)||(filter==='Unanswered'&&!left))&&<p>No questions in this filter.</p>}
 <div className="legend"><span>Answered</span><span>Visited, blank</span><span>Not visited</span><span>Marked</span></div>
 <small>✓ on purple means answered and marked.</small>
 <button className="blue finish" disabled={submitting} onClick={()=>{if(confirm(count+' answered, '+left+' skipped, '+flags+' marked for review. Submit permanently?'))start(id,'submit')}}>{submitting?'Submitting…':'Submit test'}</button></>}</article>
 return <main className="exam"><header className="examHead"><div><small>{db.brand?.title||'JEE ARENA'}　 /　{run.practiceId?(review?'PRACTICE REVIEW':'UNRANKED REATTEMPT'):review?'REVIEW':'TIMED TEST'}</small><b>{p.title}</b></div>{review?<button onClick={()=>home('Results')}>← Back to results</button>:<div className={'timer '+(run.end-now<300000?'urgent':'')}><Clock/>{timer}</div>}</header>
 <div className="examTools">{themeButton}<button onClick={()=>collapse(!collapsed)}><PanelRight/>{collapsed?'Show palette':'Hide palette'}</button><button onClick={()=>{const x=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();x?.catch(()=>warn('Use F11 for fullscreen on desktop.'))}}><Maximize/> Fullscreen</button>{!review&&<small>{duration(liveAnswers.current[idx]?.seconds)} on this question</small>}</div>
 {warning&&<output>{warning}</output>}
 {review&&<article><h2>Performance analysis</h2><Report qs={qs} entries={[{values:run.grades,times:qs.map((_,i)=>ans[i]?.seconds)}]}/></article>}
 <div id="paperStart" className="subjectBar">{subjects.filter(s=>qs.some(q=>q.subject===s)).map(s=><button key={s} aria-pressed={s===current.subject} onClick={()=>jump(qs.findIndex(q=>q.subject===s))}>{s}<span>{qs.filter((q,i)=>q.subject===s&&ans[i]?.v).length}/{qs.filter(q=>q.subject===s).length}</span></button>)}{!collapsed&&<a href="#navigator">Palette</a>}</div>
 <div className={collapsed?"split expanded":"split"}><article className="questionCard"><header><b>Question {idx+1}</b>{!review&&<span className="sync" role="status">{msg==='Save failed'?<button className="danger" onClick={()=>update({})}>Retry save</button>:msg}</span>}</header>
 <div className="scheme">{scheme(current)}</div>
 <QuestionBody key={idx} {...{q:current,qs,idx,val,review,update}}/>
 {review?<><h3>Time {duration(x.seconds)} · Correct answer {current.key} · {run.grades[idx]?.points??run.grades[idx]} marks</h3><p>{current.solution}</p><Worked key={current.workedId} q={current}/><button disabled={!idx} onClick={()=>jump(idx-1)}>Previous</button> <button className="blue" disabled={idx===next} onClick={()=>jump(next)}>Next</button></>:<div className="navigation"><button disabled={!idx} onClick={()=>jump(idx-1)}>Previous</button><button disabled={!val} onClick={()=>update({v:'',flag:false})}>Clear response</button><button className="mark" onClick={()=>{if(x.flag)update({flag:false});else{update({flag:true},next);scrollPaper()}}}>{x.flag?'Unmark':'Mark for review & next'}</button><button className="blue" onClick={()=>{update({flag:false},next);if(idx===next){collapse(false);requestAnimationFrame(()=>document.getElementById('navigator')?.scrollIntoView())}else scrollPaper()}}>{idx===next?'Save & review list':'Save & next'}</button></div>}</article>
 {!collapsed&&palette}</div></main>
 }
 const board=<Results pending={tests.filter(t=>rows.some(r=>r.pid===t.id&&r.pending))} history={db.history} {...{tests,done,teacher,start,focus}} refresh={()=>home('Results')}/>
 const trash=list.filter(t=>t.live<0)
 async function change(t,op){
 B(true)
 try{
 if(op==='duplicate'){
 const source=await api('edit',{id:t.id})
 const copy={...source,id:crypto.randomUUID(),title:source.title+' (copy)',live:false}
 await openPaper({...copy,id:undefined,fresh:true});scrollTo(0,0)
 }else{
 const result=await api(op,{id:t.id,...(op==='purge'?{remove:t.id,title:t.title}:{})})
 if(op==='purge'){teacherSession='';await clearImport(t.id).catch(()=>{})}
 await home(op==='restore'?'Tests':view)
 if(op==='purge'){notice(result.warning||'Paper permanently deleted');return}
 notice(({delete:'Moved to Trash',restore:'Restored to Tests',pause:'New attempts paused',resume:'Test reopened',release:'Solutions released'})[op])
 }
 }finally{B(false)}
 }
 function actions(t){
 return <div className="tools">
 {t.live===1&&<button className="blue" disabled={busy} onClick={()=>share(t)}><Copy/> Student link</button>}
  {t.live===2&&!t.deferred&&<button disabled={busy} onClick={()=>{if(confirm('Release answers to students who submitted? This permanently closes the test.'))change(t,'release')}}>Release solutions</button>}
 {t.live>0&&t.live<3&&!(p&&t.deferred&&t.live===1)&&<button disabled={busy} onClick={()=>change(t,t.live===2?'resume':'pause')}>{t.live===2?'Reopen':'Pause new attempts'}</button>}
 <button disabled={busy} onClick={()=>change(t,'duplicate')}><Files/>Duplicate</button>
 <button disabled={busy} className="danger" onClick={()=>Pending(t)}><Trash2/> Delete</button></div>
 }
 const filtering=!!search.trim()||statusFilter!=='all'
 const visible=filterTests(tests,db.groups,search,statusFilter)
 const cards=visible.map(t=>{let attempt=mine.find(r=>r.pid===t.id);return <article key={t.id} className="card"><i><ClipboardList/></i><div style={{flex:1}}><b>{t.title}</b><p>{t.n} questions　·　{t.min} min　·　{t.maxMarks??4*t.n} marks</p>{!!t.opens&&<p>Opens {stamp(t.opens)}</p>}{!!t.closes&&<p>Closes {stamp(t.closes)}</p>}{!!t.deferred&&t.live>0&&t.live<3&&<small>Marks after key release</small>}{t.batch&&<small>{db.groups.find(g=>g.code===t.batch)?.title}</small>}</div><small className={'badge state'+t.live}>{t.live===1&&t.opens>Date.now()?'Upcoming':t.live===1&&t.closes&&t.closes<=Date.now()?'Ended':['Draft','Published','Paused','Closed'][t.live]}</small>
 {teacher&&!t.live&&resumable.has(t.id)&&<button className="pdfButton" onClick={()=>openPaper({...t,resume:true})}>Resume PDF import</button>}
 {teacher?t.locked?<button className="blue" onClick={()=>openPaper(t)}><Files/>{t.live&&t.deferred&&t.live<3?'Manage key':t.live?'Open paper':'Edit draft'}</button>:<><button className="blue" onClick={async()=>{const serial=++navigation.current,from=snapshot(),edit=await api('edit',{id:t.id});if(serial!==navigation.current)return;origin.current=from;savedDraft.current=edit;P(edit)}}>{t.live&&t.deferred&&t.live<3?'Manage key':t.live?'View paper':'Edit draft'}</button>{actions(t)}</>:<><button className="blue" disabled={!attempt&&(t.live>=2||t.opens>Date.now()||!!t.closes&&t.closes<=Date.now())} onClick={()=>{if(attempt?.pending||attempt?.score!=null){setFocus(t.id);home("Results");return}if(attempt||confirm('Start timed test? Your teacher can see progress, question time, tab changes and fullscreen exits. One ranked attempt. Check each marking scheme.'))start(t.id)}}>{attempt?attempt.pending?'Result pending':attempt.score===null?'Resume':'View results':t.live===3?'Closed':t.live===2?'Paused':t.opens>Date.now()?'Scheduled':t.closes&&t.closes<=Date.now()?'Ended':'Start test'}</button>{attempt?.score!=null&&<Retry t={t} history={db.history} start={start}/>}</>}</article>})
 return <div className="shell" onPaste={e=>{if(q&&q.mode!=='text'&&(q.mode||q.img||!q.text)&&!busy&&e.clipboardData.files.length)upload(e.clipboardData.files[0])}}>
 <aside className={menu?'navExpanded':''}><h2>{db.brand?.image?<img className="logo" src={db.brand.image} alt=""/>:<img src="/favicon.svg" width="40" height="40" alt=""/>} {db.brand?.title||"JEE Arena"}</h2><button className="navToggle" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?'Close ×':'☰ Menu'}</button><label>{teacher?'TEACHER':'STUDENT'} SPACE</label>
 {(target?[['Tests',Files],['Results',ChartNoAxesColumn],['Batches',Users]]:[['Overview',LayoutDashboard],['Tests',Files],['Results',ChartNoAxesColumn],['Batches',Users],...(teacher?[['Live monitor',Radio],['Trash',Trash2]]:[['PYQ Arena',BookOpen],['Notebook',Notebook],['Battle',Swords]])]).map(([v,Icon])=><button key={v} className={!p&&view===v?'chosen':''} onClick={()=>navigateTo(v)}><Icon/>{v}</button>)}
 {!teacher&&<button className="bottom" onClick={()=>location.assign('/')}><LayoutDashboard/>Switch workspace</button>}
 {teacher&&<>{list.some(t=>!t.locked)&&<button onClick={closePaper}><LockKeyhole/>Close paper</button>}<button onClick={lock}><LockKeyhole/>Exit workspace</button></>}
 {db.admin&&!target&&<button className="bottom" onClick={()=>{window.open('https://jee-arena-students.arunava3022.workers.dev/?student=1','_blank','noopener,noreferrer')}}><GraduationCap/>{'Student preview'}</button>}</aside>
 <main>{!pdfOpen&&view!=='PYQ Arena'&&(p||trail.current.length||view!==(target?'Tests':'Overview'))?<button disabled={busy} onClick={back}>← Back to {picking||q?'editor':(p?origin.current?.view:trail.current.at(-1)?.view)||(target?'Tests':'Overview')}</button>:null}<header><strong>{teacher?'Teacher':'Student'} workspace　/　{p?'Test editor':view}</strong><div className="row">{themeButton}<span className="avatar">{db.name[0]}</span>{db.publicStudent?<StudentAccount name={db.name}/>:db.sharedPortal?<button onClick={lock}>Sign out</button>:<a target="_top" href="/cdn-cgi/access/logout">Sign out</a>}</div></header>
 {sharing&&teacher&&<ShareTest test={sharing} close={()=>share(null)}/>}
 {pending?.purge&&<PurgeConfirm paper={pending} busy={busy} cancel={()=>Pending(null)} confirm={()=>change(pending,'purge')}/>}
 {pending&&!pending.purge&&<div className="veil"><article role="alertdialog" aria-modal="true" aria-label="Delete test"><h2>Move “{pending.title}” to Trash?</h2><p>Students will lose access. Questions and results stay saved. Restored papers return paused unless solutions were already released. Drafts remain drafts.</p><div className="row"><button autoFocus disabled={busy} onClick={()=>Pending(null)}>Cancel</button><button className="danger" disabled={busy} onClick={()=>change(pending,'delete')}><Trash2/>Move to Trash</button></div></article></div>}
 {msg&&<output>{msg}</output>}
  {teacher&&!q&&!pdfOpen&&((!p&&view==='Overview')||(p&&!p.live&&!db.ownClass))&&<ClassroomSettings db={db} onSave={ownClass=>D(old=>({...old,ownClass}))}/>}
  {!teacher&&!target&&!p&&!run&&['Overview','Tests'].includes(view)&&<JoinedClasses db={db}/>}
  {!teacher&&!target&&!p&&!run&&['Overview','Tests'].includes(view)&&<JoinTest/>}
  {!teacher&&!db.publicStudent&&!target&&view==='Overview'&&<a className="pdfLink" href="/?teacher=1"><Files size={18}/> Import PDFs in the teacher workspace <ArrowRight size={16}/></a>}
 {teacher&&!p&&view==='Overview'&&<div className="pdfStart"><div><b>Build a test from PDFs</b><small>Question paper + optional solutions</small></div><button className="blue" onClick={()=>create(false,false,true)}><Files/> Import PDF</button></div>}
 {teacher&&!p&&<p className="locked">{list.find(t=>!t.locked)?<>Open · <b>{list.find(t=>!t.locked).title}</b> · Sign out when using a shared device.</>:'Only your papers appear here. Open one to manage it and see its results.'}</p>}
 {!p&&!teacher&&view==='PYQ Arena'?<PYQ api={api} back={back} previous={trail.current.at(-1)?.view||'Overview'}/>:!p&&view==='Batches'?<Groups {...{db,teacher,home}}/>:!p&&teacher&&view==='Live monitor'?<Monitor tests={tests.filter(t=>!t.locked)}/>:!p&&!teacher&&view==='Notebook'?<Study db={db}/>:!p&&!teacher&&view==='Battle'?<><article className="pyPromo"><b>Battle with JEE Main PYQs</b><button className="blue" onClick={()=>home('PYQ Arena')}>Open PYQ Arena</button></article><Duel {...{tests,mine}}/></>:teacher&&view==='Trash'?<><h1>Trash</h1><p>Restore a paper to recover its questions and results. Permanent deletion cannot be undone.</p>{!trash.length&&<article>Trash is empty.</article>}{trash.map(t=><article className="card" key={t.id}><Trash2/><div style={{flex:1}}><b>{t.title}</b><p>{t.n} questions · {t.live===-1?'Draft':'Test'}</p></div><button disabled={busy} className="blue" onClick={()=>t.locked?openPaper(t):change(t,'restore')}>Restore</button><button className="danger" disabled={busy} onClick={()=>t.locked?openPaper({...t,purge:true}):Pending({...t,purge:true})}><Trash2/>Delete permanently</button></article>)}</>:p?<><header><h1>{p.live?'Published test':'Test editor'}</h1><button onClick={()=>navigateTo('Tests')}>All tests</button></header>
 {!q&&<div className="row"><button disabled={!qs.length} onClick={()=>window.print()}>Print question paper</button>{p.live&&actions(list.find(t=>t.id===id)||p)}</div>}
 {!!p.live&&!!p.deferred&&[1,2].includes(list.find(t=>t.id===id)?.live)&&<PublishedKey key={p.id} paper={p} status={list.find(t=>t.id===id).live} replace={P} refresh={async op=>{if(op==='pause'){D(await api('list'));notice('New attempts paused')}else{await home('Tests');notice('Answer key and marks released')}}}/>}
 <div className="print"><h1>{p.title}</h1>{p.min} minutes · {maxMarks(qs)} marks · See each question for marks</div>
 <article>Test title<input disabled={p.live} value={p.title} onChange={e=>P({...p,title:e.target.value})}/> Duration in minutes<input disabled={p.live} type="number" value={p.min} onChange={e=>P({...p,min:+e.target.value})}/>
 {!p.live&&!q&&!pdfOpen&&<ImportButton paper={p} open={()=>openPDF(true)}/>}
 {!p.live&&!pdfOpen&&<Options {...{p,P,db}}/>}
 {!p.live&&!q&&!pdfOpen&&<div className="pendingScore"><label><input type="checkbox" checked={!!p.deferResults||qs.some(x=>!x.key)} disabled={qs.some(x=>!x.key)} onChange={e=>P({...p,deferResults:e.target.checked})}/> Hide marks until I release the answer key</label>
 {qs.some(x=>!x.key)&&<p>{qs.filter(x=>!x.key).length} missing answers. You can publish now and add the key later in Tests → Manage key.</p>}</div>}
 {!p.live&&!q&&!pdfOpen&&<div className="row"><button className="blue" onClick={()=>Q(blank)}><Plus/> Add question</button><button disabled={busy} onClick={()=>pick(true)}><BookOpen/> Add from PYQs</button><button disabled={busy} onClick={()=>save(p)}>Save draft</button><button disabled={!qs.length||busy||!db.ownClass} onClick={async()=>{if(confirm('Publish and lock this paper '+(p.batch?'for the selected batch':p.listed?'for your classroom':'by link only')+(p.opens>Date.now()?' starting '+stamp(p.opens):' now')+'?')){await save({...p,live:true});await home('Tests');share(p)}}}>{p.opens>Date.now()?'Schedule test':qs.some(x=>!x.key)?'Publish without key':'Publish test'}</button>{list.some(t=>t.id===id)&&<button className="danger" disabled={busy} onClick={()=>Pending(p)}><Trash2/>Delete test</button>}</div>}</article>
 {picking&&!p.live&&<PaperPicker api={api} paper={p} close={()=>pick(false)} add={async ids=>{
 await save({...p,qs:[...qs,...ids.map(pyq=>({mode:'pyq',pyq}))]})
 pick(false);notice(ids.length+' PYQs added to the draft')
 }}/>}
 {pdfOpen&&<PDFImport key={p.id} paper={p} updatePaper={P} save={save} close={()=>openPDF(false)}/>}
 {q&&<Editor {...{q,Q,busy,upload}} commit={async(clean,j)=>{let arr=[...qs];arr[q.i??arr.length]=clean;await save({...p,qs:arr});Q(j?{...blank,mode:clean.mode,num:clean.num,multi:clean.multi,subject:q.subject,chapter:q.chapter}:null);scrollTo(0,0)}}/>}
 <h2>Questions ({qs.length})</h2>{qs.map((item,i)=><article className="question" key={i}><header><b>{i+1}. {item.subject} <span>· Answer {item.key||'needed'}</span></b>{!p.live&&!q&&!pdfOpen&&<div>{!item.pyq&&<button onClick={()=>{Q({...item,i,mode:item.mode||(item.img?"photo":"text")});scrollTo(0,0)}}>Edit</button>}{[-1,1].map(d=><button key={d} disabled={busy||!qs[i+d]} onClick={()=>{const arr=[...qs];arr.splice(i,1);arr.splice(i+d,0,item);save({...p,qs:arr})}}>{d<0?'Up':'Down'}</button>)}{!item.pyq&&<button disabled={busy} onClick={()=>{let arr=[...qs];arr.splice(i+1,0,{...item});save({...p,qs:arr})}}>Duplicate</button>}<button className="danger" disabled={busy} onClick={()=>{if(confirm('Remove question '+(i+1)+' from this draft?'))save({...p,qs:qs.filter((_,j)=>j!==i)})}}><Trash2/>Delete</button></div>}</header><small>{scheme(item)}</small>{item.source&&<details className="scanDetails"><summary>Page {item.source.page} {item.source.number?' · Q'+item.source.number:''} · {item.source.ocr?'OCR':'PDF'} text</summary><p>{item.source.stem||'Image only'}</p>{item.source.choices.map((o,j)=><div key={j}>{opts[j]}. {o||'Image only'}</div>)}</details>}<p>{item.text}</p>{pic(item)}{(item.parts?.length===5&&!item.num?opts:item.options)?.map((o,j)=><div key={j}>{opts[j]}. {optionView(item,j)}</div>)}</article>)}</>:view==='Results'?board:<>
 {view==='Overview'&&<>{!teacher&&<article className="pyPromo"><div><b>PYQ Arena</b><br/><small>2016–2026 · JEE Main · Chapter practice, solo tests and group quizzes</small></div><button className="blue" onClick={()=>home('PYQ Arena')}>Play PYQs</button></article>}<section><svg aria-hidden="true" viewBox="0 0 340 240"><defs><radialGradient id="core" cx="30%" cy="25%"><stop stopColor="white"/><stop offset="1" stopColor="#b4fd69"/></radialGradient></defs>{Array.from({length:34},(_,i)=><ellipse key={i} cx="170" cy="120" rx={128-i*1.6} ry={34+i*1.35} transform={'rotate('+(i*4-55)+' 170 120)'} stroke={i<16?'#67ddff':'#baa7ff'} opacity=".4" fill="none"/>)}<g transform="translate(170 120)" fill="none" stroke="#bce8ff" strokeWidth="1.6">{[0,60,120].map(a=><ellipse key={a} rx="122" ry="43" transform={'rotate('+a+')'}/>)}</g><circle cx="170" cy="120" r="22" fill="url(#core)"/><circle cx="48" cy="120" r="7" fill="white"/><circle cx="230" cy="225" r="6" fill="#ccff74"/><circle cx="230" cy="15" r="7" fill="white"/></svg>
 <label>JEE MAIN　 /　 {teacher?'TEST BUILDER':'PRACTICE'}</label><h1>{teacher?'Build your next test.':'Ready to practise?'}</h1><p>{teacher?'Add a photo or type your own questions and options.':'Take a timed test and review your answers.'}</p><button onClick={()=>teacher?create():home('Tests')}>{teacher?'Create test':'Browse tests'}</button></section>
 <div className="stats">{[[Files,teacher?'Total tests':'Available tests',tests.length],[BookOpen,'Questions',tests.reduce((n,t)=>n+t.n,0)],[CheckCircle2,teacher?'Current paper submissions':'Completed',done.length]].map(([Icon,label,n])=><article key={label}><i><Icon/></i><div>{label}<h2>{n}</h2></div></article>)}</div></>}
 <header><h2>{target?'Your assigned test':filtering?'Search results':view==='Overview'?'Recent tests':'All tests'}</h2>{teacher&&<div className="row"><button className="blue" onClick={()=>create(false,false,true)}><Files/> Test from PDFs</button><button onClick={()=>create()}><Plus/> New test</button></div>}</header>
 {!target&&<div className="testSearch" role="search" aria-label="Find tests">
 <label><SearchIcon aria-hidden="true"/><input type="search" aria-label="Search tests" placeholder="Search by test name, ID, link or batch" value={search} onChange={e=>Search(e.target.value)}/></label>
 <select aria-label="Test status" value={statusFilter} onChange={e=>Filter(e.target.value)}><option value="all">All statuses</option>{teacher&&<option value="0">Drafts</option>}<option value="1">Published</option><option value="2">Paused</option><option value="3">Closed</option></select>
 {filtering&&<button onClick={()=>{Search('');Filter('all')}}>Clear</button>}
 <small role="status">{visible.length} of {tests.length} tests</small>
 </div>}
 {target&&!tests.length?<article><h3>Test unavailable</h3><p>Check the link or join the batch your teacher assigned.</p><button onClick={()=>home('Batches')}>Join batch</button></article>:tests.length&&!cards.length?<article>No matching tests. <button onClick={()=>{Search('');Filter('all')}}>Clear filters</button></article>:cards.length?(view==='Overview'&&!filtering?cards.slice(0,4):cards):<article className="empty"><i><ClipboardList/></i><h3>{teacher?'Create your first paper':'No published tests yet'}</h3>{teacher&&<><p>Start with a screenshot or try a 12-question sample.</p><div className="row"><button className="blue" onClick={()=>create(false,true)}><ImagePlus/> Add question</button><button onClick={()=>create(true)}>Use sample paper</button></div></>}</article>}</>}
 </main></div>
}

function PurgeConfirm({paper,busy,cancel,confirm}){
 const dialog=useRef(null)
 effect(()=>{const el=dialog.current;el.showModal();return()=>el.close()},[])
 return <dialog ref={dialog} className="purgeDialog" aria-labelledby="purgeTitle" onCancel={e=>{e.preventDefault();if(!busy)cancel()}}>
 <h2 id="purgeTitle">Permanently delete “{paper.title}”?</h2>
 <p>This removes the paper, its {paper.n} questions, all student attempts, results, practice history and notes for this test. Shared PYQs and other tests stay intact.</p>
 <p><b>This cannot be undone.</b></p>
 <div className="row"><button autoFocus disabled={busy} onClick={cancel}>Cancel</button><button className="danger" disabled={busy} onClick={confirm}><Trash2/>{busy?'Deleting…':'Delete permanently'}</button></div>
 </dialog>
}
