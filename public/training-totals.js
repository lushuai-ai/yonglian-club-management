// Imported monthly totals have attendance counts but no individual sign-in lists.
export function totals(rows){
  const sum=key=>rows.reduce((n,r)=>n+(r[key]??0),0)
  return {sessions:sum('sessions'),hours:sum('hours'),attendances:sum('attendances'),
    people:rows.some(r=>!r.memberIds)?null:new Set(rows.flatMap(r=>r.memberIds)).size,
    cost:rows.some(r=>r.cost!=null)?sum('cost'):null,missing:rows.filter(r=>r.cost==null).length}
}
