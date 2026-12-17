'use strict'

const {C,year,cents,dateCN}=require('./store')
const {trainingDates}=require('./public/training-dates.js')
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
  const sessionSchema=`CREATE TABLE IF NOT EXISTS training_sessions (
      id INTEGER PRIMARY KEY CHECK(id>=2), clubId TEXT NOT NULL, title TEXT NOT NULL,
      date TEXT NOT NULL, slot TEXT NOT NULL, venueId TEXT NOT NULL, location TEXT NOT NULL,
      course TEXT NOT NULL, coachId TEXT, hours REAL NOT NULL, notified TEXT, completed TEXT,
      series INTEGER, cancelledAt TEXT
    );`
  // Only active occurrences hold their venue, club and (optional) coach.
  // Keep the cancelled rows and their IDs for audit and for older sign-in links.
  const indexes=['venueId','coachId','clubId'].map(key=>
    `CREATE UNIQUE INDEX IF NOT EXISTS reserved_${key} ON training_sessions(date,slot,${key}) WHERE cancelledAt IS NULL;`).join('\n')
  const columns=s.all('PRAGMA table_info(training_sessions)')
  const hasCancellation=columns.some(c=>c.name==='cancelledAt')
  if(columns.length&&(!hasCancellation||columns.some(c=>c.name==='coachId'&&c.notnull))){
    s.transaction(()=>s.db.exec(`ALTER TABLE training_sessions RENAME TO training_sessions_old;
      ${sessionSchema}
      INSERT INTO training_sessions SELECT *${hasCancellation?'':',NULL'} FROM training_sessions_old;
      DROP TABLE training_sessions_old;
      ${indexes}`))
  }
  if(!s.all('PRAGMA table_info(training)').some(c=>c.name==='cancelledAt'))
    s.db.exec('ALTER TABLE training ADD COLUMN cancelledAt TEXT')
  s.db.exec(`CREATE TABLE IF NOT EXISTS training_staff (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, courses TEXT NOT NULL,
      rate INTEGER, targetSessions INTEGER, targetHours REAL
    );
    CREATE TABLE IF NOT EXISTS coach_accounts (
      coachId TEXT PRIMARY KEY REFERENCES training_staff(id) ON DELETE CASCADE,
      memberId TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS training_cert_meta (
      id INTEGER PRIMARY KEY REFERENCES certificates(id) ON DELETE CASCADE, issuer TEXT, issued TEXT
    );
    ${sessionSchema}
    ${indexes}
    CREATE TABLE IF NOT EXISTS training_trials (sessionId INTEGER PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS training_series_keys (
      series INTEGER PRIMARY KEY, publicKey TEXT NOT NULL DEFAULT (lower(hex(randomblob(16))))
    );
    INSERT OR IGNORE INTO training_series_keys(series)
      SELECT series FROM training_sessions WHERE series IS NOT NULL GROUP BY series HAVING count(*)>1;
    CREATE TABLE IF NOT EXISTS training_cancellation_notices (
      person TEXT NOT NULL, sessionId INTEGER NOT NULL, readAt TEXT, PRIMARY KEY(person,sessionId)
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
  // Older stores listed only open sessions. Preserve their published scope
  // once, then let new sessions default to open when first announced.
  if(!s.all('PRAGMA table_info(training_trials)').some(c=>c.name==='enabled')){
    s.transaction(()=>s.db.exec(`ALTER TABLE training_trials ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
      INSERT OR IGNORE INTO training_trials(sessionId,enabled)
        SELECT id,0 FROM training WHERE notified=1
        UNION ALL SELECT id,0 FROM training_sessions WHERE notified IS NOT NULL;`))
  }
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
    DELETE FROM training_cancellation_notices;DELETE FROM training_trials;DELETE FROM training_series_keys;
    DELETE FROM training_requests;DELETE FROM training_sessions;DELETE FROM training_sign;DELETE FROM training_costs;DELETE FROM training_payroll;`)
}

