'use strict'
const {dateCN,year,C,cents} = require('./store')
const directory=require('./directory')
const achievements=require('./achievements')
const archive=require('./activity-archive')
const {currentEvent,isPastEvent}=require('./public/leader-schedule.js')
const {published,publicEvent,belongs,openForTrial}=require('./member-activities')
const sum=(rows,key)=>rows.reduce((a,r)=>a+(r[key]||0),0)
const distinct=rows=>new Set(rows.map(r=>r.person_id)).size
// The confirmed 2026 total includes clubs whose names have not been supplied.
// Keep member, budget and training rows tied to real directory IDs only.
const confirmedClubCount=33
// Unfinished settlements from the former two-step process still reserve their
// budget. Keep the original amounts, files and log until an administrator settles.
const orderStatus=status=>['结算待审','结算退回'].includes(status)?'待结算':status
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
// A visitor can see the public schedule and their own participation only.
function trialTraining(t,seriesKeys) {
  const {id,clubId,title,course,coachId,teachingUnit,date,time,slot,hours,location,notified,completed,
    allowTrial,registered,signupCount,canViewRoster,member,signs,recurring,frequency}=t
  // The internal series number is the first session ID, which may be private.
  const series=seriesKeys.get(t.series)??null
  return {id,clubId,title,course,coachId,teachingUnit,date,time,slot,hours,location,notified,completed,
    allowTrial,registered,signupCount,canViewRoster,member,signs,roster:[],outsideClub:true,series,recurring,frequency}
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
  // Ignore obsolete teaching fields on older orders without rewriting the archive.
  const allOrders=s.orders().map(({coachId,coachName,teachingUnit,coachAttended,coachProof,...o})=>
    ({...o,status:orderStatus(o.status),clubName:seed.club.find(c=>c.id===o.clubId)?.name}))
  // Keep the regular club feed and archives scoped to membership. A trial participant
  // retains their own event after it ends for attendance, points and review.
  const orders=allOrders.filter(o=>managedClubId?visibleToMember(o):!restricted||published(o)&&(visibleToMember(o)||o.status!=='报名中'&&trials.get(o.id)==='已报名'))
  const attendance=require('./attendance').info(s,role,personId)
  const extra=achievements.list(s)
  const importedHonors=achievements.importedHonors(seed)
  const yearHonors=importedHonors.filter(r=>r.date?.startsWith(year+'-'))
  const honors=[...extra.honors.filter(r=>r.date.startsWith(year+'-')),...yearHonors]
  const visibleHonors=managedClubId?[...extra.honors,...importedHonors].filter(visibleToMember):
    restricted?achievements.memberHonors(s,personId,[...extra.honors,...yearHonors],attendance):honors
  // An imported link may enrich a historical row. Keep the original ID and count it once.
  const reports=new Map(extra.publicity.map(r=>[r.id,r]))
  const allReports=[...extra.publicity,...seed.publicity.filter(r=>!reports.has(r.id))]
  const inYear=r=>r.date?.startsWith(year+'-')
  const publicity=allReports.filter(inYear)
  const originalReports=seed.publicity.filter(r=>reports.get(r.id)?.数据来源==='演示数据')
  const ledgerReports=publicity.filter(r=>r.数据来源!=='演示数据').length+originalReports.filter(inYear).length
  const closures=new Map(s.all('SELECT * FROM activity_close').map(r=>[r.id,r]))
  const archiveItem=a=>({
    id:a.id,name:a.name,date_raw:a.start_date||a.date_raw,club_ids:a.club_ids,level:a.level,activity_type:a.activity_type,
    start_date:a.start_date,end_date:a.end_date,organizer:a.organizer,participant_count:a.participant_count,
    performer_count:a.performer_count,status:a.status,review_note:a.review_note,
    ...(a.manual?{manual:true,location:a.location,review_note:a.recap}:{}),
    ...(a.manual&&(managedClubId||role==='M004')?{handler:a.handler,implementer:a.implementer,
      serviceUnit:a.serviceUnit,lecturers:a.lecturers,teachingHours:a.teachingHours}:{}),
    ...(managedClubId||role==='M004'?{year:a.year,数据来源:a.数据来源,...achievements.archiveAward(a),...archive.archivePayment(a,closures.get(a.id))}:{}),
    ...(!restricted?{budget:cents(a.budget)}:{}),source_sheet:a.source_sheet,source_row:a.source_row
  })
  const historyRows=[...seed.activity,...archive.list(s)].filter(a=>a.status==='已归档')
  const outreach=managedClubId||role==='M004'?archive.outreach(s,managedClubId):[]
  const archives=historyRows.filter(a=>a.year===year).map(archiveItem)
  // Keep the annual archive scoped to this year. The ledger also supports prior years.
  const visibleArchives=managedClubId
    ?historyRows.filter(visibleToMember).map(archiveItem)
    :archives.filter(visibleToMember)
  if(restricted){
    const linked=new Set(visibleHonors.map(h=>h.activity_id))
    const covered=new Set(allReports.map(r=>r.activity_id))
    for(const a of historyRows){
      if((linked.has(a.id)||covered.has(a.id)&&visibleToMember(a))&&!visibleArchives.some(e=>e.id===a.id))visibleArchives.push(archiveItem(a))
    }
  }
  const histories=restricted?[]:directory.histories(s,orders).filter(h=>!managedClubId||h.clubId===managedClubId)
  const history=histories.find(h=>h.id==='ACT-DEMO-001')
  const {training,coach,trainingHub,rows:completed}=require('./training').info(s)
  const {prices,suppliers}=restricted?{prices:[],suppliers:[]}:directory.catalogue(s,!!managedClubId,trainingHub.coaches)
  const certificates=require('./certificates').list(s,{role,personId,managedClubId,people,coaches:trainingHub.coaches})
  if(role)delete coach.certificates
  for(const c of trainingHub.coaches){
    if(role)delete c.certificates
    c.linked=!!c.memberId||c.id==='M003'
    if(role!=='M004')delete c.memberId
  }
  const samples=s.showcase.map(e=>currentEvent(archive.sampleState({...e},closures.get(e.id))))
  const allEvents=[...allOrders,...samples]
  const roster=require('./session-roster')
  roster.attach(s,{role,personId,events:allEvents,sessions:trainingHub.sessions})
  const coachSessions=restricted?trainingHub.sessions.filter(t=>t.canViewRoster)
    .map(t=>({kind:'training',id:t.id,title:t.title,date:t.date,time:t.slot,clubId:t.clubId,canViewRoster:true})):[]
  const historical=trainingHub.history
  if(managedClubId){
    trainingHub.busy=trainingHub.sessions.map(({date,slot,clubId,coachId})=>({date,slot,clubId,coachId}))
    trainingHub.sessions=trainingHub.sessions.filter(t=>t.clubId===managedClubId)
    trainingHub.cancelled=trainingHub.cancelled.filter(t=>t.clubId===managedClubId)
    trainingHub.requests=trainingHub.requests.filter(t=>t.clubId===managedClubId)
    // The training form only needs the available names and courses, not personnel or pay details.
    trainingHub.availableCoaches=trainingHub.coaches.filter(c=>c.active)
      .map(({id,name,courses,active})=>({id,name,courses,active}))
    const assigned=new Set([...trainingHub.sessions,...trainingHub.requests]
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
    trainingHub.sessions=trainingHub.sessions.filter(t=>t.notified&&
      (t.roster.includes(personId)||t.registered||t.allowTrial&&!t.completed))
    const notices=new Map(s.all('SELECT sessionId,readAt FROM training_cancellation_notices WHERE person=?',personId)
      .map(r=>[r.sessionId,r.readAt]))
    trainingHub.cancelled=trainingHub.cancelled.filter(t=>t.notified&&notices.has(t.id))
      .map(t=>({...t,readAt:notices.get(t.id)}))
    const sessions=new Set(trainingHub.sessions.filter(t=>t.roster.includes(personId)).map(t=>t.id))
    trainingHub.rows=trainingHub.rows.filter(r=>sessions.has(r.sessionId)).map(({memberIds,...r})=>r)
    trainingHub.statements=trainingHub.statements.filter(b=>b.person===role)
    const seriesKeys=new Map(s.all('SELECT series,publicKey FROM training_series_keys').map(r=>[r.series,r.publicKey]))
    trainingHub.sessions=trainingHub.sessions.map(t=>{
      t.roster=t.roster.filter(person=>person===personId)
      t.signs=t.signs.filter(sign=>sign.person===personId)
      t.member=t.signs.some(sign=>sign.type==='member')
      return t.roster.length?t:trialTraining(t,seriesKeys)
    })
    leisure.reservations=[]
    leisure.occupied=leisure.occupied.map(r=>r.kind==='booking'||(r.kind==='event'&&!visible.has(r.id))||(r.kind==='training'&&!sessions.has(r.id))
      ?{venueId:r.venueId,date:r.date,slot:r.slot,kind:r.kind,name:'时段已占用'}:r)
  }
  const allTraining=historical.concat(completed.filter(r=>r.month>6))
  const clubs=seed.club.filter(c=>c.active).map(({id,name})=>({id,name,...balance(s,orders,id),historical:counts(historical.filter(r=>r.club_id===id)),
    members:distinct(memberships.filter(r=>r.club_id===id)),...counts(allTraining.filter(r=>r.club_id===id))}))
  function stats(official) {
    const rows=official?historical:allTraining
    const finished=official?[]:orders.filter(o=>isPastEvent(o))
    const annual=archives.filter(a=>!official||a.数据来源!=='演示数据')
    const empty={limit:null,reserved:null,spent:null,available:null}
    const totals=Object.fromEntries(Object.keys(empty).map(k=>[k,sum(clubs,k)]))
    const choir=clubs.find(c=>c.id===C)
    return {clubs:Math.max(confirmedClubCount,clubs.length),members:official?null:distinct(memberships),memberships:official?null:memberships.length,
      events:annual.length+finished.length,...(official?empty:totals),...counts(rows),
      honors:official?yearHonors.length:honors.length,publicity:official?ledgerReports:publicity.length,
      monthly:Array.from({length:12},(_,i)=>{
        const lines=rows.filter(r=>r.month===i+1)
        return {month:i+1,...(lines.length?counts(lines):{sessions:null,hours:null,attendances:null}),source:lines[0]?.数据来源||'未填'}
      }),
      choir:{...choir,...(official?{...empty,members:null}:{}),...counts(rows.filter(r=>r.club_id===C)),events:annual.filter(a=>a.club_ids.includes(C)).length+finished.filter(e=>e.clubId===C).length}
    }
  }
  if(managedClubId){
    attendance.records=attendance.records.filter(r=>r.clubId===managedClubId)
    for(const k of Object.keys(attendance.counts))attendance.counts[k]=attendance.records.filter(r=>r.valid&&r.kind===k).length
  }
  const checked=new Set(attendance.records.filter(r=>r.kind==='activity'&&r.valid).map(r=>r.id+'/'+r.person))
  const phones=managedClubId||role==='M004'?directory.registrationPhones(s):new Map()
  const withSignups=o=>{
    const e={...o,signups:restricted?s.signups(o.id):roster.eventSignups(s,o,memberships,phones)}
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
    const logs=s.all('SELECT at,actor,action,note FROM log WHERE oid=? ORDER BY seq',o.id)
    const publisher=logs.find(log=>log.action==='提交申请')?.actor
    const publishedAt=logs.find(log=>log.action==='审批通过并发布')?.at
    return withSignups({...o,logs,publisher,publishedAt})
  }
  const events=orders.map(eventDetails)
  if(role==='M002'||role==='M004'){
    require('./coach-proof').attach(s,trainingHub.sessions)
    const legacyProof=trainingHub.sessions.find(t=>t.id===1)?.coachProof
    if(legacyProof)training.coachProof=legacyProof
  }
  const showcase=samples.filter(e=>visibleToMember(e)||restricted&&e.status!=='报名中'&&trials.get(e.id)==='已报名').map(withSignups)
  const recapIds=new Set([...visibleArchives,...events,...showcase].map(e=>e.id))
  const visibleReports=restricted||managedClubId?allReports.filter(r=>recapIds.has(r.activity_id)):publicity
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
  const participation={people,memberships,orders,samples,attendance,sessions:trainingHub.sessions,history:historyRows,
    honors:[...extra.honors,...importedHonors]}
  const legacy=role==='M001'?trainingHub.sessions.find(t=>t.id===1)||null:training
  const profiles=require('./club-profile').list(s)
  return {roles,personId,people,memberships,imported,clubs:clubs.map(c=>({...c,profile:profiles.get(c.id)})),
    ...(role==='M001'?{myPhone:s.one('SELECT phone FROM member_phones WHERE person=?',personId)?.phone||'',
      coachProfile:require('./coach-profile').read(s,personId),coachProvider:require('./ai-coach').provider(s)}:{}),
    managedClubId,coachSessions,clubJoin,training:legacy,coach,trainingHub,leisure,merit,attendance,certificates,
    ...(managedClubId?{nominations:require('./merit').nominations(s,managedClubId,participation)}:{}),
    ...(role==='M004'?{memberProfiles:require('./member-profiles').profiles(s,{...participation,coaches:trainingHub.coaches,certificates}),
      pendingNominations:s.one("SELECT COUNT(*) AS n FROM member_nominations WHERE year=? AND status='待审核'",year).n}:{}),
    ...(role==='M004'?{priorArchives:historyRows.filter(a=>a.year!==year).map(archiveItem),
      otherYearPublicity:allReports.filter(r=>!inYear(r)),originalReports,
      // An award may be issued in a different year from the activity. Keep annual counts by issue date.
      otherYearHonors:[...extra.honors,...importedHonors].filter(h=>h.activity_id&&!h.date?.startsWith(year+'-'))
        .map(({participant_ids,...h})=>h)}:{}),
    honors:visibleHonors,publicity:visibleReports,archives:visibleArchives,outreach,history,histories,prices,suppliers,events,otherActivities,
    showcase,sample:showcase.find(e=>e.id===sample.id),daily:!!s.one('SELECT 1 FROM daily WHERE person=? AND date=?',role==='M001'?personId:'M001',dateCN().slice(0,10)),stats:stats(false),official:stats(true)}
}
module.exports={balance,snapshot,orderStatus}
