'use strict'
const directory=require('./directory')
const {published}=require('./member-activities')
const {dateCN}=require('./store')

function check(ok,message,status=400){
  if(!ok)throw Object.assign(Error(message),{status})
}
function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS training_registrations(
    sessionId INTEGER NOT NULL, person TEXT NOT NULL, registeredAt TEXT NOT NULL,
    PRIMARY KEY(sessionId,person))`)
}
function reset(s){
  s.run('DELETE FROM training_registrations')
}

// Check-in without a reservation counts as one registration for participants.
// A leader's own staff check-in belongs to the roll, not the signup list.
function trainingEntries(s,id){
  return s.all(`SELECT sessionId,person,MIN(at) AS firstAt,MAX(attended) AS attended FROM (
    SELECT sessionId,person,registeredAt AS at,0 AS attended FROM training_registrations
    UNION ALL
    SELECT sessionId,person,signedAt,1 FROM training_sign WHERE type='member' AND byRole<>'M002'
  ) WHERE ? IS NULL OR sessionId=? GROUP BY sessionId,person ORDER BY sessionId,firstAt,person`,id,id)
}
function canView(s,role,personId,kind,item){
  if(role==='M004')return true
  if(role==='M002')return directory.managedClub(s,role).id===item.clubId
  if(role!=='M001'||!personId)return false
  if(kind==='event'&&!published(item))return false
  if(item.coachId){
    if(item.coachId==='M003')return personId==='M003'
    return !!s.one('SELECT 1 FROM coach_accounts WHERE coachId=? AND memberId=?',item.coachId,personId)
  }
  // Only legacy events and trial fixtures can inherit the club's default coach.
  if(kind==='training'||item.teachingUnit||Object.hasOwn(item,'coachId'))return false
  return s.seed.role_assignment.some(r=>r.role==='教练'&&r.person_id===personId&&r.club_id===item.clubId)
}
function attach(s,{role,personId,events=[],sessions=[]}){
  for(const e of events)e.canViewRoster=canView(s,role,personId,'event',e)
  if(!sessions.length)return
  const groups=new Map()
  for(const r of trainingEntries(s,null)){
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
function trainingRows(s,id){
  const names=new Map(directory.roster(s).people.map(p=>[p.id,p.name]))
  return trainingEntries(s,id).map(r=>({
    id:r.person,name:names.get(r.person)||r.person,status:'已报名',attended:!!r.attended,trial:false
  }))
}
function eventRows(s,event){
  // An activity marked absent by a manager keeps its original check-in stamp
  // but is excluded from attendance. Trial samples have only a local stamp.
  const records=event.isSample?
    s.all("SELECT person FROM attendance_mark WHERE kind='activity' AND target=?",event.id):
    s.all('SELECT person FROM member_attendance WHERE oid=?',event.id)
  const signed=new Set(records.map(r=>r.person))
  return s.signups(event.id).map(r=>({
    id:r.id,name:r.name,status:r.status,trial:!!r.trial,attended:r.status==='已报名'&&signed.has(r.id)
  }))
}
function view(s,kind,item){
  const rows=kind==='training'?trainingRows(s,item.id):eventRows(s,item)
  const waiting=rows.filter(r=>r.status==='候补').length
  return {kind,id:item.id,title:kind==='training'?item.title:item.name,date:item.date,
    clubName:s.seed.club.find(c=>c.id===item.clubId)?.name||item.clubId,
    registered:rows.length-waiting,waiting,attended:rows.filter(r=>r.attended).length,rows}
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
  check(item.roster.includes(personId),'仅本俱乐部会员可报名训练',403)
  check(item.notified&&!item.completed,'训练未通知或已结束',409)
  const signed=item.signs.some(r=>r.type==='member'&&r.person===personId)
  const registered=action==='roster.signup'
  if(registered){
    if(!signed)s.run('INSERT OR IGNORE INTO training_registrations VALUES(?,?,?)',id,personId,dateCN())
  }else{
    check(!signed,'已签到的训练不能取消报名',409)
    s.run('DELETE FROM training_registrations WHERE sessionId=? AND person=?',id,personId)
  }
  return {registered,signupCount:trainingEntries(s,id).length}
}
module.exports={init,reset,attach,act}
