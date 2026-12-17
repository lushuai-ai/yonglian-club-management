'use strict'
const {dateCN}=require('./store')
const directory=require('./directory')

function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS club_join_requests(
    id INTEGER PRIMARY KEY AUTOINCREMENT,personId TEXT NOT NULL,clubId TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('待审核','已通过','已驳回')),
    at TEXT NOT NULL,reason TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',reviewedAt TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS club_join_active ON club_join_requests(personId,clubId)
    WHERE status IN ('待审核','已通过')`)
}
function reset(s){s.db.exec('DELETE FROM club_join_requests')}
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
function comment(value){
  if(value==null)return ''
  check(typeof value==='string'&&value.trim().length<=200,'说明请控制在 200 字以内')
  return value.trim()
}
// A membership approved today has no end date. Future dated imports also conflict.
function occupied(s,personId,day){
  return new Set(directory.roster(s).memberships.filter(m=>m.person_id===personId&&
    (!m.leave_date||m.leave_date>=day)).map(m=>m.club_id))
}
function info(s,role,personId=role){
  if(role==='M002')return {requests:s.all('SELECT * FROM club_join_requests ORDER BY id DESC'),eligible:[]}
  if(role!=='M001')return {requests:[],eligible:[]}
  const requests=s.all('SELECT * FROM club_join_requests WHERE personId=? ORDER BY id DESC',personId)
  const blocked=occupied(s,personId,dateCN().slice(0,10))
  for(const r of requests)if(r.status==='待审核')blocked.add(r.clubId)
  return {requests,eligible:s.seed.club.filter(c=>c.active&&!blocked.has(c.id)).map(c=>c.id)}
}
function act(s,input,personId=input.role){
  const {role,action,id,clubId,approve}=input
  const now=dateCN(),day=now.slice(0,10)
  if(action==='clubJoin.apply'){
    check(role==='M001','仅会员可提交入会申请',403)
    check(s.seed.club.some(c=>c.active&&c.id===clubId),'请选择有效的俱乐部')
    check(!occupied(s,personId,day).has(clubId),'已加入该俱乐部或已有生效安排',409)
    const result=s.run(`INSERT OR IGNORE INTO club_join_requests(personId,clubId,status,at,reason)
      VALUES(?,?,'待审核',?,?)`,personId,clubId,now,comment(input.reason))
    check(result.changes===1,'已提交申请，请等待负责人审核',409)
    return {id:result.lastInsertRowid,status:'待审核'}
  }
  check(action==='clubJoin.review','未知的入会操作')
  check(role==='M002','仅俱乐部负责人可审核入会申请',403)
  check(Number.isSafeInteger(id)&&id>0&&typeof approve==='boolean','请指定申请和审核结果')
  const request=s.one('SELECT * FROM club_join_requests WHERE id=?',id)
  check(request,'申请不存在，请刷新',404)
  check(request.clubId===clubId,'仅可审核所选俱乐部的申请',403)
  check(request.status==='待审核','该申请已处理，请刷新',409)
  if(approve){
    check(s.seed.club.some(c=>c.active&&c.id===clubId),'俱乐部已停用',409)
    check(!occupied(s,request.personId,day).has(clubId),'已有会籍或生效安排，请驳回重复申请',409)
    require('./member-activities').separateSampleSeat(s,request.personId,clubId)
  }
  const status=approve?'已通过':'已驳回'
  s.run('UPDATE club_join_requests SET status=?,note=?,reviewedAt=? WHERE id=?',status,comment(input.note),now,id)
  return {id,status}
}
module.exports={init,reset,info,act}
