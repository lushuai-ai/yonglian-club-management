'use strict'
const {dateCN,year,C,cents} = require('./store')
const directory=require('./directory')
const {published,publicEvent,belongs,openForTrial}=require('./member-activities')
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
  if(role!=null&&!Object.hasOwn(roles,role))throw Object.assign(Error('请选择有效的演示身份'),{status:403})
  const restricted=role==='M001'
  const managedClubId=role==='M002'?directory.managedClub(s,role).id:null
  const {people,memberships,imported}=directory.roster(s)
  const personId=directory.demoPerson(s,role,requestedMember,{memberships})
  const clubJoin=require('./club-join').info(s,role,personId)
  const visibleToMember=e=>managedClubId?e.clubId===managedClubId||e.club_ids?.includes(managedClubId):!restricted||belongs(s,personId,e,memberships)
  const trials=role==='M001'?new Map(s.all('SELECT oid,status FROM registrations WHERE person=? AND trial=1',personId).map(r=>[r.oid,r.status])):new Map()
  const allOrders=s.orders().map(o=>({...o,clubName:seed.club.find(c=>c.id===o.clubId)?.name}))
  // Keep the regular club feed and archives scoped to membership. A trial participant
  // retains their own event after it ends for attendance, points and review.
  const orders=allOrders.filter(o=>managedClubId?visibleToMember(o):!restricted||published(o)&&(visibleToMember(o)||o.status!=='报名中'&&trials.get(o.id)==='已报名'))
  const extra=require('./achievements').list(s)
  const honors=[...extra.honors,...seed.honor.filter(r=>r.date?.startsWith(year+'-'))]
  const publicity=[...extra.publicity,...seed.publicity.filter(r=>r.date?.startsWith(year+'-'))]
  const archiveItem=a=>({
    id:a.id,name:a.name,date_raw:a.start_date||a.date_raw,club_ids:a.club_ids,level:a.level,activity_type:a.activity_type,
    start_date:a.start_date,end_date:a.end_date,organizer:a.organizer,participant_count:a.participant_count,
    performer_count:a.performer_count,status:a.status,review_note:a.review_note,
    ...(managedClubId?{year:a.year,数据来源:a.数据来源,actual:cents(a.actual_cost)}:{}),
    ...(!restricted?{budget:cents(a.budget)}:{}),source_sheet:a.source_sheet,source_row:a.source_row
  })
  const archives=seed.activity.filter(a=>a.year===year && a.数据来源==='台账导入').map(archiveItem)
  // A club's review spans all years, including jointly hosted events. Keep the
  // dashboard's current-year counts and the member archive independent.
  const visibleArchives=managedClubId
    ?seed.activity.filter(a=>a.status==='已归档' && visibleToMember(a)).map(archiveItem)
    :archives.filter(visibleToMember)
  const visibleHonors=managedClubId?[...extra.honors,...seed.honor].filter(visibleToMember):honors
  const histories=restricted?[]:directory.histories(s,orders).filter(h=>!managedClubId||h.clubId===managedClubId)
  const history=histories.find(h=>h.id==='ACT-DEMO-001')
  const prices=restricted?[]:managedClubId?directory.proposalPrices(s):directory.prices(s)
  const {training,coach,trainingHub,rows:completed}=require('./training').info(s)
  for(const c of trainingHub.coaches){
    c.linked=!!c.memberId||c.id==='M003'
    if(role!=='M004')delete c.memberId
  }
  const samples=s.showcase.map(e=>({...e}))
  const allEvents=[...allOrders,...samples]
  require('./session-roster').attach(s,{role,personId,events:allEvents,sessions:trainingHub.sessions})
  const coachSessions=restricted?[
    ...allEvents.filter(e=>e.canViewRoster).map(e=>({kind:'event',id:e.id,title:e.name,date:e.date,time:e.startTime||e.time,clubId:e.clubId,canViewRoster:true})),
    ...trainingHub.sessions.filter(t=>t.canViewRoster).map(t=>({kind:'training',id:t.id,title:t.title,date:t.date,time:t.slot,clubId:t.clubId,canViewRoster:true}))
  ]:[]
  const historical=trainingHub.history
  if(managedClubId){
    trainingHub.busy=trainingHub.sessions.map(({date,slot,clubId,coachId})=>({date,slot,clubId,coachId}))
    trainingHub.sessions=trainingHub.sessions.filter(t=>t.clubId===managedClubId)
    trainingHub.cancelled=trainingHub.cancelled.filter(t=>t.clubId===managedClubId)
    trainingHub.requests=trainingHub.requests.filter(t=>t.clubId===managedClubId)
    // Leaders only need the people assigned to this club's events and schedules.
    const assigned=new Set([...orders.filter(published),...trainingHub.sessions,...trainingHub.requests]
      .map(item=>item.coachId).filter(Boolean))
    trainingHub.coaches=trainingHub.coaches.filter(c=>assigned.has(c.id))
    trainingHub.rows=trainingHub.rows.filter(t=>t.club_id===managedClubId)
    trainingHub.history=trainingHub.history.filter(t=>t.club_id===managedClubId)
    trainingHub.statements=[]
  }
  const leisure=require('./leisure').info(s)
  if(role==='M002')leisure.reservations=leisure.reservations.filter(r=>r.member===role)
  if(restricted){
    const visible=new Set(orders.map(o=>o.id))
    trainingHub.requests=[]
    trainingHub.sessions=trainingHub.sessions.filter(t=>t.notified&&t.roster.includes(personId))
    const notices=new Map(s.all('SELECT sessionId,readAt FROM training_cancellation_notices WHERE person=?',personId)
      .map(r=>[r.sessionId,r.readAt]))
    trainingHub.cancelled=trainingHub.cancelled.filter(t=>t.notified&&notices.has(t.id))
      .map(t=>({...t,readAt:notices.get(t.id)}))
    const sessions=new Set(trainingHub.sessions.map(t=>t.id))
    trainingHub.rows=trainingHub.rows.filter(r=>sessions.has(r.sessionId)).map(({memberIds,...r})=>r)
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
  if(managedClubId){
    attendance.records=attendance.records.filter(r=>r.clubId===managedClubId)
    for(const k of Object.keys(attendance.counts))attendance.counts[k]=attendance.records.filter(r=>r.valid&&r.kind===k).length
  }
  const checked=new Set(attendance.records.filter(r=>r.kind==='activity'&&r.valid).map(r=>r.id+'/'+r.person))
  const withSignups=o=>{
    const e={...o,signups:s.signups(o.id)}
    if(!restricted){
      for(const entry of e.signups)if(checked.has(e.id+'/'+entry.id))entry.attended=true
      return e
    }
    const safe=publicEvent(e,personId)
    if(e.canViewRoster)safe.canViewRoster=true
    if(role==='M001')safe.checkedIn=checked.has(e.id+'/'+personId)
    return safe
  }
  const eventDetails=o=>{
    if(!published(o)){
      // Older drafts could carry a proposed coach before the approval decision.
      delete o.coachId
      delete o.coachName
      delete o.teachingUnit
    }
    const logs=s.all('SELECT at,actor,action,note FROM log WHERE oid=? ORDER BY seq',o.id)
    const publisher=logs.find(log=>log.action==='提交申请')?.actor
    const publishedAt=logs.find(log=>log.action==='审批通过并发布')?.at
    return withSignups({...o,logs,publisher,publishedAt})
  }
  const events=orders.map(eventDetails)
  if(role==='M002'||role==='M004'){
    require('./coach-proof').attach(s,events,trainingHub.sessions)
    const legacyProof=trainingHub.sessions.find(t=>t.id===1)?.coachProof
    if(legacyProof)training.coachProof=legacyProof
  }
  const showcase=samples.filter(visibleToMember).map(withSignups)
  const now=dateCN().slice(0,16).replace(' ','T')
  const otherActivities=role==='M001'?allEvents
    .filter(e=>openForTrial(e)&&!visibleToMember(e)&&(trials.has(e.id)||!e.deadline||e.deadline>=now))
    .map(e=>{
      const item=e.isSample?withSignups(e):eventDetails(e)
      item.outsideClub=true
      // Old demo cohorts contain placeholder IDs. They do not count as voluntary trials.
      if(e.isSample&&!trials.has(e.id))item.signups=item.signups.map(({status})=>({status}))
      return item
    }):[]
  let merit
  if(role==='M001'){
    const {year,rules,rows}=require('./merit').board(s,personId,{people,memberships,orders,honors,trainingHub})
    merit={year,rules,...rows[0]}
  }
  const legacy=role==='M001'?trainingHub.sessions.find(t=>t.id===1)||null:training
  const profiles=require('./club-profile').list(s)
  return {roles,personId,people,memberships,imported,clubs:clubs.map(c=>({...c,profile:profiles.get(c.id)})),
    ...(role==='M001'?{coachProfile:require('./coach-profile').read(s,personId),coachProvider:require('./ai-coach').provider(s)}:{}),
    managedClubId,coachSessions,clubJoin,training:legacy,coach,trainingHub,leisure,merit,attendance,
    honors:visibleHonors,publicity,archives:visibleArchives,history,histories,prices,events,otherActivities,
    showcase,sample:showcase.find(e=>e.id===sample.id),daily:!!s.one('SELECT 1 FROM daily WHERE person=? AND date=?',role==='M001'?personId:'M001',dateCN().slice(0,10)),stats:stats(false),official:stats(true)}
}
module.exports={balance,snapshot}
