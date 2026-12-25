// @ts-nocheck
'use client'
import {useEffect,useState,useRef} from 'react'
import {BankQuestion,paperName} from './PYQ'
import {BookOpen,Shuffle,X} from 'lucide-react'

const size=10
export default function PaperPicker({api,paper,close,add}){
 const dialog=useRef(null),list=useRef(null)
 const [bank,setBank]=useState(null),[error,fail]=useState(''),[saving,save]=useState(false)
 const [subject,S]=useState(''),[chapter,C]=useState(''),[year,Y]=useState(''),[shift,H]=useState(''),[type,T]=useState('')
 const [chosen,set]=useState(new Set()),[only,review]=useState(false),[page,P]=useState(0),[count,K]=useState('5'),[preview,show]=useState(null)
 useEffect(()=>{
 const el=dialog.current
 el.showModal()
 let live=true
 api('paperBank',{id:paper.id}).then(x=>{if(live)setBank(x.bank.sort((a,b)=>b.year-a.year||a.paper.localeCompare(b.paper)||a.number-b.number))}).catch(e=>{if(live)fail(e.message)})
 return ()=>{live=false;el.close()}
 },[])
 const existing=new Set(paper.qs.map(q=>q.pyq).filter(Boolean))
 const questions=bank||[]
 const bySubject=questions.filter(q=>!subject||subject===q.subject)
 const chapters=[...new Set(bySubject.map(q=>q.chapter))].sort()
 const papers=[...new Set(questions.filter(q=>!year||q.year===+year).map(q=>q.paper))]
 const matches=questions.filter(q=>(!subject||q.subject===subject)&&(!chapter||q.chapter===chapter)&&(!year||+year===q.year)&&(!shift||q.paper===shift)&&(!type||q.num===(type==='num')))
 const questionsById=only?new Map(questions.map(q=>[q.n,q])):null
 const results=only?[...chosen].map(n=>questionsById.get(n)):matches
 const available=matches.filter(q=>!chosen.has(q.n)&&!existing.has(q.n))
 const last=Math.max(0,Math.ceil(results.length/size)-1),current=Math.min(last,page)
 const rows=results.slice(current*size,current*size+size),fresh=rows.filter(q=>!chosen.has(q.n)&&!existing.has(q.n))
 function goto(n=0){P(n);show(null);if(list.current)list.current.scrollTop=0}
 function select(items){set(new Set([...chosen,...items.map(q=>q.n)]))}
 function random(){
 const take=Math.min(Number(count),available.length)
 for(let i=0;i<take;i++){const j=i+Math.floor(Math.random()*(available.length-i));[available[i],available[j]]=[available[j],available[i]]}
 select(available.slice(0,take))
 }
 async function commit(){
 if(saving||!chosen.size)return
 save(true);fail('')
 try{await add([...chosen])}catch(e){fail(e.message);save(false)}
 }
 return <dialog className="bankPicker" aria-labelledby="bankHeading" ref={dialog} onCancel={e=>{e.preventDefault();if(!saving)close()}}>
 <header><div><small>JEE MAIN · 2016–2026</small><h2 id="bankHeading"><BookOpen/> Add from PYQs</h2></div><button disabled={saving} aria-label="Close picker" onClick={close}><X/></button></header>
 {bank&&!only&&<div className="bankFilters">
 <label>Subject<select value={subject} onChange={e=>{S(e.target.value);C('');goto()}}><option value="">All subjects</option>{['Physics','Chemistry','Mathematics'].map(s=><option key={s}>{s}</option>)}</select></label>
 <label>Chapter<select value={chapter} onChange={e=>{C(e.target.value);goto()}}><option value="">All chapters</option>{chapters.map(c=><option key={c}>{c}</option>)}</select></label>
 <label>Year<select value={year} onChange={e=>{Y(e.target.value);H('');goto()}}><option value="">All years</option>{Array.from({length:11},(_,i)=><option key={i}>{2026-i}</option>)}</select></label>
 <label>Paper / shift<select value={shift} onChange={e=>{H(e.target.value);goto()}}><option value="">All shifts</option>{papers.map(p=><option key={p} value={p}>{paperName(p)}</option>)}</select></label>
 <label>Type<select value={type} onChange={e=>{T(e.target.value);goto()}}><option value="">All types</option><option value="mcq">MCQ</option><option value="num">Numerical</option></select></label>
 </div>}
 {bank&&<div className="bankBar"><b>{results.length.toLocaleString('en-IN')} {only?'selected':'matches'}</b>
 {!only&&<><button disabled={!fresh.length||saving} onClick={()=>select(fresh)}>Select page</button>
 <input type="number" aria-label="Random question count" min="1" max={available.length} value={count} onChange={e=>K(e.target.value)}/>
 <button disabled={saving||!available.length||!Number.isInteger(+count)||+count<1} onClick={random}><Shuffle/> Pick {Math.min(+count||0,available.length)} random</button></>}
 <button disabled={!only&&!chosen.size} onClick={()=>{review(!only);goto()}}>{only?'Back to filters':'Review selected'}</button></div>}
 <div className="bankList" ref={list}>
 {!bank&&!error&&<p role="status">Loading the question bank…</p>}
 {bank&&!rows.length&&<p>{only?'No questions selected. Go back to filters to choose more.':'No questions match these filters. Try another chapter or shift.'}</p>}
 {rows.map(q=><div key={q.n} className={chosen.has(q.n)?'bankItem bankPicked':'bankItem'}>
 <div><label><input type="checkbox" disabled={saving||existing.has(q.n)} checked={chosen.has(q.n)||existing.has(q.n)} onChange={()=>{const next=new Set(chosen);if(next.has(q.n))next.delete(q.n);else next.add(q.n);set(next)}}/>
 <span><b>{q.subject} · {q.chapter}</b><small>{paperName(q.paper)} · Q{q.number} · {q.num?'Numerical':'MCQ'}{existing.has(q.n)?' · Already added':''}</small></span></label>
 <button aria-expanded={preview===q.n} onClick={()=>show(preview===q.n?null:q.n)}>{preview===q.n?'Hide':'Preview'}</button></div>
 {preview===q.n&&<BankQuestion n={q.n}/>}</div>)}
 </div>
 {error&&<div role="alert">{error}</div>}
 <footer><div className="bankBar"><button disabled={!current} onClick={()=>goto(current-1)}>Prev</button>{current+1} / {last+1}<button disabled={current>=last} onClick={()=>goto(current+1)}>Next</button></div>
 <div className="bankBar"><b>{chosen.size} selected · {chosen.size*4} marks</b><button disabled={!chosen.size||saving} onClick={()=>{set(new Set());review(false);goto()}}>Clear</button><button className="blue" disabled={!chosen.size||saving} onClick={commit}>{saving?'Saving…':'Add '+chosen.size+' to draft'}</button></div></footer>
 </dialog>
}
