'use strict'
const {dateCN}=require('./store')
const directory=require('./directory')
const {belongs}=require('./member-activities')
const {jpeg}=require('./event-extra')

// Member certificates must never create a coach or change an instructor's courses.
function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS member_certificates (
    id INTEGER PRIMARY KEY AUTOINCREMENT, personId TEXT, profileId TEXT,
    clubId TEXT NOT NULL, name TEXT NOT NULL, issuer TEXT, issued TEXT, image BLOB,
    source TEXT NOT NULL, CHECK ((personId IS NULL) <> (profileId IS NULL))
  )`)
}
function reset(s){s.run('DELETE FROM member_certificates')}
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
function field(value,max,label){
  check(value==null||typeof value==='string','请核对'+label)
  const text=(value||'').trim()
  check(text.length<=max,label+'不能超过 '+max+' 字')
  return text||null
}
const memberOf=profile=>profile.memberId||(profile.id==='M003'?'M003':null)

// Project the original ledger and attachments alongside new entries. Only an
// explicit account binding can connect an anonymous profile to a member.
function list(s,{role,personId,managedClubId,coaches,people}){
  if(!['M001','M002','M004'].includes(role))return []
  const names=new Map(people.map(p=>[p.id,p.name]))
  const profiles=new Map(coaches.map(c=>[c.id,c]))
  const records=[]
  function append(data,profile){
    const holder=data.personId||(profile?memberOf(profile):null)
    if(role==='M001'&&holder!==personId)return
    if(role==='M002'&&!data.clubIds.includes(managedClubId))return
    records.push({...data,personId:holder,personName:names.get(holder)||profile?.name||holder,
      clubIds:role==='M002'?[managedClubId]:data.clubIds})
  }
  const rows=s.all(`SELECT id,personId,profileId,clubId,name,issuer,issued,source,image IS NOT NULL AS hasImage
    FROM member_certificates ORDER BY id DESC`)
  for(const {id,clubId,hasImage,...row} of rows){
    append({...row,id:'member-'+id,clubIds:[clubId],row:null,hasImage:!!hasImage},profiles.get(row.profileId))
  }
  for(const profile of coaches){
    for(const file of profile.certificates){
      const ledger=file.source==='台账导入'
      // An old upload has no club assignment. Teaching history is not evidence of one.
      const clubIds=file.clubIds||[]
      append({id:ledger?file.id:'legacy-'+file.id,profileId:profile.id,clubIds,
        name:file.name,issuer:file.issuer,issued:file.issued,source:ledger?'台账导入':'管理员登记',
        row:file.row??null,hasImage:!ledger},profile)
    }
  }
  return records
}

function view(s,role,personId,id){
  const {coaches}=require('./training').library(s)
  const managedClubId=role==='M002'?directory.managedClub(s,role).id:null
  const record=list(s,{role,personId,managedClubId,coaches,people:directory.roster(s).people}).find(r=>r.id===id)
  check(record,'无权查看该证书',403)
  check(record.hasImage,'该证书没有图片',404)
  const sql=id.startsWith('legacy-')?'SELECT image FROM certificates WHERE id=?':'SELECT image FROM member_certificates WHERE id=?'
  const file=s.one(sql,Number(id.split('-')[1]))
  return {image:'data:image/jpeg;base64,'+Buffer.from(file.image).toString('base64')}
}

function act(s,input,personId){
  const {role,action,id,clubId}=input
  if(action==='certificate.view')return view(s,role,personId,id)
  const admin=role==='M004'
  check(admin||role==='M001','当前身份无权登记证书',403)
  check(action==='certificate.save'||action==='certificate.delete','无效的证书操作')
  const source=admin?'管理员登记':'会员填报'
  let key
  if(id!=null||action==='certificate.delete'){
    check(typeof id==='string'&&/^member-[1-9]\d*$/.test(id),'该证书不可修改',403)
    key=Number(id.slice(7))
    const old=s.one('SELECT personId,source FROM member_certificates WHERE id=?',key)
    check(old&&old.source===source&&(admin||old.personId===personId),'无权修改该证书',403)
    if(action==='certificate.delete'){
      s.run('DELETE FROM member_certificates WHERE id=?',key)
      return {id}
    }
  }
  check(admin||(!input.profileId&&(input.personId==null||input.personId===personId)),'只能填报本人的证书',403)
  const holder=admin?input.personId||null:personId
  const profileId=admin?input.profileId||null:null
  check(s.seed.club.some(c=>c.active&&c.id===clubId),'请选择对应俱乐部')
  if(profileId){
    const profile=require('./training').library(s).coaches.find(c=>c.id===profileId)
    check(!holder&&profile&&!memberOf(profile),'请选择有效的未绑定档案')
  }else{
    check(typeof holder==='string'&&holder,'请选择会员')
    check(belongs(s,holder,{clubId,date:dateCN().slice(0,10)}),'请选择本人已加入的俱乐部')
  }
  const name=field(input.name,60,'证书名称')
  check(name,'请填写证书名称')
  const issuer=field(input.issuer,80,'发证单位')
  const issued=field(input.issued,10,'发证日期')
  check(!issued||(/^\d{4}-\d{2}-\d{2}$/.test(issued)&&Number.isFinite(Date.parse(issued))&&
    new Date(issued).toISOString().startsWith(issued)),'发证日期无效')
  const image=input.image==null?null:jpeg(input.image)
  const values=[holder,profileId,clubId,name,issuer,issued]
  if(key){
    s.run(`UPDATE member_certificates SET personId=?,profileId=?,clubId=?,name=?,issuer=?,issued=?,
      image=CASE WHEN ? THEN ? ELSE image END WHERE id=?`,...values,Number(input.image!==undefined),image,key)
  }else{
    key=s.run(`INSERT INTO member_certificates(personId,profileId,clubId,name,issuer,issued,image,source)
      VALUES(?,?,?,?,?,?,?,?)`,...values,image,source).lastInsertRowid
  }
  return {id:'member-'+key}
}
module.exports={init,reset,list,act}
