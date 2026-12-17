// Same cutoff as the annual dashboard in state.js. The first half of the
// year is covered by the imported ledger, the second by completed sessions.
export function trainingRecords(hub,{official=false,club='',month=''}={}){
  const rows=official?hub.history:hub.history.concat(hub.rows.filter(r=>r.month>6))
  return rows.filter(r=>(!club||r.club_id===club)&&(!month||r.month===Number(month)))
}

// Imported monthly totals have attendance counts but no individual sign-in lists.
export function totals(rows){
  const sum=key=>rows.reduce((n,r)=>n+(r[key]??0),0)
  return {sessions:sum('sessions'),hours:sum('hours'),attendances:sum('attendances'),
    people:rows.some(r=>!r.memberIds)?null:new Set(rows.flatMap(r=>r.memberIds)).size,
    cost:rows.some(r=>r.cost!=null)?sum('cost'):null,missing:rows.filter(r=>r.cost==null).length}
}
