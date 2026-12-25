// Local, review-only calculator. Each rule checks the requested quantity,
// units and assumptions before returning a value.
export function formula(s){
 const n='(\\d+(?:\\.\\d+)?)'
 const match=pattern=>s.match(new RegExp(pattern.replaceAll('#',n),'i'))
 let m
 if(/Carnot engine/i.test(s)&&/heat/i.test(s)&&/low temperature reservoir|cold reservoir|rejected/i.test(s)
    &&(m=match('# K and # K.*?# J of work per cycle'))){
  const hot=Math.max(+m[1],+m[2]),cold=Math.min(+m[1],+m[2])
  if(hot>cold&&cold>0)return [m[3]*cold/(hot-cold),'Qcold = W × Tcold / (Thot − Tcold)','J']
 }
 if(/polariz|polaris/i.test(s)&&/analy[sz]er/i.test(s)&&/rotated further/i.test(s)&&/intensity to be zero/i.test(s)
    &&(m=match('#% of the original intensity'))&&+m[1]<=100){
  const fraction=m[1]/100
  // First ideal polarizer transmits half of the unpolarized incident light.
  if(/unpolariz|unpolaris/i.test(s)&&fraction<=.5)
   return [Math.asin(Math.sqrt(2*fraction))*180/Math.PI,'For unpolarized input, I/I₀ = ½ cos²θ. Additional rotation = 90° − θ','°',.005]
 }
 if(/elevator/i.test(s)&&/speed.*full load/i.test(s)&&!/(?:efficiency|accelerat)/i.test(s)
    &&(m=match('# HP.*?total load capacity of # kg.*?frictional force.*?# N.*?1 HP = # W, g = # m'))){
  const [,hp,mass,f,w,g]=m.map(Number)
  return [hp*w/(mass*g+f),'At constant speed, v = P / (mg + friction)','ms-1',.04]
 }
 if(/half[ -]life/i.test(s)&&/in years/i.test(s)&&/reduce .*?by/i.test(s)
    &&(m=match('half[ -]life of # years.*?reduce .*?by #\u0025'))&&+m[2]<100&&+m[2]>0)
  return [m[1]*Math.log(100/(100-m[2]))/Math.log(2),'t = t½ × log₂(initial amount / remaining amount)','years']
 if((m=match('variance of the first n natural numbers is # and the variance of the first m even natural numbers is #.*?m *[+] *n'))){
  const a=Math.sqrt(12*m[1]+1),b=Math.sqrt(3*m[2]+1)
  if(Number.isInteger(a)&&Number.isInteger(b))return [a+b,'Variance is (n² − 1)/12 for the first n numbers and (m² − 1)/3 for the first m even numbers','']
 }
 if(/number of orbitals/i.test(s)&&/quantum numbers/i.test(s)&&!/(?:azimuthal|magnetic quantum|\bl\s*=|m[_ ]?l\s*=)/i.test(s)
    &&(m=match('n *= *# *, *m(?:_?s)? *= *[+-]'))&&Number.isInteger(+m[1])&&/\bs\b|ms/i.test(s))
  return [m[1]**2,'For fixed n and spin, sum (2ℓ + 1) over ℓ = 0 to n − 1 to obtain n²','']
 if((m=match('(?:potential difference|voltage) (?:of |is )?# V.*?resist(?:ance|or) (?:of |is )?# (?:Ω|ohms?)'))&&/find (?:the )?current|current.*?in A/i.test(s)&&!/(series|parallel)/i.test(s))
  return [m[1]/m[2],'Ohm’s law gives I = V/R','A']
 if((m=match('mass (?:of |is )?# kg.*?accelera(?:tes at|tion of|tion is) # m/s(?:²|\\^2)'))&&/net force/i.test(s))
  return [m[1]*m[2],'Newton’s second law gives F = ma','N']
 if((m=match('mass (?:of |is )?# kg.*?(?:speed|velocity) (?:of |is )?# m/s'))&&/kinetic energy/i.test(s)&&!/(change|rotat|initial|final)/i.test(s))
  return [m[1]*m[2]**2/2,'Translational kinetic energy = ½mv²','J']
 if((m=match('^.*?pH of (?:a )?# M (?:HCl|HNO3)\\b'))&&+m[1]>=1e-5&&+m[1]<=1&&!/mix|added|dilut|neutral/i.test(s))
  return [-Math.log10(m[1]),'For a dilute strong monoprotic acid, pH = −log₁₀[H⁺]','']
}
export function solveFormula(q,stem,choices){
 const result=formula(stem)
 if(!result)return
 const [v,reason,unit,tol=1e-6]=result
 if(!Number.isFinite(v))return
 let key
 if(q.num){
  // Without a precision instruction, keep nonterminating values for review.
  const places=stem.match(/(?:round.*?to|up to) (\d) decimal places/i)
  const rounded=/nearest integer/i.test(stem)?Math.round(v):places?Number(v.toFixed(+places[1])):Number(v.toFixed(6))
  if(!places&&!/nearest integer/i.test(stem)&&Math.abs(rounded-v)>1e-9)return
  key=String(rounded)
 }
 else{
  if(q.multi||choices?.length!==4)return
  const values=choices.map(x=>{
   const str=x.replace(/\s/g,'').replace(/[−–⁻]/g,'-').replace(/¹/g,'1').replace('m/s','ms-1')
   const bare=unit&&str.endsWith(unit)?str.slice(0,-unit.length):str
   return /^[+-]?\d+(?:\.\d+)?$/.test(bare)?Number(bare):NaN
  })
  if(!values.every(Number.isFinite))return
  const matches=values.map((x,i)=>Math.abs(x-v)<=Math.max(1,Math.abs(v))*tol?'ABCD'[i]:'').join('')
  if(matches.length!==1)return
  key=matches
 }
 return {key,source:'Formula calculation',why:reason+' → '+Number(v.toFixed(6))+' '+unit+'. Check units and rounding.'}
}
