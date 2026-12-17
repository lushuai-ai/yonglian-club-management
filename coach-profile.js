'use strict'

function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS coach_profiles(
    person TEXT PRIMARY KEY, height REAL NOT NULL, weight REAL NOT NULL,
    age INTEGER NOT NULL, gender TEXT NOT NULL
  )`)
}
function reset(s){
  s.run('DELETE FROM coach_profiles')
}
function read(s,personId){
  const row=s.one('SELECT height,weight,age,gender FROM coach_profiles WHERE person=?',personId)
  return row?{...row}:null
}
function check(ok,message,status=400){
  if(!ok)throw Object.assign(Error(message),{status})
}
function measurement(value,max){
  return Number.isFinite(value)&&value>0&&value<=max&&Number.isInteger(value*10)
}
function act(s,input,personId){
  // The caller resolves demoMember through the roster. Never take a target ID from the form.
  check(input.role==='M001'&&personId===(input.demoMember??input.role)&&
    !['person','personId','member','memberId'].some(k=>Object.hasOwn(input,k)),
    '仅会员本人可维护个人资料',403)
  if(input.action==='coach.profile.clear'){
    s.run('DELETE FROM coach_profiles WHERE person=?',personId)
    return {profile:null}
  }
  check(input.action==='coach.profile.save','无效的资料操作')
  const p=input.profile
  check(p&&typeof p==='object'&&Object.keys(p).every(k=>['height','weight','age','gender'].includes(k)),
    '请填写身高、体重、年龄和性别')
  const {height,weight,age,gender}=p
  check(measurement(height,300),'身高须大于 0 且不超过 300 厘米，最多一位小数')
  check(measurement(weight,600),'体重须大于 0 且不超过 600 千克，最多一位小数')
  check(Number.isInteger(age)&&age>=1&&age<=130,'年龄须为 1 至 130 岁的整数')
  check(['男','女','其他','不透露'].includes(gender),'请选择性别，也可选择不透露')
  s.run(`INSERT INTO coach_profiles(person,height,weight,age,gender) VALUES(?,?,?,?,?)
    ON CONFLICT(person) DO UPDATE SET height=excluded.height,weight=excluded.weight,
    age=excluded.age,gender=excluded.gender`,personId,height,weight,age,gender)
  return {profile:read(s,personId)}
}
module.exports={init,reset,read,act}
