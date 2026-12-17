'use strict'
const {year}=require('./store')
const {published,belongs}=require('./member-activities')
const achievements=require('./achievements')

const inYear=date=>date?.startsWith(year+'-')
const recentFirst=(a,b)=>b.date.localeCompare(a.date)

// The same per-person evidence feeds the club roster, member dashboard and review.
// Membership alone, monthly totals and estimated headcounts never imply attendance.
function profiles(s,{memberships,clubId,orders=s.orders(),sessions,attendance,history,honors}){
  const scoped=ids=>!clubId||ids.includes(clubId)
  const people=new Map()
  for(const m of memberships){
    if(clubId&&m.club_id!==clubId||people.has(m.person_id))continue
    people.set(m.person_id,{activities:new Map(),trainings:new Map(),honors:[]})
  }
  const events=new Map()
  for(const e of [...orders,...s.showcase]){
    const clubIds=e.club_ids||[e.clubId]
    if(!published(e)||!inYear(e.date)||!scoped(clubIds))continue
    events.set(e.id,{id:e.id,title:e.name,date:e.date,clubIds,sample:e.isSample?e:null})
  }
  const archived=new Map()
  for(const a of history||[...s.seed.activity,...require('./activity-archive').list(s)]){
    if(a.status!=='已归档'||!scoped(a.club_ids))continue
    archived.set(a.id,a)
  }
  function record(person,kind,item,flag){
    const entries=people.get(person)?.[kind]
    if(!entries||!item)return
    const {id,title,date,clubIds}=item
    if(!entries.has(id))entries.set(id,{id,title,date,clubIds,...(item.slot?{slot:item.slot}:{}),registered:false,attended:false})
    entries.get(id)[flag]=true
  }
  for(const r of s.all("SELECT person,oid,trial FROM registrations WHERE status='已报名'")){
    const e=events.get(r.oid)
    // Old showcase fillers outside the club are not voluntary trial signups.
    if(e?.sample&&!r.trial&&!belongs(s,r.person,e.sample,memberships))continue
    record(r.person,'activities',e,'registered')
  }
  for(const r of (attendance||require('./attendance').info(s,'M004')).records){
    if(r.kind==='activity'&&r.valid&&people.get(r.person)?.activities.has(r.id)){
      record(r.person,'activities',events.get(r.id),'attended')
    }
  }
  const lessons=new Map()
  for(const t of sessions||require('./training').info(s).trainingHub.sessions){
    if(t.cancelledAt||!inYear(t.date)||!scoped([t.clubId]))continue
    const item={id:t.id,title:t.title,date:t.date,slot:t.slot||t.time,clubIds:[t.clubId]}
    lessons.set(t.id,item)
    for(const sign of t.signs){
      if(sign.type==='member'&&sign.byRole!=='M002')record(sign.person,'trainings',item,'attended')
    }
  }
  for(const r of s.all('SELECT person,sessionId FROM training_registrations')){
    record(r.person,'trainings',lessons.get(r.sessionId),'registered')
  }

  // For archived events, the leader can confirm participants when filing an
  // award. Their participation does not create a signup or change their score.
  for(const h of honors||[...achievements.list(s).honors,...achievements.importedHonors(s.seed)]){
    const a=archived.get(h.activity_id)
    if(!scoped(h.club_ids||[]))continue
    if(a?.year===year){
      for(const person of h.participant_ids||[]){
        record(person,'activities',{id:a.id,title:a.name,date:a.start_date||a.date_raw||String(year),clubIds:a.club_ids},'attended')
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

module.exports={profiles}