function library(s){
  const original=rawTeacher(s)
  const rows=new Map()
  const people=new Map(s.seed.person.map(p=>[p.id,p]))
  const get=id=>{
    if(!rows.has(id))rows.set(id,{id,name:'匿名档案 '+id,kind:'待确认',courses:[],rate:null,
      candidate:!!people.get(id)?.coach_candidate,clubIds:[],certificates:[],source:'台账导入'})
    return rows.get(id)
  }
  Object.assign(get(teacher),{name:s.people.find(p=>p.id===teacher).name,kind:original.kind,courses:original.courses,
    rate:cents(original.hourly_rate),clubIds:original.club_ids,source:'演示数据'})
  for(const p of people.values())if(p.coach_candidate)get(p.id)
  for(const c of s.seed.certificate){
    const profile=get(c.person_id)
    profile.certificates.push({id:c.id,name:c.name,issuer:c.issuer,issued:c.issue_date||c.issue_date_raw,
      row:c.source_row,clubIds:c.club_ids,source:'台账导入'})
    profile.clubIds=[...new Set(profile.clubIds.concat(c.club_ids))]
  }
  // Keep existing coach identities and club affiliations when moving the ledger.
  for(const lesson of s.seed.teaching){
    for(const id of lesson.coach_ids){
      const profile=get(id)
      profile.clubIds=[...new Set(profile.clubIds.concat(lesson.club_ids))]
    }
  }
  for(const item of s.all(`SELECT a.id,a.name,a.kind,a.courses,a.rate,b.memberId FROM training_staff a
    LEFT JOIN coach_accounts b ON b.coachId=a.id ORDER BY a.id`)){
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
  return {coaches:[...rows.values()]}
}
function sessionRows(s){
  const legacy=s.training()
  // Count dates per time slot before removing cancelled or private occurrences.
  // Several times on a single date are not a recurring training.
  return [{id:1,...legacy,clubId:C,venueId:'V01',slot:legacy.time,course:rawTeacher(s).courses[0],coachId:teacher,
    eventId:null,eventName:null,teachingUnit:null,series:null,recurring:false,frequency:null},
    ...s.all(`SELECT t.*, r.id AS requestId, r.applicant,
      CASE WHEN count(t.series) OVER batch < 2 THEN NULL
        WHEN julianday(max(t.date) OVER batch)-julianday(min(t.date) OVER batch)=count(t.series) OVER batch-1 THEN 'daily'
        ELSE 'weekly' END AS frequency,
      json_extract(r.form,'$.eventId') AS eventId, json_extract(r.form,'$.eventName') AS eventName,
      json_extract(r.form,'$.teachingUnit') AS teachingUnit, json_extract(r.form,'$.coachName') AS coachName
      FROM training_sessions t
      LEFT JOIN training_requests r ON t.series=r.series
      WINDOW batch AS (PARTITION BY t.series,t.slot) ORDER BY t.date,t.slot`).map(t=>({...t,
      recurring:!!t.frequency,notifiedAt:t.notified,completedAt:t.completed,notified:!!t.notified,completed:!!t.completed,time:t.slot}))]
}
function sessions(s,all=sessionRows(s)){
  const list=all.filter(t=>!t.cancelledAt)
  const signs=s.all('SELECT * FROM training_sign ORDER BY sessionId,person')
  const costs=new Map(s.all('SELECT * FROM training_costs').map(row=>[row.sessionId,row]))
  const privateSessions=new Set(s.all('SELECT sessionId FROM training_trials WHERE enabled=0').map(r=>r.sessionId))
  const registered=require('./directory').roster(s).memberships
  for(const t of list){
    t.allowTrial=t.notified&&!t.completed&&!privateSessions.has(t.id)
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
    statements.get(key).lines.push({sessionId:t.id,date:t.date,title:t.title,course:t.course,
      clubId:t.clubId,eventId:t.eventId,eventName:t.eventName,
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
  const {coaches}=library(s)
  const all=sessionRows(s)
  const list=sessions(s,all)
  const cancelled=all.filter(t=>t.cancelledAt)
    .map(({id,title,date,slot,location,clubId,notified,requestId,cancelledAt})=>
      ({id,title,date,slot,time:slot,location,clubId,notified,requestId:requestId??null,cancelledAt}))
    .sort((a,b)=>b.cancelledAt.localeCompare(a.cancelledAt)||b.id-a.id)
  const statements=payroll(s,coaches,list)
  const m=coaches.find(c=>c.id===teacher)
  const signed=list.filter(t=>t.coachId===teacher&&t.teacher)
  const coach={name:m.name,course:m.courses.join('、'),rate:m.rate,
    hours:sum(signed,'hours'),sessions:signed.length,fee:signed.some(t=>t.instructionEstimate==null)?null:sum(signed,'instructionEstimate'),
    completedSessions:m.sessions,completedHours:m.hours,
    certificates:m.certificates.map(({id,name})=>({id,name})).sort((a,b)=>b.id-a.id)}
  const rows=list.filter(t=>t.completed).map(t=>({
    club_id:t.clubId,year,month:Number(t.date.slice(5,7)),sessions:1,hours:t.hours,attendances:t.attendances,
    cost:t.cost,sessionId:t.id,memberIds:t.signs.filter(r=>r.type==='member').map(r=>r.person),数据来源:'演示数据'
  }))
  const history=s.seed.training_month.filter(r=>r.year===year&&r.month<=6).map(r=>({...r,cost:cents(r.cost)}))
  const trainingHub={coaches,sessions:list,cancelled,requests:trainingRequests(s,all),statements,history,rows,year}
  return {training:s.training(),coach,trainingHub,rows}
}

function profile(s,input){
  permit(input.role===admin)
  const {coaches}=library(s)
  const previous=input.id&&coaches.find(c=>c.id===input.id)
  check(!input.id||previous,'未找到档案')
  const id=previous?.id||'D-'+String(s.one("SELECT count(*) AS n FROM training_staff WHERE id LIKE 'D-%'").n+1).padStart(3,'0')
  const name=previous?.name||text(input.name,24,'演示称呼')
  const {supplierKey,ensureSupplier}=require('./directory')
  check(previous||!coaches.some(c=>supplierKey(c.name)===supplierKey(name)),'该名称已绑定教练档案，请编辑原档案或填写可区分的称呼')
  check(!/\d{7}/.test(name),'请使用不含联系方式的虚构称呼')
  const {kind,rate}=input
  check(['内部培养','外聘'].includes(kind),'请选择教练类型')
  check(Array.isArray(input.courses)&&input.courses.length>0&&input.courses.length<=20,'请填写 1–20 门课程')
  const courses=[...new Set(input.courses.map(course=>text(course,40,'可教课程')))]
  check(validMoney(rate),'请填写有效课时费率，公益授课可填 0')
  // Leave the retired target columns untouched in existing stores.
  s.run(`INSERT INTO training_staff (id,name,kind,courses,rate) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    kind=excluded.kind,courses=excluded.courses,rate=excluded.rate`,id,name,kind,JSON.stringify(courses),rate)
  ensureSupplier(s,name)
  if(Object.hasOwn(input,'memberId')){
    check(id!==teacher,'固定教练已关联演示会员，不可更改')
    const account=typeof input.memberId==='string'?input.memberId.trim():null
    check(account!==null,'请填写有效会员编号')
    if(account){
      check(account!==teacher&&!s.one('SELECT 1 FROM coach_accounts WHERE memberId=? AND coachId<>?',account,id),'该会员已绑定其他教练档案')
      require('./directory').demoPerson(s,member,account)
      s.run('INSERT INTO coach_accounts VALUES(?,?) ON CONFLICT(coachId) DO UPDATE SET memberId=excluded.memberId',id,account)
    }else s.run('DELETE FROM coach_accounts WHERE coachId=?',id)
  }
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
function canManage(s,role,t){
  return role===admin||role===lead&&t.clubId===require('./directory').managedClub(s,role).id
}
function ensureOpen(s,person,period){
  check(!s.one('SELECT 1 FROM training_payroll WHERE person=? AND period=?',person,period),
    '这位教师当月的核算单已确认，请选择其他月份或教练',409)
}
// Linking an approved activity supplies context only. Instructors belong to the training.
function linkedEvent(s,input){
  check(input.eventId==null||typeof input.eventId==='string','请选择对应活动')
  const eventId=input.eventId?.trim()||''
  const event=eventId?s.getOrder(eventId):null
  if(eventId){
    check(event&&!event.isSample,'请选择已通过预算审批的活动',409)
    check(event.clubId===input.clubId,'仅可关联本人负责的俱乐部活动',403)
    check(event.status==='报名中','关联活动尚未通过预算审批或已结束，请重新选择',409)
  }
  return {eventId,eventName:event?.name||''}
}
// Validate both at submission and at approval. Pending requests do not hold
// a slot, add sessions to the ledger, or notify members.
function plan(s,input,link){
  const {clubId,venueId,hours,date:first}=input
  check(s.seed.club.some(c=>c.active&&c.id===clubId),'请选择俱乐部')
  check(input.allowTrial===undefined||typeof input.allowTrial==='boolean','请检查训练报名范围')
  const title=text(input.title,60,'训练名称')
  check(input.useCoach===undefined||typeof input.useCoach==='boolean','请选择是否安排授课')
  const coachId=link&&input.useCoach===false?null:input.coachId||null
  const teachingUnit=link&&input.useCoach!==false&&input.teachingUnit?text(input.teachingUnit,80,'授课单位'):null
  check(!coachId||!teachingUnit,'授课教练和授课单位只能指定一项')
  check(!teachingUnit||!/[\r\n]/.test(teachingUnit),'请填写单个授课单位名称')
  check(input.useCoach!==true||coachId||teachingUnit,'请选择本次训练的授课教练或授课单位')
  const coach=coachId?library(s).coaches.find(c=>c.id===coachId):null
  let course=title
  if(coachId){
    course=input.course||coach?.courses[0]
    check(coach?.active&&coach.courses.includes(course),'请从库中选择已确认的教练及其可教课程')
  }
  check(typeof hours==='number'&&Number.isInteger(hours*2)&&hours>=0.5&&hours<=24,'课时按 0.5 递增，至多 24 课时')
  const {days,endDate,frequency,error}=trainingDates(input)
  check(!error,error)
  const leisure=require('./leisure')
  const selected=input.slots===undefined?[input.slot]:input.slots
  check(Array.isArray(selected)&&selected.length>0,'请至少选择一个预约时段')
  // Use venue order for the approval record, duplicate checks and session IDs.
  const slots=leisure.slots.filter(slot=>selected.includes(slot))
  check(slots.length===selected.length,'请选择有效且不重复的预约时段')
  const {name:location}=leisure.assertAvailable(s,{venueId,days,slots})
  const busy=new Set(sessionRows(s).filter(t=>!t.cancelledAt&&(t.clubId===clubId||coachId&&t.coachId===coachId))
    .map(t=>t.date+' '+t.slot))
  for(const day of days){
    if(coachId)ensureOpen(s,coachId,day.slice(0,7))
    for(const slot of slots)check(!busy.has(day+' '+slot),
      `${day} ${slot} 演示排期冲突，教师或俱乐部已有安排`,409)
  }
  // Retain the stored single-slot shape so old pending applications still match.
  return {clubId,title,date:first,days,endDate,frequency,...(slots.length===1?{slot:slots[0]}:{slots}),venueId,location,course,hours,
    allowTrial:input.allowTrial!==false,...(link?
      {...link,useCoach:!!(coachId||teachingUnit),coachId,coachName:coach?.name??null,teachingUnit}:
      {coachId,...amounts(input)})}
}
function setTrial(s,id,enabled){
  if(enabled)s.run('DELETE FROM training_trials WHERE sessionId=?',id)
  else s.run(`INSERT INTO training_trials(sessionId,enabled) VALUES(?,0)
    ON CONFLICT(sessionId) DO UPDATE SET enabled=0 WHERE enabled<>0`,id)
}
function schedule(s,input,link){
  permit(input.role===admin)
  const p=plan(s,input,link)
  const first=s.one('SELECT COALESCE(MAX(id),1)+1 AS n FROM training_sessions').n
  // Every occurrence and the review decision are in the caller's transaction.
  const ids=[],slots=p.slots??[p.slot]
  const notified=input.notify===true?dateCN():null
  for(const day of p.days)for(const slot of slots){
    const id=first+ids.length
    s.run(`INSERT INTO training_sessions(id,clubId,title,date,slot,venueId,location,course,coachId,hours,notified,completed,series)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,id,p.clubId,p.title,day,slot,p.venueId,p.location,
      p.course,p.coachId,p.hours,notified,null,first)
    if(!p.allowTrial)setTrial(s,id,false)
    if(!link)cost(s,id,p)
    ids.push(id)
  }
  // Keep a stable public grouping key even if the first occurrence is never opened.
  if(ids.length>1)s.run('INSERT INTO training_series_keys(series) VALUES(?)',first)
  return {ids}
}
// Preserve later cancellations, changes to the signup scope and existing venue bookings.
function seedTrialTraining(s){
  const clubId='C06', date='2026-12-21', slot='18:00–19:30'
  if(s.one('SELECT 1 FROM training_sessions WHERE clubId=? AND date=? AND slot=?',clubId,date,slot))return
  try{
    schedule(s,{role:admin,clubId,date,slot,venueId:'V04',title:'羽毛球基础步法训练',hours:2,weeks:1,notify:true})
  }catch(error){
    if(error.status===409)return
    throw error
  }
}
function trainingRequests(s,list){
  return s.all('SELECT * FROM training_requests ORDER BY submittedAt DESC,id DESC').map(({form,...row})=>{
    const data=JSON.parse(form)
    if(data.endDate===undefined)Object.assign(data,trainingDates(data))
    return {...row,...data,ids:list.filter(t=>t.requestId===row.id).map(t=>t.id)}
  })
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
  const club=require('./directory').requireClub(s,input.role,input.clubId)
  input={...input,clubId:club.id}
  let {requestId}=input
  if(requestId!=null){
    const row=requestById(s,input)
    const previous=JSON.parse(row.form)
    permit(row.applicant===input.role&&previous.clubId===club.id)
    check(row.status==='已退回','仅可修改已退回的训练申请',409)
    if(input.allowTrial===undefined)input.allowTrial=previous.allowTrial
  }
  const application=plan(s,input,linkedEvent(s,input))
  // Suggestions stay on the application. Only the actual instructor goes into the schedule.
  for(const [key,limit,label] of [['suggestedCoachName',60,'建议教练姓名'],['suggestedCoachUnit',80,'建议教练所在单位']]){
    const value=input[key]
    if(value==null||typeof value==='string'&&!value.trim())continue
    application[key]=text(value,limit,label)
    check(!/[\r\n]/.test(application[key]),label+'请填写单行文字')
  }
  const form=JSON.stringify(application)
  // Compare actual days, ignoring optional notes and legacy representations of the date range.
  const ignored="'$.weeks','$.endDate','$.frequency','$.allowTrial','$.suggestedCoachName','$.suggestedCoachUnit'"
  check(!s.one(`SELECT id FROM training_requests WHERE status='待审批'
    AND json_remove(form,${ignored})=json_remove(?,${ignored})`,form),
    '同一训练已提交审批，请勿重复提交',409)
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
  let ids=[]
  if(input.approve){
    const form=JSON.parse(row.form)
    require('./directory').requireClub(s,row.applicant,form.clubId)
    // Older stored requests have no eventId and keep their original coach and costs.
    const link=Object.hasOwn(form,'eventId')?linkedEvent(s,form):null
    ids=schedule(s,{...form,role:admin,notify:true},link).ids
  }
  s.run('UPDATE training_requests SET status=?,note=?,reviewedAt=?,series=? WHERE id=?',
    status,note,dateCN(),ids[0]??null,row.id)
  return {requestId:row.id,status,ids}
}
function cancelTraining(s,t){
  permit(canManage(s,lead,t))
  check(!t.completed,'已结束的训练不能取消',409)
  check(!t.teacher&&!s.one("SELECT 1 FROM coach_proofs WHERE kind='training' AND ref=?",String(t.id)),
    '已登记教练签到或凭证的训练不能取消',409)
  const cancelledAt=dateCN()
  if(t.id===1)s.run('UPDATE training SET cancelledAt=? WHERE id=1',cancelledAt)
  else s.run('UPDATE training_sessions SET cancelledAt=? WHERE id=?',cancelledAt,t.id)
  // Freeze the original audience. Joining later must not replay old cancellations.
  const recipients=t.notified?[...new Set([...t.roster,
    ...s.all('SELECT person FROM training_registrations WHERE sessionId=?',t.id).map(r=>r.person)])]:[]
  for(const person of recipients)s.run('INSERT INTO training_cancellation_notices(person,sessionId) VALUES(?,?)',person,t.id)
  return {sessionId:t.id,cancelledAt,notified:t.notified,noticeCount:recipients.length}
}
function acknowledgeCancellation(s,input,personId){
  const {sessionId}=input
  permit(input.role===member&&personId===(input.demoMember??member)&&
    !['person','personId','member','memberId'].some(key=>Object.hasOwn(input,key)))
  check(Number.isSafeInteger(sessionId)&&sessionId>0,'请选择训练取消通知')
  const row=s.one('SELECT readAt FROM training_cancellation_notices WHERE person=? AND sessionId=?',personId,sessionId)
  check(row,'未找到本人对应的训练取消通知',404)
  const readAt=row.readAt||dateCN()
  if(!row.readAt)s.run('UPDATE training_cancellation_notices SET readAt=? WHERE person=? AND sessionId=?',readAt,personId,sessionId)
  return {sessionId,readAt}
}
function finishTraining(s,input,t){
  permit(input.role===lead&&canManage(s,lead,t))
  const attach=input.action==='training.attachProof'
  if(attach)check(t.completed&&t.teacher,'仅已完成且有教练签到记录的训练可补交凭证',409)
  else check(!t.completed,'本场训练已完成',409)
  const coach=t.coachId&&library(s).coaches.find(c=>c.id===t.coachId)
  if(t.coachId){
    check(coach,'未找到本场教练档案',404)
    if(!attach)ensureOpen(s,t.coachId,t.date.slice(0,7))
  }
  if(coach||t.teachingUnit){
    require('./coach-proof').save(s,{kind:'training',id:t.id,proof:input.coachProof,
      expectedName:coach?.name,teachingUnit:t.teachingUnit})
  }else check(!input.coachProof,'本场未安排授课，无需提交教练打卡凭证')
  // 历史场次只补照片，已签课时与当时费率（含已月结的数据）保持原样。
  if(attach)return
  const at=dateCN()
  if(coach&&!t.teacher)s.run("INSERT INTO training_sign VALUES(?,?,'teacher',?,?,?,?)",
    t.id,t.coachId,at,input.role,t.hours,coach.rate)
  if(t.id===1)s.run('UPDATE training SET teacher=1,completed=1 WHERE id=1')
  else s.run('UPDATE training_sessions SET completed=? WHERE id=?',at,t.id)
}
function sessionAction(s,input,personId){
  const {role,action,sessionId=1}=input
  if(action==='training.cancel'){
    permit(role===lead)
    check(Number.isSafeInteger(input.sessionId)&&input.sessionId>0,'请选择要取消的训练场次')
  }
  const row=sessionRows(s).find(r=>r.id===sessionId)
  check(row,'未找到训练场次',404)
  check(!row.cancelledAt,'本场训练已取消',409)
  const [t]=sessions(s,[row])
  if(action==='training.cancel')return cancelTraining(s,t)
  const management=canManage(s,role,t)
  if(action==='training.trial'){
    permit(role===lead&&management)
    check(Number.isSafeInteger(input.sessionId)&&typeof input.allowTrial==='boolean','请选择训练场次和报名范围')
    check(t.notified&&!t.completed,'仅能调整已通知且未结束的训练',409)
    setTrial(s,t.id,input.allowTrial)
    return {sessionId:t.id,allowTrial:input.allowTrial}
  }
  if(action==='training.cost'){
    permit(management)
    return cost(s,t.id,input)
  }
  if(action==='complete'||action==='training.complete'||action==='training.attachProof'){
    finishTraining(s,input,t)
  }else if(action==='notify'||action==='training.notify'){
    permit(management)
    check(!t.completed,'本场训练已完成',409)
    if(t.id===1)s.run('UPDATE training SET notified=1 WHERE id=1')
    else s.run('UPDATE training_sessions SET notified=COALESCE(notified,?) WHERE id=?',dateCN(),t.id)
  }else{
    const manual=action==='training.record'
    const leading=role===lead&&management&&personId===lead
    permit(manual?role===admin&&input.type==='member':action==='checkin'&&(role===member||leading))
    check(!t.completed,'本场训练已完成',409)
    check(t.notified,'请先发送模拟站内训练通知')
    const person=manual?input.person:personId
    if(!manual)permit((!Object.hasOwn(input,'person')||input.person===person)&&
      (!Object.hasOwn(input,'personId')||input.personId===person))
    const registered=role===member&&require('./session-roster').trainingRegistered(s,t.id,person)
    permit(leading||t.roster.includes(person)||registered)
    if(t.id===1&&manual)permit(person===member)
    if(role===member)check(registered,'请先报名本场训练，再签到',409)
    const signed=s.run("INSERT OR IGNORE INTO training_sign VALUES(?,?,'member',?,?,NULL,NULL)",t.id,person,dateCN(),role)
    // The original flag represents M001 only. All counts use training_sign.
    if(signed.changes&&t.id===1&&person===member)s.run('UPDATE training SET member=1 WHERE id=1')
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
  check(!list.some(t=>t.coachId===person&&t.date.startsWith(period)&&!t.completed),'该教练本月仍有未完成的排课，完成后再确认课时',409)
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
    case 'training.ackCancellation':return acknowledgeCancellation(s,input,personId)
    case 'training.trial':case 'training.cost':case 'training.notify':case 'training.complete':case 'training.attachProof':case 'training.record':case 'training.cancel':
    case 'notify':case 'complete':case 'checkin':return sessionAction(s,input,personId)
    default:check(false,'未识别的训练操作')
  }
}
module.exports={init,reset,info,act,library,seedTrialTraining}
