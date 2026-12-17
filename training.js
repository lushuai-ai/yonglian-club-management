'use strict'

const {C,year,cents,dateCN}=require('./store')
const lead='M002'
const teacher='M003'
const member='M001'
const admin='M004'
const fees=['venueFee','instructionFee','otherCost']
const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0)
const addFee=(hours,rate)=>rate==null?null:Math.round(hours*rate)
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
function text(value,length,label) {
  check(typeof value==='string'&&value.trim()&&value.trim().length<=length,`请检查${label}，限 ${length} 字`)
  return value.trim()
}
function date(value) {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value)
}
const validMoney=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999
const permit=(ok)=>check(ok,'当前身份不可执行此操作',403)
const rawTeacher=s=>s.seed.coach.find(c=>c.person_id===teacher)
function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS training_staff (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, courses TEXT NOT NULL,
      rate INTEGER, targetSessions INTEGER, targetHours REAL
    );
    CREATE TABLE IF NOT EXISTS training_cert_meta (
      id INTEGER PRIMARY KEY REFERENCES certificates(id) ON DELETE CASCADE, issuer TEXT, issued TEXT
    );
    CREATE TABLE IF NOT EXISTS training_sessions (
      id INTEGER PRIMARY KEY CHECK(id>=2), clubId TEXT NOT NULL, title TEXT NOT NULL,
      date TEXT NOT NULL, slot TEXT NOT NULL, venueId TEXT NOT NULL, location TEXT NOT NULL,
      course TEXT NOT NULL, coachId TEXT NOT NULL, hours REAL NOT NULL, notified TEXT, completed TEXT,
      series INTEGER, UNIQUE(date,slot,venueId), UNIQUE(date,slot,coachId), UNIQUE(date,slot,clubId)
    );
    CREATE TABLE IF NOT EXISTS training_requests (
      id INTEGER PRIMARY KEY, applicant TEXT NOT NULL, form TEXT NOT NULL, status TEXT NOT NULL,
      submittedAt TEXT NOT NULL, reviewedAt TEXT, note TEXT NOT NULL DEFAULT '',
      series INTEGER UNIQUE, version INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS training_costs (
      sessionId INTEGER PRIMARY KEY, venueFee INTEGER, instructionFee INTEGER, otherCost INTEGER
    );
    CREATE TABLE IF NOT EXISTS training_sign (
      sessionId INTEGER NOT NULL, person TEXT NOT NULL, type TEXT NOT NULL,
      signedAt TEXT, byRole TEXT NOT NULL, hours REAL, rate INTEGER,
      PRIMARY KEY(sessionId,person,type)
    );
    CREATE TABLE IF NOT EXISTS training_payroll (
      person TEXT NOT NULL, period TEXT NOT NULL, lineIds TEXT NOT NULL, hours REAL NOT NULL,
      amount INTEGER NOT NULL, confirmedAt TEXT NOT NULL, PRIMARY KEY(person,period)
    );`)
  // Keep the original Thursday demo and its flags. New check-ins retain the rate at signing.
  const t=s.training()
  if(t.teacher)s.run("INSERT OR IGNORE INTO training_sign VALUES(1,?,'teacher',NULL,?,?,?)",
    teacher,teacher,t.hours,cents(rawTeacher(s).hourly_rate))
  // Only a legacy database without a member roll needs this backfill. Never
  // infer a signature for M001 from someone else's attendance in session 1.
  if(t.member&&!s.one("SELECT 1 FROM training_sign WHERE sessionId=1 AND type='member'"))
    s.run("INSERT INTO training_sign VALUES(1,?,'member',NULL,?,NULL,NULL)",member,member)
}
function reset(s){
  s.db.exec(`DELETE FROM training_staff;DELETE FROM training_cert_meta;
    DELETE FROM training_requests;DELETE FROM training_sessions;DELETE FROM training_sign;DELETE FROM training_costs;DELETE FROM training_payroll;`)
}

function library(s){
  const original=rawTeacher(s)
  const rows=new Map()
  const people=new Map(s.seed.person.map(p=>[p.id,p]))
  const get=id=>{
    if(!rows.has(id))rows.set(id,{id,name:'匿名档案 '+id,kind:'待确认',courses:[],rate:null,
      candidate:!!people.get(id)?.coach_candidate,clubIds:[],certificates:[],history:[],source:'台账导入'})
    return rows.get(id)
  }
  Object.assign(get(teacher),{name:s.roles[teacher].name,kind:original.kind,courses:original.courses,
    rate:cents(original.hourly_rate),targetSessions:12,targetHours:24,clubIds:original.club_ids,source:'演示数据'})
  for(const p of people.values())if(p.coach_candidate)get(p.id)
  for(const c of s.seed.certificate){
    const profile=get(c.person_id)
    profile.certificates.push({id:c.id,name:c.name,issuer:c.issuer,issued:c.issue_date||c.issue_date_raw,
      row:c.source_row,clubIds:c.club_ids,source:'台账导入'})
    profile.clubIds=[...new Set(profile.clubIds.concat(c.club_ids))]
  }
  const lessons=s.seed.teaching.map(r=>({
    id:r.id,date:r.start_date||r.date_raw,time:r.time_text,unit:r.service_unit,clubIds:r.club_ids,
    hours:r.hours,coaches:r.coach_ids,summary:!r.start_date||r.start_date!==r.end_date,row:r.source_row
  }))
  for(const lesson of lessons){
    for(const id of lesson.coaches){
      const profile=get(id)
      profile.history.push(lesson.id)
      profile.clubIds=[...new Set(profile.clubIds.concat(lesson.clubIds))]
    }
  }
  for(const item of s.all('SELECT * FROM training_staff ORDER BY id')){
    if(!rows.has(item.id))get(item.id).source='演示数据'
    Object.assign(get(item.id),item,{courses:JSON.parse(item.courses),edited:true})
  }
  const uploaded=s.all(`SELECT c.id,c.name,c.person,m.issuer,m.issued FROM certificates c
    LEFT JOIN training_cert_meta m ON c.id=m.id ORDER BY c.id DESC`)
  for (const file of uploaded)get(file.person).certificates.push({...file,source:'演示数据'})
  for(const p of rows.values()){
    p.active=p.kind!=='待确认'&&p.courses.length>0&&p.rate!=null
    p.sessions=0
    p.hours=0
    p.fee=0
  }
  return {coaches:[...rows.values()],lessons}
}
function sessions(s){
  const legacy=s.training()
  const list=[{id:1,...legacy,clubId:C,venueId:'V01',slot:legacy.time,course:rawTeacher(s).courses[0],coachId:teacher},
    ...s.all(`SELECT t.*, r.id AS requestId, r.applicant FROM training_sessions t
      LEFT JOIN training_requests r ON t.series=r.series ORDER BY t.date,t.slot`).map(t=>({...t,
      notifiedAt:t.notified,completedAt:t.completed,notified:!!t.notified,completed:!!t.completed,time:t.slot}))]
  const signs=s.all('SELECT * FROM training_sign ORDER BY sessionId,person')
  const costs=new Map(s.all('SELECT * FROM training_costs').map(row=>[row.sessionId,row]))
  const registered=require('./directory').roster(s).memberships
  for(const t of list){
    t.signs=signs.filter(row=>row.sessionId===t.id).map(row=>({...row,fee:addFee(row.hours,row.rate)}))
    const members=t.signs.filter(row=>row.type==='member')
    const staff=t.signs.find(row=>row.type==='teacher')
    t.teacher=!!staff
    t.member=members.some(r=>r.person===member)
    t.attendances=members.length
    t.instructionEstimate=staff?.fee??null
    t.roster=[...new Set(registered.filter(r=>r.club_id===t.clubId&&
      (!r.join_date||r.join_date<=t.date)&&(!r.leave_date||r.leave_date>=t.date)).map(r=>r.person_id))]
    const cost=costs.get(t.id)
    for(const k of fees)t[k]=cost?.[k]??null
    t.cost=fees.every(k=>t[k]!=null)?fees.reduce((acc,k)=>acc+t[k],0):null
  }
  return list
}
function payroll(s,coaches,list){
  const statements=new Map()
  const confirmations=s.all('SELECT * FROM training_payroll')
  for(const t of list){
    if(!t.completed)continue
    const signed=t.signs.find(r=>r.type==='teacher')
    if(!signed)continue
    const person=signed.person
    const profile=coaches.find(c=>c.id===person)
    profile.sessions++
    profile.hours+=signed.hours
    profile.fee=profile.fee==null||signed.fee==null?null:profile.fee+signed.fee
    const period=t.date.slice(0,7)
    const key=person+'/'+period
    if(!statements.has(key))statements.set(key,{person,period,lines:[]})
    statements.get(key).lines.push({sessionId:t.id,date:t.date,title:t.title,course:t.course,clubId:t.clubId,
      hours:signed.hours,rate:signed.rate,fee:signed.fee,byRole:signed.byRole,signedAt:signed.signedAt})
  }
  return [...statements.values()].map(r=>{
    const fixed=confirmations.find(c=>c.person===r.person&&c.period===r.period)
    const lineIds=r.lines.map(l=>l.sessionId).sort((a,b)=>a-b).join(',')
    return {...r,lineIds,confirmedAt:fixed?.confirmedAt||null,hours:fixed?.hours??sum(r.lines,'hours'),
      amount:fixed?.amount??(r.lines.some(l=>l.fee==null)?null:sum(r.lines,'fee'))}
  }).sort((a,b)=>b.period.localeCompare(a.period))
}
function info(s){
  const {coaches,lessons}=library(s)
  const list=sessions(s)
  const statements=payroll(s,coaches,list)
  const m=coaches.find(c=>c.id===teacher)
  const signed=list.filter(t=>t.coachId===teacher&&t.teacher)
  const coach={name:m.name,course:m.courses.join('、'),rate:m.rate,
    hours:sum(signed,'hours'),sessions:signed.length,fee:signed.some(t=>t.instructionEstimate==null)?null:sum(signed,'instructionEstimate'),
    targetSessions:m.targetSessions,targetHours:m.targetHours,completedSessions:m.sessions,completedHours:m.hours,
    certificates:m.certificates.map(({id,name})=>({id,name})).sort((a,b)=>b.id-a.id)}
  const rows=list.filter(t=>t.completed).map(t=>({
    club_id:t.clubId,year,month:Number(t.date.slice(5,7)),sessions:1,hours:t.hours,attendances:t.attendances,
    cost:t.cost,sessionId:t.id,memberIds:t.signs.filter(r=>r.type==='member').map(r=>r.person),数据来源:'演示数据'
  }))
  const history=s.seed.training_month.filter(r=>r.year===year&&r.month<=6).map(r=>({...r,cost:cents(r.cost)}))
  const trainingHub={coaches,lessons,sessions:list,requests:trainingRequests(s,list),statements,history,rows,year}
  return {training:s.training(),coach,trainingHub,rows}
}

function profile(s,input){
  permit(input.role===admin)
  const previous=input.id&&library(s).coaches.find(c=>c.id===input.id)
  check(!input.id||previous,'未找到档案')
  const id=previous?.id||'D-'+String(s.one("SELECT count(*) AS n FROM training_staff WHERE id LIKE 'D-%'").n+1).padStart(3,'0')
  const name=previous?.name||text(input.name,24,'演示称呼')
  check(!/\d{7}/.test(name),'请使用不含联系方式的虚构称呼')
  const {kind,rate}=input
  check(['内部培养','外聘'].includes(kind),'请选择教练类型')
  check(id!==teacher||kind==='内部培养','固定演示教练用于内部年度考核')
  check(Array.isArray(input.courses)&&input.courses.length>0&&input.courses.length<=20,'请填写 1–20 门课程')
  const courses=[...new Set(input.courses.map(course=>text(course,40,'可教课程')))]
  check(validMoney(rate),'请填写有效课时费率，公益授课可填 0')
  const targetSessions=kind==='内部培养'?input.targetSessions??null:null
  const targetHours=kind==='内部培养'?input.targetHours??null:null
  check(targetSessions==null||Number.isInteger(targetSessions)&&targetSessions>=0&&targetSessions<=3660,'请输入有效的年度场次目标')
  check(targetHours==null||Number.isInteger(targetHours*2)&&typeof targetHours==='number'&&targetHours>=0&&targetHours<=10000,'课时目标最小单位为 0.5')
  s.run(`INSERT INTO training_staff VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    kind=excluded.kind,courses=excluded.courses,rate=excluded.rate,targetSessions=excluded.targetSessions,
    targetHours=excluded.targetHours`,id,name,kind,JSON.stringify(courses),rate,targetSessions,targetHours)
  return {id}
}
function certificate(s,input){
  permit(input.role===admin)
  const {id,image}=input
  check(library(s).coaches.some(c=>c.id===id),'未找到档案')
  const name=text(input.name,60,'证书名称')
  const issuer=input.issuer?text(input.issuer,80,'发证单位'):null
  const issued=input.issued||null
  check(!issued||date(issued),'发证日期无效')
  check(typeof image==='string'&&image.length<=900000&&image.startsWith('data:image/jpeg;base64,'),'请选择压缩后的演示样本')
  const bytes=Buffer.from(image.slice(23),'base64')
  check(bytes.length>100&&bytes.readUInt16BE(0)===0xffd8&&bytes.readUInt16BE(bytes.length-2)===0xffd9,'请选择有效的证书图片')
  check(s.one('SELECT COUNT(*) AS n FROM certificates WHERE person=?',id).n<10,'每个演示档案最多上传 10 张样本')
  const key=s.run('INSERT INTO certificates(person,name,image) VALUES(?,?,?)',id,name,bytes).lastInsertRowid
  s.run('INSERT INTO training_cert_meta VALUES(?,?,?)',key,issuer,issued)
  return {id:key}
}
function amounts(input){
  const values=fees.map(k=>input[k]??null)
  check(values.every(n=>n==null||validMoney(n)),'请检查训练费用，最多两位小数')
  return Object.fromEntries(fees.map((key,i)=>[key,values[i]]))
}
function cost(s,sessionId,input){
  const values=amounts(input)
  s.run(`INSERT INTO training_costs VALUES(?,?,?,?) ON CONFLICT(sessionId) DO UPDATE SET
    venueFee=excluded.venueFee,instructionFee=excluded.instructionFee,otherCost=excluded.otherCost`,sessionId,...fees.map(k=>values[k]))
  return {sessionId}
}
function canManage(role,t){
  return role===admin||role===lead&&(t.clubId===C||t.applicant===lead)
}
function ensureOpen(s,person,period){
  check(!s.one('SELECT 1 FROM training_payroll WHERE person=? AND period=?',person,period),
    '这位教师当月的核算单已确认，请选择其他月份或教练',409)
}
// Validate both at submission and at approval. Pending requests do not hold
// a slot, add sessions to the ledger, or notify members.
function plan(s,input){
  const {clubId,venueId,slot,course,coachId,hours,date:first,weeks=1}=input
  check(s.seed.club.some(c=>c.active&&c.id===clubId),'请选择俱乐部')
  const title=text(input.title,60,'训练名称')
  const coach=library(s).coaches.find(c=>c.id===coachId)
  check(coach?.active&&coach.courses.includes(course),'请从库中选择已确认的教练及其可教课程')
  check(typeof hours==='number'&&Number.isInteger(hours*2)&&hours>=0.5&&hours<=24,'课时按 0.5 递增，至多 24 课时')
  check(Number.isInteger(weeks)&&weeks>=1&&weeks<=12,'每次可连续排 1–12 周')
  check(date(first)&&first>=`${year}-07-01`&&first<=`${year}-12-31`,'训练请选 2026 年下半年，上半年为只读月度台账')
  const previous=sessions(s)
  const leisure=require('./leisure')
  const days=[]
  let location
  for(let i=0;i<weeks;i++){
    const day=new Date(Date.parse(first)+i*7*86400000).toISOString().slice(0,10)
    check(day<=`${year}-12-31`,'周排期跨年，请减少周数或调整首场日期')
    ensureOpen(s,coachId,day.slice(0,7))
    location=leisure.assertAvailable(s,{venueId,date:day,slot}).name
    check(!previous.some(t=>t.date===day&&t.slot===slot&&
      (t.venueId===venueId||t.coachId===coachId||t.clubId===clubId)),
      `${day} ${slot} 演示排期冲突，场地、教师或俱乐部已有安排`,409)
    days.push(day)
  }
  return {clubId,title,date:first,days,weeks,slot,venueId,location,course,coachId,hours,...amounts(input)}
}
function schedule(s,input){
  permit(input.role===admin)
  const p=plan(s,input)
  const first=s.one('SELECT COALESCE(MAX(id),1)+1 AS n FROM training_sessions').n
  // Every occurrence and the review decision are in the caller's transaction.
  const ids=p.days.map((day,i)=>{
    const id=first+i
    s.run('INSERT INTO training_sessions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,p.clubId,p.title,day,p.slot,p.venueId,p.location,
      p.course,p.coachId,p.hours,input.notify===true?dateCN():null,null,first)
    cost(s,id,p)
    return id
  })
  return {ids}
}
function trainingRequests(s,list){
  return s.all('SELECT * FROM training_requests ORDER BY submittedAt DESC,id DESC').map(({form,...row})=>({
    ...row,...JSON.parse(form),ids:list.filter(t=>t.requestId===row.id).map(t=>t.id)
  }))
}
function requestById(s,{requestId,version}){
  check(Number.isSafeInteger(requestId)&&requestId>0,'训练申请编号无效')
  const row=s.one('SELECT * FROM training_requests WHERE id=?',requestId)
  check(row,'未找到训练申请',404)
  check(version===undefined||version===row.version,'训练申请已变更，请刷新后再操作',409)
  return row
}
function apply(s,input){
  permit(input.role===lead)
  let {requestId}=input
  if(requestId!=null){
    const row=requestById(s,input)
    permit(row.applicant===input.role)
    check(row.status==='已退回','仅可修改已退回的训练申请',409)
  }
  const form=JSON.stringify(plan(s,input))
  check(!s.one("SELECT id FROM training_requests WHERE status='待审批' AND form=?",form),'同一训练已提交审批，请勿重复提交',409)
  const status='待审批'
  if(requestId==null){
    requestId=s.run('INSERT INTO training_requests (applicant,form,status,submittedAt) VALUES(?,?,?,?)',
      input.role,form,status,dateCN()).lastInsertRowid
  }else{
    s.run(`UPDATE training_requests SET form=?,status=?,submittedAt=?,reviewedAt=NULL,note='',version=version+1 WHERE id=?`,
      form,status,dateCN(),requestId)
  }
  return {requestId,status}
}
function review(s,input){
  permit(input.role===admin)
  const row=requestById(s,input)
  check(row.status==='待审批','训练申请已处理，请刷新查看',409)
  check(typeof input.approve==='boolean','请明确审批结果')
  const note=input.approve&&!input.note?'':text(input.note,500,'审批意见')
  const status=input.approve?'已通过':'已退回'
  const ids=input.approve?schedule(s,{...JSON.parse(row.form),role:admin,notify:true}).ids:[]
  s.run('UPDATE training_requests SET status=?,note=?,reviewedAt=?,series=? WHERE id=?',
    status,note,dateCN(),ids[0]??null,row.id)
  return {requestId:row.id,status,ids}
}
function sessionAction(s,input,personId){
  const {role,action,sessionId=1}=input
  const t=sessions(s).find(r=>r.id===sessionId)
  check(t,'未找到训练场次',404)
  const management=canManage(role,t)
  if(action==='training.cost'){
    permit(management)
    return cost(s,t.id,input)
  }
  check(!t.completed,'本场训练已完成',409)
  if(action==='notify'||action==='training.notify'){
    permit(management)
    if(t.id===1)s.run('UPDATE training SET notified=1 WHERE id=1')
    else s.run('UPDATE training_sessions SET notified=COALESCE(notified,?) WHERE id=?',dateCN(),t.id)
  }else{
    check(t.notified,'请先发送模拟站内训练通知')
    if(action==='complete'||action==='training.complete'){
      permit(management)
      check(t.teacher&&t.attendances>0,'请先完成会员和教师签到')
      ensureOpen(s,t.coachId,t.date.slice(0,7))
      if(t.id===1)s.run('UPDATE training SET completed=1 WHERE id=1')
      else s.run('UPDATE training_sessions SET completed=? WHERE id=?',dateCN(),t.id)
    }else{
      const manual=action==='training.record'
      permit(manual?role===admin:action==='checkin'&&(role===member||role===teacher))
      const type=manual?input.type:role===teacher?'teacher':'member'
      const person=manual?input.person:role===member?personId:role
      if(role===member)permit((!Object.hasOwn(input,'person')||input.person===person)&&
        (!Object.hasOwn(input,'personId')||input.personId===person))
      check(['teacher','member'].includes(type),'请选择签到身份')
      const staff=type==='teacher'
      permit(staff?person===t.coachId:t.roster.includes(person))
      if(t.id===1&&manual)permit(person===(staff?teacher:member))
      const rate=staff?library(s).coaches.find(c=>c.id===person).rate:null
      if(staff)ensureOpen(s,person,t.date.slice(0,7))
      s.run('INSERT OR IGNORE INTO training_sign VALUES(?,?,?,?,?,?,?)',t.id,person,type,dateCN(),role,
        staff?t.hours:null,rate)
      // The original flag represents M001 only. All counts use training_sign.
      if(t.id===1&&(staff||person===member))
        s.run(staff?'UPDATE training SET teacher=1 WHERE id=1':'UPDATE training SET member=1 WHERE id=1')
    }
  }
  const result=t.id===1?s.training():sessions(s).find(r=>r.id===t.id)
  if(role===member&&action==='checkin')result.member=true
  return result
}
function confirm(s,input){
  permit(input.role===admin)
  const {person,period,lineIds}=input
  const {coaches}=library(s)
  const list=sessions(s)
  const bill=payroll(s,coaches,list).find(r=>r.person===person&&r.period===period)
  check(bill&&!bill.confirmedAt,'该月暂无已完成授课或已经确认',409)
  check(!list.some(t=>t.coachId===person&&t.date.startsWith(period)&&!t.completed),'该教练本月仍有未完成的排课，完成后再确认月结',409)
  check(bill.lineIds===lineIds,'签到明细已变化，请刷新后核对',409)
  check(bill.amount!=null,'缺少签到时费率，暂不能确认')
  s.run('INSERT INTO training_payroll VALUES(?,?,?,?,?,?)',person,period,lineIds,bill.hours,bill.amount,dateCN())
  return {period,person,amount:bill.amount}
}
function act(s,input,personId=input.role){
  switch(input.action){
    case 'training.profile':return profile(s,input)
    case 'training.certificate':return certificate(s,input)
    case 'training.apply':return apply(s,input)
    case 'training.review':return review(s,input)
    case 'training.schedule':return schedule(s,input)
    case 'training.confirm':return confirm(s,input)
    case 'training.cost':case 'training.notify':case 'training.complete':case 'training.record':
    case 'notify':case 'complete':case 'checkin':return sessionAction(s,input,personId)
    default:check(false,'未识别的训练操作')
  }
}
module.exports={init,reset,info,act}
