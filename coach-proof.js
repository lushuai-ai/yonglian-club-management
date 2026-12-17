'use strict'
const {dateCN}=require('./store')
const {jpeg}=require('./event-extra')

function check(test,message,status=400){
  if(!test)throw Object.assign(Error(message),{status})
}
function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS coach_proofs(
    kind TEXT NOT NULL CHECK(kind IN ('training','event')), ref TEXT NOT NULL,
    name TEXT NOT NULL, photo BLOB NOT NULL, at TEXT NOT NULL, submittedBy TEXT NOT NULL,
    PRIMARY KEY(kind,ref)
  )`)
}
function reset(s){
  s.run('DELETE FROM coach_proofs')
}
// Called only inside the transaction for the corresponding activity or training session.
function save(s,{kind,id,proof,expectedName,teachingUnit,replace=false}){
  check(proof&&typeof proof==='object','请提交教练姓名和打卡照片')
  const name=typeof proof.name==='string'?proof.name.trim():''
  check(name&&name.length<=60&&!/[\u0000-\u001f]/.test(name),'请填写有效的教练姓名')
  if(kind==='training'&&(!teachingUnit||expectedName))check(name===expectedName,'教练姓名与本场排课不一致')
  check(proof.image,'请上传教练打卡照片')
  let photo
  try{photo=jpeg(proof.image)}
  catch(err){if(err.status===400)throw Object.assign(Error('打卡照片无效，请重新选择清晰的照片'),{status:400});throw err}
  const at=dateCN()
  const result=s.run(`INSERT INTO coach_proofs(kind,ref,name,photo,at,submittedBy) VALUES(?,?,?,?,?,'M002')
    ON CONFLICT(kind,ref) DO UPDATE SET name=excluded.name,photo=excluded.photo,at=excluded.at
    WHERE ?=1`,kind,String(id),name,photo,at,Number(replace&&kind==='event'))
  check(result.changes===1,'该场次已提交教练签到凭证，请刷新',409)
  return {name,at,by:'M002'}
}
function attach(s,orders,sessions){
  const records=new Map(s.all('SELECT kind,ref,name,at,submittedBy FROM coach_proofs')
    .map(r=>[r.kind+'/'+r.ref,{name:r.name,at:r.at,by:r.submittedBy}]))
  for(const [kind,items] of [['event',orders],['training',sessions]]){
    for(const item of items){
      const proof=records.get(kind+'/'+item.id)
      if(proof)item.coachProof=proof
    }
  }
}
function view(s,{role,kind,id}){
  check(role==='M002'||role==='M004','仅负责人和管理员可查看教练打卡照片',403)
  check(kind==='training'?Number.isSafeInteger(id)&&id>0:kind==='event'&&typeof id==='string'&&id,'请选择有效场次')
  if(role==='M002'&&kind==='training'){
    const clubId=id===1?'C21':s.one('SELECT clubId FROM training_sessions WHERE id=?',id)?.clubId
    if(clubId)require('./directory').requireClub(s,role,clubId)
  }
  const row=s.one('SELECT name,photo,at,submittedBy FROM coach_proofs WHERE kind=? AND ref=?',kind,String(id))
  check(row,'该场次暂无教练签到凭证',404)
  return {name:row.name,at:row.at,by:row.submittedBy,image:'data:image/jpeg;base64,'+Buffer.from(row.photo).toString('base64')}
}
module.exports={init,reset,save,attach,view}
