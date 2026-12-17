'use strict'
const {dateCN}=require('./store')

const fields={
  intro:['俱乐部简介',600],trainingTime:['常规训练时间',120],location:['训练地点',120],
  contact:['联系方式',80],requirements:['入会要求',240]
}
function init(s){
  s.db.exec('CREATE TABLE IF NOT EXISTS club_profiles(clubId TEXT PRIMARY KEY,data TEXT NOT NULL)')
}
function reset(s){s.db.exec('DELETE FROM club_profiles')}

// This is public display text. Never write to the source ledger or scheduled sessions.
function profile(s,club,row){
  const saved=row?JSON.parse(row.data):{}
  return {
    intro:saved.intro??'',trainingTime:saved.trainingTime??club.training_time??'',
    location:saved.location??club.training_location??'',contact:saved.contact??'',
    requirements:saved.requirements??'',updatedAt:saved.updatedAt??'',
    updatedBy:saved.updatedBy??'',version:saved.version??0,
    organization:s.seed.organization.find(o=>o.id===club.org_id)?.name||'',
    founded:club.founding_raw||''
  }
}
function list(s){
  const edits=new Map(s.all('SELECT clubId,data FROM club_profiles').map(row=>[row.clubId,row]))
  return new Map(s.seed.club.filter(c=>c.active).map(c=>[c.id,profile(s,c,edits.get(c.id))]))
}
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
// The caller holds BEGIN IMMEDIATE from the version check through the write.
function save(s,input){
  const {clubId,version,role}=input
  const club=s.seed.club.find(c=>c.active&&c.id===clubId)
  check(club,'请选择有效的俱乐部')
  check(Number.isSafeInteger(version)&&version>=0,'请提供有效的俱乐部资料版本')
  const current=profile(s,club,s.one('SELECT data FROM club_profiles WHERE clubId=?',clubId))
  check(current.version===version,'俱乐部资料已被更新，请刷新后再修改',409)
  check(Object.keys(fields).some(k=>Object.hasOwn(input,k)),'请填写要修改的俱乐部资料')
  const data={updatedBy:role,updatedAt:dateCN(),version:version+1}
  for(const [key,[label,max]] of Object.entries(fields)){
    const value=Object.hasOwn(input,key)?input[key]:current[key]
    check(typeof value==='string'&&!value.includes('\0'),label+'请填写文本')
    data[key]=value.trim()
    check(data[key].length<=max,label+'请控制在 '+max+' 字以内')
  }
  s.run(`INSERT INTO club_profiles(clubId,data) VALUES(?,?)
    ON CONFLICT(clubId) DO UPDATE SET data=excluded.data`,clubId,JSON.stringify(data))
  return {profile:{...current,...data}}
}
module.exports={init,reset,list,save}
