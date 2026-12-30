// @ts-nocheck
'use client'
import {useEffect,useState,useRef} from 'react'
import {BookOpen,Clock,Users,Copy} from 'lucide-react'
const modes=[['practice','Practice','Check each answer as you go',BookOpen],['solo','Solo test','Race the clock and review your score',Clock],['group','Group quiz','Invite 2–12 players to one timed test',Users]]
export const paperName=s=>s.replace('jee-main-','').replace('online-','').replaceAll('-',' ').replace(/\b[a-z]/g,x=>x.toUpperCase())
let loaded
function math(){
 if(!loaded){
 const link=document.createElement('link');link.rel='stylesheet';link.href='/math/katex.min.css';document.head.append(link)
 const script=src=>new Promise((ok,no)=>{const el=document.createElement('script');el.onload=ok;el.onerror=no;el.src=src;document.head.append(el)})
 loaded=script('/math/katex.min.js').then(()=>script('/math/auto-render.min.js'))
 }
 return loaded
}
const shards=new Map()
function getItem(n){
 const part=Math.floor(n/60)
 if(!shards.has(part))shards.set(part,fetch('/questions/'+part+'.json').then(r=>r.json()).catch(e=>{shards.delete(part);throw e}))
 return shards.get(part).then(data=>data[n])
}
function SourceOnly({q}){
 const [link,set]=useState('')
 useEffect(()=>{getItem(q.n).then(item=>set(item[2])).catch(()=>{})},[q.n])
 return <a href={link||undefined} target="_blank" rel="noreferrer">Source only ↗</a>
}
function Question({q,checked,hideSource=false}){
 const ref=useRef(null),[url,U]=useState(''),[issue,F]=useState(''),[retry,R]=useState(0)
 useEffect(()=>{
 let live=true
 const node=ref.current
 node.textContent='Loading question…'
 F('')
 node.onerror=null
 const failed=()=>F('Diagram unavailable. Try again or check the source.')
 node.addEventListener('error',failed,true)
 getItem(q.n).then(async ([stem,opts,url])=>{
 if(!live)return
 U(url)
 // Build only from the pre-sanitized, allowlisted exam markup.
 node.innerHTML=stem+opts.map((o,i)=>'<div class="pyChoice"><b>'+('ABCD'[i])+'.</b><div>'+o+'</div></div>').join('')
 try{
 await math()
 if(live)window.renderMathInElement(node,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false,trust:false,strict:false,maxExpand:500})
 }catch{if(live)F('Formula rendering unavailable. Reload this question.')}
 }).catch(()=>{if(live)F('Question could not load.')})
 return()=>{live=false;node.removeEventListener('error',failed,true)}
 },[q.n,retry])
 return <><div className="pyBody" ref={ref}/>{issue&&<p>{issue} <button onClick={()=>R(retry+1)}>Retry</button></p>}{!hideSource&&(checked||issue)&&url&&<a href={url} target="_blank" rel="noreferrer">View on ExamSIDE ↗</a>}</>
}
export default function PYQ({api,back,previous}){
 const [bank,B]=useState([]),[room,R]=useState(null),[mode,M]=useState('practice'),[subject,S]=useState(''),[chapter,C]=useState(''),[count,K]=useState(10),[minutes,T]=useState(20)
 const [input,H]=useState(''),[busy,W]=useState(false),[error,E]=useState(''),[i,I]=useState(0),[a,A]=useState({}),[time,N]=useState(0),[copied,Y]=useState(false)
 const serial=useRef(0),running=useRef(false),offset=useRef(0)
 const [year,setYear]=useState(0),[paper,setPaper]=useState(''),[ordered,order]=useState(false),[browse,show]=useState(false),[page,go]=useState(0)
 const era=bank.filter(q=>!year||q.year===year),session=era.filter(q=>!paper||q.paper===paper)
 const pool=session.filter(q=>!subject||q.subject===subject)
 const filtered=pool.filter(q=>!chapter||q.chapter===chapter)
 const available=filtered.filter(q=>!q.ungraded).length,n=Math.min(count,available,90)
 const chapterCounts=new Map()
 for(const q of pool)chapterCounts.set(q.chapter,(chapterCounts.get(q.chapter)||0)+1)
 const display=filtered.slice(page*12,page*12+12)
 const store='arena-pyq-run'
 async function send(event,data={},silent=false){
 if(silent&&running.current)return
 const seq=++serial.current
 if(!silent){W(true);running.current=true;E('')}
 try{
 const x=await api('pyq',{event,code:room?.code,...data})
 if(seq!==serial.current)return
 offset.current=x.now-Date.now();N(x.now)
 if(!room||x.over||x.done||event==='check'){A(x.mine);if(!room)I(0)}
 R(x);E('');sessionStorage.setItem(store,x.code)
 }catch(e){if(seq===serial.current)E(e.message)}
 finally{if(!silent){W(false);running.current=false}}
 }
 useEffect(()=>{api('pyq',{event:'bank'}).then(x=>B(x.bank)).catch(e=>E(e.message))
 const invite=new URLSearchParams(location.search).get('room')?.toUpperCase()
 if(invite&&/^[A-F0-9]{12}$/.test(invite)){H(invite);return ()=>{serial.current++}}
 const code=sessionStorage.getItem(store);if(code){H(code);send('poll',{code})}
 return ()=>{serial.current++}},[])
 useEffect(()=>{
 if(!room||room.over)return
 const clock=setInterval(()=>N(Date.now()+offset.current),500)
 const poll=setInterval(()=>{if(room.mode==='group'||room.deadline&&Date.now()+offset.current>=room.deadline)send('poll',{},true)},3000)
 return ()=>{clearInterval(clock);clearInterval(poll)}
 },[room?.code,room?.over,room?.deadline])
 function leave(){
 if(room.started&&!room.over&&!room.done&&!confirm('Leave this round? Your timer will keep running.'))return
 serial.current++;R(null);I(0);A({});Y(false);E('');H('');sessionStorage.removeItem(store)
 }
 const intro=<header>{!room&&<button disabled={busy} onClick={browse?()=>show(false):back}>← Back to {browse?'filters':previous}</button>}<div><small>JEE MAIN　/　2016 – 2026</small><h1>PYQ Arena</h1></div>{room&&<button disabled={busy} onClick={leave}>{room.over?'← Back to practice setup':'← Leave round'}</button>}</header>
 const message=error&&<p role="alert">{error}</p>
 if(!room)return <div className="pyq">{intro}{message}
 <div className="pyModes">{modes.map(([id,title,desc,Icon])=><button key={id} aria-pressed={mode===id} onClick={()=>M(id)}><Icon/><b>{title}</b><small>{desc}</small></button>)}</div>
 <article><header><h2>Question bank</h2><b>{available.toLocaleString('en-IN')} playable</b></header>
 <div className="fields"><label>Year<select value={year} onChange={e=>{setYear(+e.target.value);setPaper('');C('');go(0)}}><option value={0}>All years</option>{Array.from({length:11},(_,i)=>2026-i).map(y=><option key={y} value={y}>{y} ({bank.filter(q=>q.year===y).length})</option>)}</select></label>
 <label>Paper / shift<select value={paper} onChange={e=>{setPaper(e.target.value);C('');go(0)}}><option value="">All papers</option>{[...new Set(era.map(q=>q.paper))].sort().reverse().map(x=><option key={x} value={x}>{paperName(x)}</option>)}</select></label></div>
 <div className="pySubject">{['','Physics','Chemistry','Mathematics'].map(s=><button key={s} aria-pressed={subject===s} onClick={()=>{S(s);C('');go(0)}}>{s||'Mixed'} · {session.filter(q=>!s||q.subject===s).length}</button>)}</div>
 <div className="fields"><label>Chapter<select value={chapter} onChange={e=>{C(e.target.value);go(0)}}><option value="">All chapters</option>{[...chapterCounts.keys()].sort().map(c=><option key={c} value={c}>{c} ({chapterCounts.get(c)})</option>)}</select></label>
 <label>Questions<select value={n} onChange={e=>K(+e.target.value)}>{Array.from({length:Math.min(available,90)},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}</select></label>
 {mode!=='practice'&&<label>Minutes<select value={minutes} onChange={e=>T(+e.target.value)}>{[2,5,10,15,20,30,45,60,90,120,180].map(x=><option key={x}>{x}</option>)}</select></label>}</div>
 <p>{mode==='group'?'Random order':<label><input type="checkbox" checked={ordered} onChange={e=>order(e.target.checked)}/> Paper order instead of random</label>} · +4 correct · −1 incorrect · 0 skipped</p>
 <button className="blue" disabled={busy||!n} onClick={()=>send('create',{p:{mode,subject,chapter,count:n,minutes,year,paper,ordered}})}>{mode==='practice'?'Start practice':mode==='solo'?'Start solo test':'Create group room'}</button> <button disabled={!filtered.length} onClick={()=>show(!browse)}>{browse?'Hide questions':'Browse questions'}</button>
 {browse&&<><p>{filtered.length?page*12+1:0}–{page*12+display.length} of {filtered.length} · Select a question for individual practice.</p>
 {display.map(x=><div className="pyPlayer" key={x.n}><div><b>{x.subject} · {x.chapter}</b><br/><small>{paperName(x.paper)} · Q{x.number} · {x.num?'Numerical':'MCQ'}</small></div>{x.ungraded?<SourceOnly q={x}/>:<button disabled={busy} onClick={()=>send('create',{p:{mode:'practice',minutes:1,count:1,selected:x.n}})}>Solve</button>}</div>)}
 <div className="row"><button disabled={!page} onClick={()=>go(page-1)}>Previous</button><button disabled={(page+1)*12>=filtered.length} onClick={()=>go(page+1)}>Next</button></div></>}</article>
 <article><h3>Join a friend</h3><div className="row"><input aria-label="Room code" placeholder="12-character room code" value={input} maxLength={12} onChange={e=>H(e.target.value.trim().toUpperCase())}/><button disabled={busy||input.length!==12} onClick={()=>send('join',{code:input})}>Join quiz</button></div></article>
 <small>JEE Main · {bank.length.toLocaleString('en-IN')} entries from {new Set(bank.map(q=>q.paper)).size} papers. Coverage varies by shift. Entries with missing keys or content are for reference only. Source: <a href="https://github.com/shubhkantk463-dotcom/jee-pyq-studio" target="_blank" rel="noreferrer">PYQ Studio</a> / ExamSIDE · <a href="/questions/LICENSE.txt">License</a> · <a href="/math/LICENSE.txt">KaTeX</a></small></div>
 const {questions,players,over,done,code,deadline}=room,practice=room.mode==='practice',group=room.mode==='group',me=players.find(x=>x.you)
 const remaining=Math.max(0,Math.ceil((deadline-time)/1000)),locked=over||done||!!deadline&&!remaining
 const board=<article><header><h3>{over?'Leaderboard':'Room · '+code}</h3><b>{players.length} players</b></header>
 {[...players].sort((a,b)=>b.score-a.score).map((x,j,arr)=><div className="pyPlayer" key={x.label}><b>{over?'#'+(arr.findIndex(y=>y.score===x.score)+1)+'　':''}{x.label}{x.you?' (you)':''}</b><span>{over?x.score+' marks':x.done?'Submitted':room.started?x.attempted+' / '+room.count+' answered':'Ready'}</span></div>)}</article>
 if(!room.started)return <div className="pyq">{intro}{message}<article><h2>Invite your friends</h2><p>{room.count} random questions · {room.minutes} minutes · Everyone gets the same paper.</p><h2>{code}</h2><div className="row"><button onClick={async()=>{try{await navigator.clipboard.writeText(code);Y(true)}catch{E('Select and copy the room code above.')}}}><Copy/>{copied?'Copied':'Copy code'}</button><button onClick={async()=>{const link='https://jee-arena-students.arunava3022.workers.dev/?student=1&pyq=1&room='+code;try{await navigator.clipboard.writeText(link);E('Invite link copied')}catch{E(link)}}}>Copy invite link</button>{room.host&&<button className="blue" disabled={busy||players.length<2} onClick={()=>send('start')}>Start for everyone</button>}</div><p>Friends can enter the code in PYQ Arena → Join a friend. {room.host?'Start once everyone has joined.':'Waiting for the host to start.'}</p></article>{board}</div>
 if(done&&!over)return <div className="pyq">{intro}{message}<h2>Submitted</h2><p>Results appear when everyone submits or time runs out.</p>{board}</div>
 const q=questions[i],value=a[q.n]||'',checked=q.key!==undefined
 const edit=v=>{A({...a,[q.n]:v});if(!practice)send('save',{a:{[q.n]:v}},true)}
 const correct=questions.filter(x=>x.points===4).length,wrong=questions.filter(x=>x.points===-1).length
 return <div className="pyq">{intro}{message}
 {over&&<article className="pyScore"><small>YOUR SCORE</small><h1>{me.score} / {questions.length*4}</h1>{correct} correct　·　{wrong} wrong　·　{questions.length-correct-wrong} skipped</article>}
 {group&&over&&board}
 <article><header><b>{i+1} / {questions.length}　·　{q.subject}</b><strong>{over?'Review':practice?'Practice':Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0')}</strong></header>
 <p>{paperName(q.paper)} · Q{q.number}<br/>{q.chapter} · {q.num?'Numerical':q.multi?'Select one accepted option':'Single correct'}</p>
 {q.n>75?<Question key={q.n} q={q} checked={checked}/>:<a href={'/pyq/'+q.n+'.jpg'} target="_blank" rel="noreferrer"><img className="pyQuestion" src={'/pyq/'+q.n+'.jpg'} alt={'JEE Main question '+q.n+' on '+q.chapter+' — open to zoom'}/></a>}
 {q.num?<input type="number" step="any" aria-label="Numerical answer" placeholder="Your answer" disabled={locked||checked||busy} value={value} onChange={e=>edit(e.target.value)}/>:<div className="pyOptions">{['A','B','C','D'].map(v=><button key={v} disabled={locked||checked||busy} aria-pressed={value===v} onClick={()=>edit(value===v?'':v)}>{v}</button>)}</div>}
 {checked&&<p className="locked"><b>{q.points===4?'Correct · +4':q.points===-1?'Incorrect · −1':'Skipped · 0'}</b>　Your answer {value||'—'}　·　Key {q.key}</p>}
 <div className="row"><button disabled={!i||busy} onClick={()=>I(i-1)}>Previous</button>
 {practice&&!checked&&!over&&<button className="blue" disabled={!value||busy} onClick={()=>send('check',{a:{[q.n]:value}})}>Check answer</button>}
 {i<questions.length-1&&<button disabled={busy} onClick={()=>I(i+1)}>Next</button>}
 {!locked&&<button disabled={busy} onClick={()=>{if(confirm('Finish this round and submit?'))send('finish',{a:practice?{}:a})}}>{practice?'End practice':'Submit test'}</button>}</div></article>
 <article><div className="pyNav">{questions.map((x,j)=><button key={x.n} aria-current={j===i} className={x.points===4?'pyRight':x.points===-1?'pyWrong':a[x.n]?'blue':''} onClick={()=>I(j)}>{j+1}</button>)}</div></article>{group&&!over&&board}</div>
}

export function BankQuestion({n,review=false}){
 if(n<=75)return <a href={'/pyq/'+n+'.jpg'} target="_blank" rel="noreferrer"><img className="pyQuestion" src={'/pyq/'+n+'.jpg'} alt={'JEE Main question '+n}/></a>
 return <Question key={n} q={{n}} checked={review} hideSource={!review}/>
}
