'use strict'

const {C,dateCN,year}=require('./store')
const member='M001',lead='M002'
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}

// Existing attendance tables remain authoritative for points and payroll.
// This table keeps the original member check-in time and optional map fix,
// including demonstration classes which do not create an activity order.
function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS attendance_mark(
    person TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('daily','activity','training')),
    target TEXT NOT NULL, at TEXT NOT NULL, latitude REAL, longitude REAL, accuracy REAL,
    PRIMARY KEY(person,kind,target))`)
}
function reset(s){
  s.db.exec('DELETE FROM attendance_mark')
}
function signed(s,personId,id){
  return !!s.one("SELECT 1 FROM attendance_mark WHERE person=? AND kind='activity' AND target=?",personId,id)
}

function coordinates(location){
  if(location==null)return [null,null,null]
  const {latitude,longitude,accuracy=null}=location
  check(Number.isFinite(latitude)&&Math.abs(latitude)<=90&&
    Number.isFinite(longitude)&&Math.abs(longitude)<=180&&
    (accuracy==null||Number.isFinite(accuracy)&&accuracy>=0),'定位数据无效，请重新定位或使用场次地点')
  return [latitude,longitude,accuracy]
}

function act(s,input,personId=input.role){
  const {action,role,kind}=input
  check(action==='attendance.sign','未识别的签到操作')
  check((role===member||role===lead&&personId===lead)&&typeof personId==='string'&&personId.length>0&&
    ['person','personId','member','memberId'].every(k=>!Object.hasOwn(input,k)||input[k]===personId),
    '请用本人身份签到',403)
  check((kind==='activity'||kind==='training')&&input.id!=null,'请选择具体的活动或训练场次')
  const at=dateCN()
  let id=input.id,event
  if(kind==='training'){
    if(typeof id==='string'&&/^\d+$/.test(id))id=Number(id)
    check(Number.isSafeInteger(id)&&id>=1,'请选择训练场次')
  }else{
    check(typeof id==='string'&&id.trim().length>0,'请选择活动')
    event=s.getOrder(id)
    check(event?.status==='报名中','活动未发布或已结束',409)
    if(role===lead){
      // Leading an event does not use one of the participants' places.
      require('./directory').requireClub(s,role,event.clubId)
    }else{
      const {belongs,openForTrial}=require('./member-activities')
      const entry=s.signups(id).find(r=>r.id===personId)
      check(belongs(s,personId,event)||(entry?.trial&&openForTrial(event)),'请先报名该俱乐部的体验活动',403)
      check(entry?.status==='已报名','请先正式报名，候补成功后方可签到',409)
    }
  }
  const fix=coordinates(input.location)
  const existing=()=>records(s,personId,personId).records.find(r=>r.kind===kind&&r.id===id)
  const previous=existing()
  if(previous&&kind==='training'){
    if(role===lead)require('./directory').requireClub(s,role,previous.clubId)
    check(!previous.cancelledAt,'本场训练已取消',409)
    const t=id===1?s.training():s.one('SELECT completed FROM training_sessions WHERE id=?',id)
    check(!t.completed,'本场训练已完成',409)
  }
  if(previous)return {record:previous,duplicate:true}

  if(kind==='training'){
    // The training module validates notification, membership and session status.
    require('./training').act(s,{action:'checkin',sessionId:id,role},personId)
  }else if(!event.isSample){
    s.run('INSERT INTO member_attendance(oid,person,at,actor) VALUES(?,?,?,?)',id,personId,at,personId)
  }
  s.run('INSERT INTO attendance_mark(person,kind,target,at,latitude,longitude,accuracy) VALUES(?,?,?,?,?,?,?)',
    personId,kind,String(id),at,...fix)
  return {record:existing(),duplicate:false}
}

// Include legacy daily stamps, manual attendance and training roll calls.
// A revoked event keeps its original mark but no longer counts as attendance.
const recordsSql=`WITH stamps(person,kind,target,stamp,valid) AS (
  SELECT person,'daily',date,date,1 FROM daily WHERE date LIKE ? OR date=?
  UNION ALL
  SELECT person,'training',CAST(sessionId AS TEXT),signedAt,1 FROM training_sign WHERE type='member'
  UNION ALL
  SELECT a.person,'activity',a.oid,a.at,1 FROM member_attendance a
  LEFT JOIN registrations r ON r.oid=a.oid AND r.person=a.person
  WHERE r.status='已报名' OR a.person=?
  UNION ALL
  SELECT m.person,m.kind,m.target,m.at,0 FROM attendance_mark m WHERE m.kind='activity'
    AND NOT EXISTS(SELECT 1 FROM member_attendance a WHERE a.oid=m.target AND a.person=m.person)
)
SELECT t.person,t.kind,t.target,COALESCE(m.at,t.stamp) AS at,t.valid,m.latitude,m.longitude,m.accuracy
FROM stamps t LEFT JOIN attendance_mark m USING(person,kind,target)
WHERE ? IS NULL OR t.person=?
ORDER BY COALESCE(m.at,t.stamp) DESC,t.kind,t.target`

function info(s,role,personId=role){
  if(role===member&&typeof personId==='string'&&personId)return records(s,personId,personId)
  if(role===lead||role==='M004')return records(s,null,role===lead?lead:null)
  return {records:[],counts:{activity:0,training:0,daily:0}}
}
// The leader sees the team's roll, but only their own precise location.
function records(s,self,viewer){
  const result={records:[],counts:{activity:0,training:0,daily:0}}
  const stamps=s.all(recordsSql,year+'-%',dateCN().slice(0,10),lead,self,self)
  if(!stamps.length)return result
  const people=new Map(require('./directory').roster(s).people.map(p=>[p.id,p.name]))
  const events=new Map([...s.orders(),...s.showcase].map(e=>[e.id,e]))
  const lessons=new Map([[1,{...s.training(),clubId:C}]])
  for(const t of s.all('SELECT id,title,date,clubId,location,cancelledAt FROM training_sessions'))lessons.set(t.id,t)
  for(const stamp of stamps){
    const {person,kind,target,at,latitude,longitude,accuracy}=stamp
    const id=kind==='training'?Number(target):target
    const item=kind==='training'?lessons.get(id):kind==='activity'?events.get(id):{date:id,title:'每日签到'}
    if(!item)continue
    const place=[...new Set([item.venueName,item.location].filter(Boolean))].join(' · ')
    const isSample=!!item.isSample
    const cancelledAt=kind==='training'&&item.cancelledAt
    const valid=!cancelledAt&&(isSample||!!stamp.valid)
    const source=latitude!=null?'地图定位':place?'场次地点':'未定位'
    const location=latitude!=null&&person===viewer?{latitude,longitude,accuracy}:null
    result.records.push({kind,id,person,name:people.get(person)||person,at:at||item.date,
      title:item.title||item.name,date:item.date,clubId:item.clubId||'',place,location,source,isSample,valid,
      ...(cancelledAt?{cancelledAt}:{})})
    if(valid)result.counts[kind]++
  }
  return result
}
module.exports={init,reset,act,info,signed}
