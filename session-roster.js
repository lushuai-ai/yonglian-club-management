'use strict'
const directory=require('./directory')
const {belongs}=require('./member-activities')
const {dateCN}=require('./store')

function check(ok,message,status=400){
  if(!ok)throw Object.assign(Error(message),{status})
}
function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS training_registrations(
    sessionId INTEGER NOT NULL, person TEXT NOT NULL, registeredAt TEXT NOT NULL,
    PRIMARY KEY(sessionId,person))`)
  // Preserve the original signup type even if the visitor joins later.
  if(!s.all('PRAGMA table_info(training_registrations)').some(c=>c.name==='trial')){
    s.db.exec('ALTER TABLE training_registrations ADD COLUMN trial INTEGER')
  }
}
function reset(s){
  s.run('DELETE FROM training_registrations')
}

function trainingRegistered(s,id,person){
  return !!s.one('SELECT 1 FROM training_registrations WHERE sessionId=? AND person=?',id,person)
}
function canView(s,role,personId,kind,item){
  if(role==='M004')return true
  if(role==='M002')return directory.managedClub(s,role).id===item.clubId
  if(kind!=='training'||role!=='M001'||!personId||!item.coachId)return false
  if(item.coachId==='M003')return personId==='M003'
  return !!s.one('SELECT 1 FROM coach_accounts WHERE coachId=? AND memberId=?',item.coachId,personId)
}
function attach(s,{role,personId,events=[],sessions=[]}){
  for(const e of events)e.canViewRoster=canView(s,role,personId,'event',e)
  if(!sessions.length)return
  const groups=new Map()
  for(const r of s.all('SELECT sessionId,person FROM training_registrations')){
    if(!groups.has(r.sessionId))groups.set(r.sessionId,new Set())
    groups.get(r.sessionId).add(r.person)
  }
  for(const t of sessions){
    const group=groups.get(t.id)
    t.canViewRoster=canView(s,role,personId,'training',t)
    t.signupCount=group?.size||0
    t.registered=role==='M001'&&!!group?.has(personId)
  }
}
function trainingRows(s,{id,roster}){
  const members=new Set(roster)
  const phones=directory.registrationPhones(s)
  const names=new Map(directory.roster(s).people.map(p=>[p.id,p.name]))
  // Keep manual and historical attendance visible without inventing a signup.
  const rows=s.all(`SELECT person,MAX(registered) AS registered,MAX(attended) AS attended FROM (
    SELECT person,registeredAt AS at,1 AS registered,0 AS attended FROM training_registrations WHERE sessionId=?
    UNION ALL
    SELECT person,signedAt,0,1 FROM training_sign WHERE sessionId=? AND type='member' AND byRole<>'M002'
  ) GROUP BY person ORDER BY MIN(at),person`,id,id)
  return rows.map(r=>({
    id:r.person,name:names.get(r.person)||r.person,status:r.registered?'已报名':'未报名',attended:!!r.attended,trial:false,
    outsideClub:!!r.registered&&!members.has(r.person),phone:r.registered?phones.get(r.person)||'':''
  }))
}
// The signup source (trial) can predate joining the club. Check membership
// on the event date for both the roster dialog and the staff detail pages.
function eventSignups(s,event,memberships=directory.roster(s).memberships,phones=directory.registrationPhones(s)){
  return s.signups(event.id).map(r=>({...r,outsideClub:!belongs(s,r.id,event,memberships),phone:phones.get(r.id)||''}))
}
function eventRows(s,event){
  // An activity marked absent by a manager keeps its original check-in stamp
  // but is excluded from attendance. Trial samples have only a local stamp.
  const records=event.isSample?
    s.all("SELECT person FROM attendance_mark WHERE kind='activity' AND target=?",event.id):
    s.all('SELECT person FROM member_attendance WHERE oid=?',event.id)
  const signed=new Set(records.map(r=>r.person))
  return eventSignups(s,event).map(r=>({
    ...r,trial:!!r.trial,attended:r.status==='已报名'&&signed.has(r.id)
  }))
}
function view(s,kind,item){
  const rows=kind==='training'?trainingRows(s,item):eventRows(s,item)
  const waiting=rows.filter(r=>r.status==='候补').length
  return {kind,id:item.id,title:kind==='training'?item.title:item.name,date:item.date,
    clubName:s.seed.club.find(c=>c.id===item.clubId)?.name||item.clubId,
    outsideCount:rows.filter(r=>r.outsideClub).length,
    ...(kind==='training'?{slot:item.slot,allowTrial:item.notified&&!item.completed?item.allowTrial:null}:{}),
    registered:rows.filter(r=>r.status==='已报名').length,waiting,attended:rows.filter(r=>r.attended).length,rows}
}
function act(s,input,personId=input.role){
  const {action,role,kind,id}=input
  check(role==='M001'||role==='M002'||role==='M004','请选择有效身份',403)
  check(kind==='event'?typeof id==='string'&&id.length>0:
    kind==='training'&&Number.isSafeInteger(id)&&id>0,'请选择有效的场次')
  const hub=kind==='training'&&require('./training').info(s).trainingHub
  if(hub)check(!hub.cancelled.some(t=>t.id===id),'本场训练已取消',409)
  const item=kind==='event'?s.getOrder(id):hub.sessions.find(t=>t.id===id)
  check(item,'未找到对应场次',404)
  if(action==='roster.view'){
    check(canView(s,role,personId,kind,item),'当前身份无权查看本场报名名单',403)
    return view(s,kind,item)
  }
  check(kind==='training'&&['roster.signup','roster.cancel'].includes(action),'无效的训练报名操作')
  check(role==='M001'&&personId===(input.demoMember??role)&&
    !['person','personId','member','memberId'].some(k=>Object.hasOwn(input,k)),'请使用本人会员身份操作',403)
  const registered=action==='roster.signup'
  if(!item.roster.includes(personId)){
    // Closing a public session never invalidates an existing registration.
    check(registered?item.allowTrial&&input.trial===true:trainingRegistered(s,id,personId),
      '本场训练未开放跨队体验',403)
  }
  check(item.notified&&!item.completed,'训练未通知或已结束',409)
  const signed=item.signs.some(r=>r.type==='member'&&r.person===personId)
  if(registered){
    if(signed)check(trainingRegistered(s,id,personId),'已签到的训练不能补报名',409)
    else s.run('INSERT OR IGNORE INTO training_registrations(sessionId,person,registeredAt,trial) VALUES(?,?,?,?)',
      id,personId,dateCN(),Number(!item.roster.includes(personId)))
  }else{
    check(!signed,'已签到的训练不能取消报名',409)
    s.run('DELETE FROM training_registrations WHERE sessionId=? AND person=?',id,personId)
  }
  return {registered,signupCount:s.one('SELECT COUNT(*) AS n FROM training_registrations WHERE sessionId=?',id).n}
}
module.exports={init,reset,attach,act,trainingRegistered,eventSignups}
