'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {perform}=require('./actions')
const {C}=require('./store')
const {balance}=require('./state')
const {catalogue}=require('./directory')
const training=require('./training')
const leisure=require('./leisure')

const lead='M002',coachId='M003',admin='M004'
const date='2026-12-16',venueId='V01',course='合唱排练'

function isExampleSession(s,sessionId){
  return !!s.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='review_examples'")&&
    !!s.one('SELECT 1 FROM review_examples WHERE sessionId=?',sessionId)
}

function availableSlot(s,hub){
  const busy=new Set(leisure.info(s).occupied.filter(r=>r.date===date&&r.venueId===venueId).map(r=>r.slot))
  for(const t of hub.sessions){
    if(t.date===date&&(t.clubId===C||t.coachId===coachId))busy.add(t.slot)
  }
  // Leave a user's pending request approvable even though it has no reservation yet.
  for(const r of hub.requests){
    if(r.status==='待审批'&&r.days.includes(date)&&(r.venueId===venueId||r.clubId===C||r.coachId===coachId))
      for(const slot of r.slots||[r.slot])busy.add(slot)
  }
  return ['10:30–12:00',...leisure.slots].find(slot=>!busy.has(slot))
}

function completedTraining(s,image){
  const {trainingHub:hub}=training.info(s)
  const coach=hub.coaches.find(c=>c.id===coachId&&c.active&&c.courses.includes(course))
  if(!coach||hub.statements.some(b=>b.person===coachId&&b.period===date.slice(0,7)&&b.confirmedAt))return
  const slot=availableSlot(s,hub)
  if(!slot)return
  const location=leisure.venues(s).find(v=>v.id===venueId).name
  // The rehearsal has its own instructor and uses the normal review and attendance flow.
  const form={title:'合唱分声部排练',clubId:C,date,endDate:date,days:[date],frequency:'daily',
    slot,venueId,location,course,coachId,coachName:coach.name,hours:2,allowTrial:true}
  const requestId=s.run(`INSERT INTO training_requests(applicant,form,status,submittedAt)
    VALUES(?,?,'待审批','2026-12-10 09:00:00')`,lead,JSON.stringify(form)).lastInsertRowid
  const {ids:[id]}=perform(s,{action:'training.review',role:admin,requestId,approve:true,note:'同意分声部排练，按计划开展。'})
  // Use the original demonstration roster only, never imported people or the user's account.
  const members=s.seed.membership.filter(m=>m.数据来源==='演示数据'&&m.club_id===C&&
    m.person_id!==coachId&&!Object.hasOwn(s.roles,m.person_id)&&m.join_date<=date&&(!m.leave_date||m.leave_date>=date))
  for(const demoMember of [...new Set(members.map(m=>m.person_id))].slice(0,8)){
    perform(s,{role:'M001',demoMember,action:'roster.signup',kind:'training',id})
    perform(s,{role:'M001',demoMember,action:'attendance.sign',kind:'training',id})
  }
  image??='data:image/jpeg;base64,'+fs.readFileSync(path.join(__dirname,'demo-assets','choir-rehearsal.jpg')).toString('base64')
  perform(s,{role:lead,action:'training.complete',sessionId:id,coachProof:{name:coach.name,image}})

  // Keep the simulated timestamps on the rehearsal date regardless of when the app starts.
  const approved='2026-12-11 10:00:00'
  const [start,end]=slot.split('–').map(time=>date+' '+time+':00')
  s.run('UPDATE training_requests SET reviewedAt=? WHERE id=?',approved,requestId)
  s.run('UPDATE training_sessions SET notified=?,completed=? WHERE id=?',approved,end,id)
  s.run("UPDATE training_registrations SET registeredAt='2026-12-12 09:00:00' WHERE sessionId=?",id)
  s.run('UPDATE training_sign SET signedAt=? WHERE sessionId=?',start,id)
  s.run("UPDATE attendance_mark SET at=? WHERE kind='training' AND target=?",start,String(id))
  s.run("UPDATE coach_proofs SET at=? WHERE kind='training' AND ref=?",end,String(id))
  s.run("INSERT INTO review_examples(kind,sessionId) VALUES('training',?)",id)
}

function pendingEvent(s){
  const capacity=30
  const quote=catalogue(s,true).prices.find(p=>p.id==='PRC-DEMO-001'&&p.price===2000)
  const lines=[
    {category:'保险费',unit:'人',quantity:capacity,unitPrice:2000,amount:capacity*2000,
      priceId:quote?.id,remark:'每人一份活动意外保险，按演示报价 20 元/人预估，按最终名单投保。'},
    {category:'补给费',unit:'瓶',quantity:capacity,unitPrice:200,amount:capacity*200,
      remark:'饮用水每人一瓶，按 2 元/瓶估算。'},
    {category:'活动物资',unit:'份',quantity:capacity,unitPrice:200,amount:capacity*200,
      remark:'每人一份合唱谱，每份 4 页，按黑白打印 0.5 元/页估算。'}
  ]
  if(balance(s,s.orders(),C).available<lines.reduce((total,line)=>total+line.amount,0))return
  const {id}=perform(s,{action:'submit',role:lead,clubId:C,name:'迎新年合唱交流会',activityType:'组织',level:'公司级',
    organizer:'永联文体俱乐部',implementer:'合唱俱乐部',handler:s.names[lead],
    date:'2026-12-30',startTime:'18:30',endDate:'2026-12-30',endTime:'20:00',deadline:'2026-12-28T18:00',
    location:'永卓文体生活馆',capacity,allowTrial:true,plannedParticipants:capacity,plannedPerformers:12,
    attendees:'合唱俱乐部演唱成员 12 人，另邀 18 名会员参与交流，开放跨俱乐部体验。',
    purpose:'展示本年度合唱排练成果，让初次参加的会员体验分声部合唱，征集新年排练曲目。',
    plan:[
      `12 月 28 日报名截止后，${s.names[lead]}核对名单、办理保险，确认场地和音响安排。各声部长准备曲谱。`,
      '18:30–18:45 签到、发放曲谱，按声部分组热身。',
      '18:45–19:10 合唱团演唱两首曲目，各声部长示范呼吸和声部配合。',
      '19:10–19:45 体验会员加入各声部练习，共同完成一首新年合唱曲。',
      '19:45–20:00 征集曲目建议、合影，各声部长清点人数并整理场地。',
      '负责人提前检查用电和疏散通道，现场控制在 30 人以内。场地及音响沿用馆内设施，不另计费。'
    ].join('\n'),lines})
  s.run("INSERT INTO review_examples(kind,orderId) VALUES('event',?)",id)
}

function seedReviewExamples(s,image){
  // Follow stable IDs through approval, rejection and edits. A demo reset deletes
  // the underlying records and cascades to the markers, allowing a fresh seed.
  s.db.exec(`CREATE TABLE IF NOT EXISTS review_examples(
    kind TEXT PRIMARY KEY, sessionId INTEGER REFERENCES training_sessions(id) ON DELETE CASCADE,
    orderId TEXT REFERENCES orders(id) ON DELETE CASCADE)`)
  // perform() normally starts its own transaction. All actions here share the
  // outer transaction with their marker, so no partial sample can survive.
  const tx={...s,transaction:fn=>fn()}
  s.transaction(()=>{
    if(!s.one("SELECT 1 FROM review_examples WHERE kind='training'"))completedTraining(tx,image)
  })
  s.transaction(()=>{
    if(!s.one("SELECT 1 FROM review_examples WHERE kind='event'"))pendingEvent(tx)
  })
}

module.exports={seedReviewExamples,isExampleSession}
