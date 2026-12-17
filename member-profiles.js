'use strict'
const {year,dateCN}=require('./store')
const {published,belongs}=require('./member-activities')
const achievements=require('./achievements')
const {evidence}=require('./member-evidence')
const {portraitMetrics}=require('./public/portrait-metrics.js')
const {isPastEvent,trainingSchedule}=require('./public/leader-schedule.js')

const inYear=date=>date?.startsWith(year+'-')
const recentFirst=(a,b)=>b.date.localeCompare(a.date)

// The same per-person evidence feeds the club roster, member dashboard and review.
// Membership alone, monthly totals and estimated headcounts never imply attendance.
function participation(s,{memberships,clubId,orders=s.orders(),samples=s.showcase.map(e=>s.getOrder(e.id)),sessions,attendance,history,honors}){
  const scoped=ids=>!clubId||ids.includes(clubId)
  const people=new Map()
  for(const m of memberships){
    if(clubId&&m.club_id!==clubId||people.has(m.person_id))continue
    people.set(m.person_id,{activities:new Map(),trainings:new Map(),honors:[]})
  }
  const events=new Map()
  for(const e of [...orders,...samples]){
    const clubIds=e.club_ids||[e.clubId]
    if(!published(e)||!inYear(e.date)||!scoped(clubIds))continue
    events.set(e.id,{id:e.id,title:e.name,date:e.date,clubIds,ended:isPastEvent(e),sample:e.isSample?e:null})
  }
  const archived=new Map()
  for(const a of history||[...s.seed.activity,...require('./activity-archive').list(s)]){
    if(a.status!=='已归档'||!scoped(a.club_ids))continue
    archived.set(a.id,a)
  }
  function record(person,kind,item,flag,at,trial){
    const entries=people.get(person)?.[kind]
    if(!entries||!item)return
    const {id,title,date,clubIds}=item
    if(!entries.has(id))entries.set(id,{id,title,date,clubIds,...(item.slot?{slot:item.slot}:{}),
      registered:false,attended:false,ended:!!item.ended,trial:false})
    const row=entries.get(id)
    row[flag]=true
    if(at)row[flag+'At']=at.slice(0,10)
    if(trial)row.trial=true
  }
  for(const r of s.all("SELECT person,oid,trial,registeredAt FROM registrations WHERE status='已报名'")){
    const e=events.get(r.oid)
    // Old showcase fillers outside the club are not voluntary trial signups.
    if(e?.sample&&!r.trial&&!belongs(s,r.person,e.sample,memberships))continue
    record(r.person,'activities',e,'registered',r.registeredAt,r.trial)
  }
  for(const r of (attendance||require('./attendance').info(s,'M004')).records){
    if(r.kind==='activity'&&r.valid&&people.get(r.person)?.activities.has(r.id)){
      record(r.person,'activities',events.get(r.id),'attended',r.at||r.date)
    }
  }
  const lessons=new Map()
  const finished=new Set(trainingSchedule(sessions).past)
  for(const t of sessions){
    if(t.cancelledAt||!inYear(t.date)||!scoped([t.clubId]))continue
    const item={id:t.id,title:t.title,date:t.date,slot:t.slot||t.time,clubIds:[t.clubId],ended:finished.has(t),roster:t.roster}
    lessons.set(t.id,item)
    for(const sign of t.signs){
      if(sign.type==='member'&&sign.byRole!=='M002')record(sign.person,'trainings',item,'attended',sign.signedAt||t.date)
    }
  }
  for(const r of s.all('SELECT person,sessionId,registeredAt,trial FROM training_registrations')){
    const t=lessons.get(r.sessionId)
    if(t)record(r.person,'trainings',t,'registered',r.registeredAt,r.trial??(t.roster&&!t.roster.includes(r.person)))
  }

  // For archived events, the leader can confirm participants when filing an
  // award. Their participation does not create a signup or change their score.
  for(const h of honors||[...achievements.list(s).honors,...achievements.importedHonors(s.seed)]){
    const a=archived.get(h.activity_id)
    if(!scoped(h.club_ids||[]))continue
    if(a?.year===year){
      for(const person of h.participant_ids||[]){
        record(person,'activities',{id:a.id,title:a.name,date:a.start_date||a.date_raw||String(year),clubIds:a.club_ids,ended:true},
          'attended',a.end_date||a.start_date)
      }
    }
    if(!inYear(h.date))continue
    const personal=!!h.recipient_ids?.length
    const event=events.get(h.activity_id)
    const recipients=personal?h.recipient_ids:h.participant_ids||
      (event?[...people.keys()].filter(id=>people.get(id).activities.get(event.id)?.attended):[])
    for(const id of new Set(recipients)){
      people.get(id)?.honors.push({id:h.id,name:h.name,date:h.date,level:h.level,issuer:h.issuer,
        activityId:h.activity_id,activityName:event?.title||a?.name||'',clubIds:h.club_ids||[],personal})
    }
  }
  const sorted=entries=>[...entries.values()].sort(recentFirst)
  return Object.fromEntries([...people].map(([id,p])=>[id,{
    activities:sorted(p.activities),trainings:sorted(p.trainings),honors:p.honors.sort(recentFirst)
  }]))
}

