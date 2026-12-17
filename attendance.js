'use strict'

const {C,dateCN,year}=require('./store')
const member='M001'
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
  check(role===member&&typeof personId==='string'&&personId.length>0&&
    (!Object.hasOwn(input,'person')||input.person===personId)&&
    (!Object.hasOwn(input,'personId')||input.personId===personId),'请用本人会员身份签到',403)
  check(['daily','activity','training'].includes(kind),'请选择活动、训练或每日签到')
  const at=dateCN(),day=at.slice(0,10)
  const fix=coordinates(input.location)
  let id=input.id,event
  if(kind==='daily'){
    check(id==null||id===''||id===day,'签到日期已变化，请刷新后重试',409)
    id=day
  }else if(kind==='training'){
    if(typeof id==='string'&&/^\d+$/.test(id))id=Number(id)
    check(Number.isSafeInteger(id)&&id>=1,'请选择训练场次')
  }else{
    check(typeof id==='string'&&id.length>0,'请选择活动')
    event=s.getOrder(id)
    check(event?.status==='报名中','活动未发布或已结束',409)
    check(require('./member-activities').belongs(s,personId,event),'仅可签到本人所属俱乐部的活动',403)
    check(s.signups(id).some(r=>r.id===personId&&r.status==='已报名'),'请先正式报名，候补成功后方可签到',409)
  }
  const existing=()=>info(s,role,personId).records.find(r=>r.kind===kind&&r.id===id)
  const previous=existing()
  if(previous&&kind==='training'){
    const t=id===1?s.training():s.one('SELECT completed FROM training_sessions WHERE id=?',id)
    check(!t.completed,'本场训练已完成',409)
  }
  if(previous)return {record:previous,duplicate:true}

  if(kind==='training'){
    // The training module validates notification, membership and session status.
    require('./training').act(s,{action:'checkin',sessionId:id,role},personId)
  }else if(kind==='daily'){
    s.run('INSERT INTO daily(person,date) VALUES(?,?)',personId,day)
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
  JOIN registrations r ON r.oid=a.oid AND r.person=a.person AND r.status='已报名'
  UNION ALL
  SELECT m.person,m.kind,m.target,m.at,0 FROM attendance_mark m WHERE m.kind='activity'
    AND NOT EXISTS(SELECT 1 FROM member_attendance a WHERE a.oid=m.target AND a.person=m.person)
)
SELECT t.person,t.kind,t.target,COALESCE(m.at,t.stamp) AS at,t.valid,m.latitude,m.longitude,m.accuracy
FROM stamps t LEFT JOIN attendance_mark m USING(person,kind,target)
WHERE ? IS NULL OR t.person=?
ORDER BY COALESCE(m.at,t.stamp) DESC,t.kind,t.target`

function info(s,role,personId=role){
  const result={records:[],counts:{activity:0,training:0,daily:0}}
  if(![member,'M002','M004'].includes(role))return result
  if(role===member&&(!personId||typeof personId!=='string'))return result
  const self=role===member?personId:null
  const stamps=s.all(recordsSql,year+'-%',dateCN().slice(0,10),self,self)
  if(!stamps.length)return result
  const people=new Map(require('./directory').roster(s).people.map(p=>[p.id,p.name]))
  const events=new Map([...s.orders(),...s.showcase].map(e=>[e.id,e]))
  const lessons=new Map([[1,{...s.training(),clubId:C}]])
  for(const t of s.all('SELECT id,title,date,clubId,location FROM training_sessions'))lessons.set(t.id,t)
  for(const stamp of stamps){
    const {person,kind,target,at,latitude,longitude,accuracy}=stamp
    const id=kind==='training'?Number(target):target
    const item=kind==='training'?lessons.get(id):kind==='activity'?events.get(id):{date:id,title:'每日签到'}
    if(!item)continue
    const place=[...new Set([item.venueName,item.location].filter(Boolean))].join(' · ')
    const isSample=!!item.isSample
    const valid=isSample||!!stamp.valid
    const source=latitude!=null?'地图定位':place?'场次地点':'未定位'
    const location=latitude!=null&&person===self?{latitude,longitude,accuracy}:null
    result.records.push({kind,id,person,name:people.get(person)||person,at:at||item.date,
      title:item.title||item.name,date:item.date,clubId:item.clubId||'',place,location,source,isSample,valid})
    if(valid)result.counts[kind]++
  }
  return result
}
module.exports={init,reset,act,info,signed}
