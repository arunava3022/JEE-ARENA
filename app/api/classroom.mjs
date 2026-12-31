export const validGrant = "g.revision=c.revision and g.expires_at>now()"
export function classroom(sql,u) {
 const mine=()=>sql('select code,label from teacher_classes where uid=?',u).first()
 const grants=async()=> (await sql(`select c.uid,c.code,c.label from teacher_classes c join class_students g on g.teacher=c.uid where g.student=? and ${validGrant}`,u).all()).results
 const byPaper=pid=>sql(`select c.code,c.label from arena_settings k join teacher_classes c on c.uid=k.value->>'uid'
   join papers p on p.id=? and p.live>0 where k.id='paper-key:'||p.id`,pid).first()
 const allows=async pid=>!!await sql(`select 1 from arena_settings k join teacher_classes c on c.uid=k.value->>'uid'
   join class_students g on g.teacher=c.uid where k.id='paper-key:'||? and g.student=? and ${validGrant}`,pid,u).first()
 async function change(label,password){
   if(!valid(password))return {error:'Choose at least 8 characters, up to 64 bytes.'}
   if(await sql('select 1 from teacher_accounts where uid=? and password_hash=crypt(?,password_hash)',u,password).first())
     return {error:'Choose a student password different from your teacher password.'}
   const code=crypto.randomUUID().replaceAll('-','').slice(0,10).toUpperCase()
   return sql(`insert into teacher_classes(uid,code,label,password_hash) values(?,?,?,crypt(?,gen_salt('bf',10)))
     on conflict(uid) do update set password_hash=excluded.password_hash,revision=teacher_classes.revision+1
     returning code,label`,u,code,label,password).first()
 }
 function valid(pass){
   return typeof pass==='string'&&pass.trim().length>=8&&new TextEncoder().encode(pass).length<=64&&!pass.includes('\0')&&!/^(jee-)?[a-f0-9]{40}$/i.test(pass.replace(/[- ]/g,'').replace(/^jee/i,''))
 }
 async function unlock(code,password){
   const denied={error:'Check the classroom code and student password.'}
   if(!/^[A-F0-9]{10}$/.test(code)||!valid(password))return denied
   // Count attempts before running bcrypt, including concurrent attempts.
   const slot=await sql(`insert into class_students(teacher,student,failures,retry_after)
     select uid,?,1,now()+interval '2 minutes' from teacher_classes where code=?
     on conflict(teacher,student) do update set
       failures=case when class_students.retry_after>now() then class_students.failures+1 else 1 end,
       retry_after=case when class_students.retry_after>now() then class_students.retry_after else now()+interval '2 minutes' end
     where class_students.failures<6 or class_students.retry_after<=now()
     returning teacher`,u,code).first()
   if(!slot)return {error:'Check your classroom code. After six tries, wait two minutes.'}
   const grant=await sql(`update class_students g set revision=c.revision,expires_at=now()+interval '8 hours',failures=0,retry_after=null
     from teacher_classes c where c.uid=g.teacher and g.teacher=? and g.student=?
     and c.password_hash=crypt(?,c.password_hash) returning c.code`,slot.teacher,u,password).first()
   return grant||denied
 }
 return {mine,grants,allows,change,unlock,byPaper}
}
