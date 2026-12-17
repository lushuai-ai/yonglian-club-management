'use strict'
const {dateCN,year,C,cents} = require('./store')
const directory=require('./directory')
const {published,publicEvent,belongs}=require('./member-activities')
const sum=(rows,key)=>rows.reduce((a,r)=>a+(r[key]||0),0)
const distinct=rows=>new Set(rows.map(r=>r.person_id)).size
const counts=rows=>({sessions:sum(rows,'sessions'),hours:sum(rows,'hours'),attendances:sum(rows,'attendances'),
  cost:rows.some(r=>r.cost!=null)?sum(rows,'cost'):null,costMissing:rows.filter(r=>r.cost==null).length})
function balance(s,orders,club=C) {
  const limit=cents(s.seed.annual_budget.find(b=>b.year===year && b.club_id===club)?.amount)
  const items=orders.filter(o=>(o.clubId||C)===club)
  // The latest state of one order contributes to just one total, even on a retry.
  const reserved=sum(items.filter(e=>!['已驳回','已结算'].includes(e.status)),'budget')
  const spent=sum(items.filter(e=>e.status==='已结算'),'actual')
  return {limit,reserved,spent,available:limit==null?null:limit-reserved-spent}
}
function snapshot(s,role,requestedMember) {
  const {seed,roles,sample}=s
  const restricted=role==='M001'||role==='M003'
  const {people,memberships,imported}=directory.roster(s)
  const personId=directory.demoPerson(s,role,requestedMember,{memberships})
  const visibleToMember=e=>!restricted||belongs(s,personId,e,memberships)
  const orders=s.orders().filter(o=>!restricted||published(o)&&visibleToMember(o)).map(o=>({...o,clubName:seed.club.find(c=>c.id===o.clubId)?.name}))
  const extra=require('./achievements').list(s)
  const honors=[...extra.honors,...seed.honor.filter(r=>r.date?.startsWith(year+'-'))]
  const publicity=[...extra.publicity,...seed.publicity.filter(r=>r.date?.startsWith(year+'-'))]
  const archives=seed.activity.filter(a=>a.year===year && a.数据来源==='台账导入').map(a=>({
    id:a.id,name:a.name,date_raw:a.start_date||a.date_raw,club_ids:a.club_ids,level:a.level,activity_type:a.activity_type,
    start_date:a.start_date,end_date:a.end_date,organizer:a.organizer,participant_count:a.participant_count,
    performer_count:a.performer_count,status:a.status,review_note:a.review_note,
    ...(!restricted?{budget:cents(a.budget)}:{}),source_sheet:a.source_sheet,source_row:a.source_row
  }))
  const histories=restricted?[]:directory.histories(s,orders)
  const history=histories.find(h=>h.id==='ACT-DEMO-001')
  const prices=restricted?[]:directory.prices(s)
  const {training,coach,trainingHub,rows:completed}=require('./training').info(s)
  const historical=trainingHub.history
  const leisure=require('./leisure').info(s)
  if(role==='M002')leisure.reservations=leisure.reservations.filter(r=>r.member===role)
  if(restricted){
    const visible=new Set(orders.map(o=>o.id))
    trainingHub.requests=[]
    trainingHub.sessions=trainingHub.sessions.filter(t=>t.notified&&
      (role==='M003'?t.coachId===role:t.roster.includes(personId)))
    const sessions=new Set(trainingHub.sessions.map(t=>t.id))
    trainingHub.rows=trainingHub.rows.filter(r=>sessions.has(r.sessionId))
    trainingHub.statements=trainingHub.statements.filter(b=>b.person===role)
    for(const t of trainingHub.sessions){
      t.roster=t.roster.filter(person=>person===personId)
      t.signs=t.signs.filter(sign=>sign.person===personId)
      if(role==='M001')t.member=t.signs.some(sign=>sign.type==='member')
    }
    leisure.reservations=[]
    leisure.occupied=leisure.occupied.map(r=>r.kind==='booking'||(r.kind==='event'&&!visible.has(r.id))||(r.kind==='training'&&!sessions.has(r.id))
      ?{venueId:r.venueId,date:r.date,slot:r.slot,kind:r.kind,name:'时段已占用'}:r)
  }
  const allTraining=historical.concat(completed.filter(r=>r.month>6))
  const clubs=seed.club.filter(c=>c.active).map(({id,name})=>({id,name,...balance(s,orders,id),historical:counts(historical.filter(r=>r.club_id===id)),
    members:distinct(memberships.filter(r=>r.club_id===id)),...counts(allTraining.filter(r=>r.club_id===id))}))
  function stats(official) {
    const rows=official?historical:allTraining
    const published=official?[]:orders.filter(o=>!['待审批','已驳回'].includes(o.status))
    const live=published.length
    const empty={limit:null,reserved:null,spent:null,available:null}
    const totals=Object.fromEntries(Object.keys(empty).map(k=>[k,sum(clubs,k)]))
    const choir=clubs.find(c=>c.id===C)
    return {clubs:clubs.length,members:official?null:distinct(memberships),memberships:official?null:memberships.length,
      events:archives.length+live,...(official?empty:totals),...counts(rows),
      honors:honors.length-(official?extra.honors.length:0),publicity:publicity.length-(official?extra.publicity.length:0),
      monthly:Array.from({length:12},(_,i)=>{
        const lines=rows.filter(r=>r.month===i+1)
        return {month:i+1,...(lines.length?counts(lines):{sessions:null,hours:null,attendances:null}),source:lines[0]?.数据来源||'未填'}
      }),
      choir:{...choir,...(official?{...empty,members:null}:{}),...counts(rows.filter(r=>r.club_id===C)),events:archives.filter(a=>a.club_ids.includes(C)).length+published.filter(e=>e.clubId===C).length}
    }
  }
  const attendance=require('./attendance').info(s,role,personId)
  const checked=new Set(attendance.records.filter(r=>r.kind==='activity'&&r.valid).map(r=>r.id+'/'+r.person))
  const withSignups=o=>{
    const e={...o,signups:s.signups(o.id)}
    if(!restricted){
      for(const entry of e.signups)if(checked.has(e.id+'/'+entry.id))entry.attended=true
      return e
    }
    const safe=publicEvent(e,personId)
    if(role==='M001')safe.checkedIn=checked.has(e.id+'/'+personId)
    return safe
  }
  const events=orders.map(o=>{
    const logs=s.all('SELECT at,actor,action,note FROM log WHERE oid=? ORDER BY seq',o.id)
    const publisher=logs.find(log=>log.action==='提交申请')?.actor
    const publishedAt=logs.find(log=>log.action==='审批通过并发布')?.at
    return withSignups({...o,logs,publisher,publishedAt})
  })
  const showcase=s.showcase.filter(visibleToMember).map(withSignups)
  let merit
  if(role==='M001'){
    const {year,rules,rows}=require('./merit').board(s,personId,{people,memberships,orders,honors,trainingHub})
    merit={year,rules,...rows[0]}
  }
  const legacy=role==='M001'?trainingHub.sessions.find(t=>t.id===1)||null:training
  return {roles,personId,people,memberships,imported,clubs,training:legacy,coach,trainingHub,leisure,merit,attendance,
    honors,publicity,archives:archives.filter(visibleToMember),history,histories,prices,events,
    showcase,sample:showcase.find(e=>e.id===sample.id),daily:!!s.one('SELECT 1 FROM daily WHERE person=? AND date=?',role==='M001'?personId:'M001',dateCN().slice(0,10)),stats:stats(false),official:stats(true)}
}
module.exports={balance,snapshot}