function affiliations(s,memberships){
  const organizations=new Map(s.seed.organization.map(o=>[o.id,o.name]))
  const clubs=new Map(s.seed.club.map(c=>[c.id,{id:c.id,name:c.name,organization:organizations.get(c.org_id)||''}]))
  const byPerson=new Map()
  for(const {person_id,club_id,join_date} of memberships){
    if(!byPerson.has(person_id))byPerson.set(person_id,new Map())
    const items=byPerson.get(person_id)
    const previous=items.get(club_id)
    if(!previous||join_date&&(!previous.joinedAt||join_date<previous.joinedAt)){
      items.set(club_id,{...clubs.get(club_id),joinedAt:join_date||null})
    }
  }
  return byPerson
}

function profiles(s,context={}){
  const {people,memberships}=context.people&&context.memberships?context:{...require('./directory').roster(s),...context}
  const {sessions,coaches}=context.sessions&&context.coaches?context:{...require('./training').info(s).trainingHub,...context}
  const certificates=context.certificates||require('./certificates').list(s,{role:'M004',people,coaches})
  const records=evidence(s,{people,memberships,coaches,sessions,certificates})
  const results=participation(s,{...context,memberships,sessions})
  const clubs=affiliations(s,memberships)
  const merit=require('./merit')
  const scores=context.scores||merit.board(s,null,{...context,people,memberships,trainingHub:{sessions}})
  const proposals=context.proposals||merit.latest(s)
  const asOf=dateCN().slice(0,10)
  for(const row of scores.rows){
    const p=results[row.id]
    if(!p)continue
    const nomination=proposals.get(row.id)
    const contributions=new Map(row.details.map(r=>[r.kind+'/'+r.id,r.points]))
    for(const item of p.activities)item.points=contributions.get('activity/'+item.id)||0
    for(const item of p.trainings)item.points=contributions.get('training/'+item.id)||0
    Object.assign(p,records.get(row.id),{asOf,affiliations:[...clubs.get(row.id).values()],
      merit:{points:row.points,daily:row.daily,lastDaily:row.details.find(r=>r.kind==='daily')?.date,
        awarded:!!row.award,status:nomination?.status,clubId:nomination?.clubId}})
    Object.assign(p,portraitMetrics(p,context.clubId))
    if(context.clubId){
      p.roleLinks=p.roleLinks.filter(role=>role.clubIds.includes(context.clubId))
      p.merit={points:p.points,...(nomination?.clubId===context.clubId?
        {awarded:!!row.award,status:nomination.status,clubId:context.clubId}:{})}
    }
  }
  return results
}

module.exports={profiles,participation}
