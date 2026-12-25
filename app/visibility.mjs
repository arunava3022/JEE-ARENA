export function studentCanSee(test,target,groups,rows){
 if(test.live<=0||target&&target!==test.id)return false
 if(test.batch)return groups.some(g=>g.code===test.batch)
 return target===test.id||!!test.listed||rows.some(r=>r.pid===test.id&&r.mine)
}
