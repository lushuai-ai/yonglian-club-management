'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const training=require('../training')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const image=require('./fixtures/coach-photo.cjs')

const lead='M002',member='M001',teacher='M003',admin='M004'
function fixture(t){
  const store=openStore(':memory:')
  t.after(()=>store.db.close())
  return {
    store,
    act:(role,action,fields={})=>perform(store,{role,action,...fields}),
    state:()=>snapshot(store)
  }
}
const schedule={
  title:'常规排练',coachId:teacher,clubId:'C21',course:'合唱排练',date:'2026-11-03',
  weeks:2,hours:2,venueId:'V01',slot:'18:00–19:30',notify:true,
  venueFee:20000,instructionFee:24000,otherCost:0
}
function approveSchedule(act,fields=schedule){
  const {requestId}=act(lead,'training.apply',fields)
  return act(admin,'training.review',{requestId,approve:true})
}
const proposal={name:'合唱交流演出',date:'2026-12-26',lines:[{category:'保险费',amount:1000}]}
function approvedActivity(act,teaching={coachId:teacher}){
  const {id}=act(lead,'submit',proposal)
  act(admin,'review',{id,approve:true,...teaching})
  return id
}

test('日常训练忽略自填授课和费用，不同队同一时段可各自训练，无人签到也可直接完成',t=>{
  const {act,state,store}=fixture(t)
  const {ids:[sessionId]}=approveSchedule(act,{...schedule,teachingUnit:'自行指定',coachName:'自填姓名'})
  const request=state().trainingHub.requests[0]
  assert.equal(request.eventId,'')
  assert.equal(request.useCoach,false)
  assert.equal(request.course,schedule.title)
  for(const field of ['coachId','coachName','teachingUnit'])assert.equal(request[field],null)
  for(const field of ['venueFee','instructionFee','otherCost'])assert.equal(Object.hasOwn(request,field),false)
  assert.equal(store.one('SELECT count(*) AS n FROM training_costs').n,0)
  const assignment=store.seed.role_assignment.find(r=>r.person_id===lead)
  assignment.club_id='C02'
  const {ids}=approveSchedule(act,{...schedule,clubId:'C02',venueId:'V02',eventId:'',coachId:null,course:null})
  assert.equal(ids.length,2)
  assignment.club_id='C21'
  assert.throws(()=>act(lead,'training.complete',{sessionId,coachProof:{name:'冒名教练',image}}),/未安排授课/)
  act(lead,'training.complete',{sessionId})
  assert.throws(()=>act(lead,'attendance.sign',{kind:'training',id:sessionId}),/已完成/)
  const hub=state().trainingHub
  const session=hub.sessions.find(s=>s.id===sessionId)
  assert.ok(session.completed&&!session.teacher)
  assert.equal(session.attendances,0)
  assert.equal(session.coachId,null)
  assert.equal(session.cost,null)
  assert.deepEqual(hub.statements,[])
})

test('活动授课由已批预算决定，可选课程或不安排教练，已批活动也可以没有授课安排',t=>{
  const {act,state}=fixture(t)
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['合唱排练','发声练习'],rate:12000})
  const eventId=approvedActivity(act)
  const form={...schedule,eventId,coachId:'伪造教练',teachingUnit:'伪造单位',eventName:'伪造活动',course:undefined,weeks:1}
  assert.throws(()=>act(lead,'training.apply',{...form,useCoach:'false'}),{status:400})
  const {ids:[first]}=approveSchedule(act,form)
  const {ids:[second]}=approveSchedule(act,{...form,date:'2026-11-04',course:'发声练习'})
  const {ids:[third]}=approveSchedule(act,{...form,date:'2026-11-05',useCoach:false})
  const other=approvedActivity(act,{})
  const {ids:[fourth]}=approveSchedule(act,{...form,date:'2026-11-06',eventId:other})
  const {requests,sessions}=state().trainingHub
  const byId=id=>sessions.find(t=>t.id===id)
  for(const item of [requests.find(r=>r.ids.includes(first)),byId(first)]){
    assert.equal(item.eventId,eventId)
    assert.equal(item.eventName,proposal.name)
    assert.equal(item.coachId,teacher)
    assert.equal(item.coachName,'陈老师')
    assert.equal(item.teachingUnit,null)
    assert.equal(item.course,'合唱排练')
  }
  assert.equal(byId(first).cost,null)
  assert.equal(byId(second).course,'发声练习')
  assert.equal(byId(third).eventId,eventId)
  assert.equal(byId(third).coachId,null)
  assert.equal(byId(fourth).eventId,other)
  assert.equal(byId(fourth).coachId,null)
})

test('申请仅限本队已批活动，审批复核活动状态及授课安排，异常时整批保留待审',t=>{
  const {act,state,store}=fixture(t)
  const apply=eventId=>act(lead,'training.apply',{...schedule,eventId})
  const {id}=act(lead,'submit',proposal)
  for(const eventId of [id,'TRY-12','未找到'])assert.throws(()=>apply(eventId),{status:409})
  act(admin,'review',{id,approve:true,coachId:teacher})
  const assignment=store.seed.role_assignment.find(r=>r.person_id===lead)
  assignment.club_id='C02'
  assert.throws(()=>act(lead,'training.apply',{...schedule,clubId:'C02',eventId:id}),{status:403})
  assignment.club_id='C21'
  const {requestId}=apply(id)
  const approve=()=>act(admin,'training.review',{requestId,approve:true})
  store.save({...store.getOrder(id),coachId:null,coachName:null,teachingUnit:'音乐学校'},admin,'调整授课安排')
  assert.throws(approve,/授课安排已变更/)
  act(lead,'end',{id})
  assert.throws(approve,/已结束/)
  assert.throws(()=>apply(id),/已结束/)
  const {sessions,requests}=state().trainingHub
  assert.equal(sessions.length,1)
  assert.equal(requests[0].status,'待审批')
})

test('授课单位必须凭实际教练姓名和打卡照片结课，保留凭证且不生成个人月结',t=>{
  const {act,store}=fixture(t)
  const teachingUnit='文体中心'
  const eventId=approvedActivity(act,{teachingUnit})
  const {ids:[sessionId,empty]}=approveSchedule(act,{...schedule,eventId})
  const finish=coachProof=>act(lead,'training.complete',{sessionId,coachProof})
  act(member,'checkin',{sessionId})
  for(const proof of [undefined,{image},{name:'李老师'},{name:'李老师',image:'伪造照片'}]){
    assert.throws(()=>finish(proof),{status:400})
  }
  finish({name:'李老师',image})
  assert.throws(()=>act(lead,'training.complete',{sessionId:empty}),/教练姓名和打卡照片/)
  act(lead,'training.complete',{sessionId:empty,coachProof:{name:'刘老师',image}})
  const hub=snapshot(store,lead).trainingHub
  assert.equal(hub.sessions.find(t=>t.id===empty).coachProof.name,'刘老师')
  assert.equal(hub.sessions.find(t=>t.id===empty).attendances,0)
  const session=hub.sessions.find(s=>s.id===sessionId)
  assert.equal(hub.requests[0].teachingUnit,teachingUnit)
  assert.equal(session.teachingUnit,teachingUnit)
  assert.equal(session.coachId,null)
  assert.equal(session.coachProof.name,'李老师')
  assert.equal(act(admin,'coachProof.view',{kind:'training',id:sessionId}).image,image)
  assert.ok(session.completed&&!session.teacher)
  assert.deepEqual(hub.statements,[])
  assert.deepEqual(session.signs.map(s=>s.type),['member'])
})

test('训练申请与直接排期分权，申请待审不占位，审核发布按俱乐部通知所有场次',t=>{
  const {act,state,store}=fixture(t)
  for(const role of [lead,teacher,member])assert.throws(()=>act(role,'training.schedule',schedule),{status:403})
  for(const role of [teacher,member,admin])assert.throws(()=>act(role,'training.apply',schedule),{status:403})
  const form={...schedule,clubId:'C01',notify:false}
  assert.throws(()=>act(lead,'training.apply',form),{status:403})
  assert.equal(state().trainingHub.requests.length,0)
  store.seed.role_assignment.find(r=>r.person_id===lead).club_id=form.clubId
  const {requestId,status}=act(lead,'training.apply',form)
  assert.equal(status,'待审批')
  assert.throws(()=>act(lead,'training.apply',form),{status:409})
  assert.equal(state().trainingHub.requests[0].id,requestId)
  assert.equal(state().trainingHub.sessions.length,1)
  assert.equal(state().leisure.occupied.some(v=>v.date===form.date),false)
  const response={requestId,approve:true}
  for(const role of [lead,teacher,member])assert.throws(()=>act(role,'training.review',response),{status:403})
  const {ids}=act(admin,'training.review',{...response,clubId:'C02',weeks:4})
  assert.equal(ids.length,2)
  assert.deepEqual(state().trainingHub.requests[0].ids,ids)
  assert.equal(state().trainingHub.requests[0].status,'已通过')
  assert.ok(state().trainingHub.sessions.filter(v=>ids.includes(v.id)).every(t=>
    t.notified&&t.clubId==='C01'&&t.roster.includes(member)&&t.requestId===requestId))
  assert.equal(state().stats.sessions,71)
  assert.throws(()=>act(admin,'training.review',response),{status:409})
  assert.throws(()=>act(lead,'training.apply',{...form,requestId}),{status:409})
  act(lead,'training.cost',{sessionId:ids[0],venueFee:24000})
  store.transaction(store.reset)
  assert.equal(state().trainingHub.requests.length,0)
})
test('退回后保留原因，修改再提交校验版本，审批时场地已占用不产生部分场次',t=>{
  const {act,state,store}=fixture(t)
  const {requestId}=act(lead,'training.apply',schedule)
  const request={requestId,version:1}
  assert.throws(()=>act(admin,'training.review',{...request,approve:false}),/审批意见/)
  act(admin,'training.review',{...request,approve:false,note:'更换时段'})
  const declined=state().trainingHub.requests[0]
  assert.equal(declined.status,'已退回')
  assert.equal(declined.note,'更换时段')
  assert.equal(state().trainingHub.sessions.length,1)
  const adjusted={...schedule,...request,title:'更换场馆',venueId:'V02'}
  assert.equal(act(lead,'training.apply',adjusted).requestId,requestId)
  assert.equal(state().trainingHub.requests[0].version,2)
  assert.throws(()=>act(admin,'training.review',{...request,approve:true}),/变更/)
  const secondWeek=state().trainingHub.requests[0].days[1]
  act(admin,'leisure.hold',{date:secondWeek,venueId:adjusted.venueId,slot:adjusted.slot})
  assert.throws(()=>act(admin,'training.review',{requestId,approve:true}),{status:409})
  assert.equal(state().trainingHub.requests[0].status,'待审批')
  assert.equal(state().trainingHub.sessions.length,1)
  store.seed.role_assignment.find(r=>r.person_id===lead).club_id='C02'
  const other=approveSchedule(act,{...schedule,clubId:'C02'})
  assert.throws(()=>act(member,'checkin',{sessionId:other.ids[0]}),{status:403})
})

test('台账和匿名档案合并，不将证书、多人授课及训练课时互相转记',t=>{
  const {state}=fixture(t)
  const {trainingHub:h,official}=state()
  assert.equal(h.coaches.filter(c=>c.active).length,1)
  assert.equal(h.coaches.flatMap(c=>c.certificates).length,36)
  assert.equal(h.lessons.length,12)
  assert.equal(h.lessons.reduce((a,r)=>a+r.hours,0),105)
  assert.equal(h.history.length,12)
  assert.equal(h.statements.length,0)
  assert.equal(official.cost,null)
  assert.equal(official.hours,142)
})
test('升级旧排期表保留已有场次和旧申请，新增无教练场次仍受场地限制',t=>{
  const {store,act,state}=fixture(t)
  const {ids:[sessionId]}=act(admin,'training.schedule',{...schedule,weeks:1})
  act(member,'checkin',{sessionId})
  const before=state().trainingHub.sessions
  const oldSchema=store.one("SELECT sql FROM sqlite_master WHERE name='training_sessions'").sql
    .replace('coachId TEXT,','coachId TEXT NOT NULL,')
  store.db.exec(`ALTER TABLE training_sessions RENAME TO saved;
    ${oldSchema};
    INSERT INTO training_sessions SELECT * FROM saved;
    DROP TABLE saved;`)
  const required=()=>store.all('PRAGMA table_info(training_sessions)').find(c=>c.name==='coachId').notnull
  assert.equal(required(),1)
  const form={...schedule,date:'2026-11-04',weeks:1}
  const requestId=store.run("INSERT INTO training_requests (applicant,form,status,submittedAt) VALUES(?,?,'待审批','2026-11-01')",
    lead,JSON.stringify(form)).lastInsertRowid
  training.init(store)
  training.init(store)
  assert.equal(required(),0)
  assert.deepEqual(state().trainingHub.sessions,before)
  const {ids:[id]}=act(admin,'training.review',{requestId,approve:true})
  const legacy=state().trainingHub.sessions.find(t=>t.id===id)
  assert.equal(legacy.coachId,teacher)
  assert.equal(legacy.cost,44000)
  assert.throws(()=>approveSchedule(act),{status:409})
  const daily=approveSchedule(act,{...schedule,weeks:1,date:'2026-11-05'})
  assert.equal(state().trainingHub.sessions.find(t=>t.id===daily.ids[0]).coachId,null)
})
test('旧库周四训练补齐签到快照，重复初始化不增加记录，恢复样本清空新增记录',t=>{
  const {act,state,store}=fixture(t)
  store.run('UPDATE training SET notified=1,member=1,teacher=1,completed=1 WHERE id=1')
  training.init(store)
  training.init(store)
  const hub=state().trainingHub
  assert.equal(hub.sessions[0].signs.length,2)
  assert.equal(hub.statements[0].amount,24000)
  assert.equal(state().stats.choir.attendances,611)
  approveSchedule(act)
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['排练'],rate:20000})
  store.transaction(store.reset)
  const after=state()
  assert.equal(after.trainingHub.sessions.length,1)
  assert.equal(after.trainingHub.statements.length,0)
  assert.equal(after.coach.rate,12000)
  assert.equal(after.stats.choir.attendances,610)
})
test('周排期跨月可用，第二周冲突时首周也回滚；拒绝重复占用、错课程和跨权限操作',t=>{
  const {act,state}=fixture(t)
  const eventId=approvedActivity(act)
  const book=(role,fields)=>role===lead?approveSchedule(act,{...schedule,eventId,...fields}):act(role,'training.schedule',{...schedule,...fields})
  assert.throws(()=>book(member,{}),/身份/)
  assert.throws(()=>book(lead,{clubId:'C999'}),/俱乐部/)
  assert.throws(()=>book(lead,{course:'未核定'}),/可教课程/)
  assert.throws(()=>book(lead,{date:'2026-04-15'}),/上半年/)
  assert.throws(()=>book(lead,{date:'2026-12-31'}),/跨年/)
  assert.throws(()=>book(lead,{date:'2026-12-10',slot:'10:30–12:00'}),/冲突/)
  assert.equal(state().trainingHub.sessions.length,1)
  const created=book(lead,{date:'2026-10-28'})
  assert.equal(created.ids.length,2)
  assert.throws(()=>book(lead,{date:'2026-10-28',venueId:'V02'}),/冲突/)
  assert.throws(()=>act(member,'training.cost',{sessionId:created.ids[0],venueFee:1}),/身份/)
  assert.throws(()=>act(lead,'training.cost',{sessionId:created.ids[0],otherCost:-10}),/费用/)
  assert.equal(state().stats.sessions,71)
})
test('签到按场次去重，保留当时费率，月结仅核算已完成课时，确认不重复入账和计成本',t=>{
  const {act,state}=fixture(t)
  const eventId=approvedActivity(act)
  const official=state().official
  const {ids}=approveSchedule(act,{...schedule,eventId})
  act(admin,'training.cost',{sessionId:ids[0],venueFee:20000,instructionFee:24000,otherCost:0})
  const sign=sessionId=>{
    act(member,'checkin',{sessionId})
    act(member,'checkin',{sessionId})
    assert.throws(()=>act(teacher,'checkin',{sessionId}),{status:403})
  }
  const confirm=bill=>act(admin,'training.confirm',{period:bill.period,person:bill.person,lineIds:bill.lineIds})
  sign(ids[0])
  assert.equal(state().trainingHub.statements.length,0)
  assert.equal(state().coach.completedHours,0)
  const complete=sessionId=>act(lead,'complete',{sessionId,coachProof:{name:'陈老师',image}})
  complete(ids[0])
  assert.throws(()=>complete(ids[0]),{status:409})
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['合唱排练'],rate:13000,targetHours:4,targetSessions:2})
  const interim=state().trainingHub.statements[0]
  assert.equal(interim.amount,24000)
  assert.throws(()=>confirm(interim),/未完成/)
  sign(ids[1])
  act(lead,'training.cost',{sessionId:ids[1],venueFee:20000,instructionFee:26000,otherCost:0})
  complete(ids[1])
  assert.throws(()=>confirm(interim),/变化/)
  const bill=state().trainingHub.statements[0]
  assert.equal(bill.hours,4)
  assert.equal(bill.amount,50000)
  assert.throws(()=>act(lead,'training.confirm',{period:bill.period,person:teacher,lineIds:bill.lineIds}),/身份/)
  confirm(bill)
  assert.throws(()=>confirm(bill),/确认/)
  assert.throws(()=>act(lead,'training.apply',{...schedule,eventId,date:'2026-11-19',weeks:1}),/确认/)
  const after=state()
  assert.equal(after.stats.cost,90000)
  assert.equal(after.stats.choir.attendances,612)
  assert.equal(after.coach.completedHours,4)
  assert.equal(after.coach.completedSessions,2)
  assert.deepEqual(after.official,official)
})
test('管理员排课和补录会员，负责人提交外聘教练凭证，未知成本与零成本分开',t=>{
  const {act,state,store}=fixture(t)
  const {id}=act(admin,'training.profile',{name:'样本教练',kind:'外聘',courses:['活动指导'],rate:12001})
  const {ids:[sessionId]}=act(admin,'training.schedule',{...schedule,coachId:id,clubId:'C02',
    course:'活动指导',weeks:1,hours:1.5,otherCost:null,notify:false})
  const person=state().trainingHub.sessions.find(r=>r.id===sessionId).roster[0]
  assert.throws(()=>act(admin,'training.record',{sessionId,type:'member',person}),/通知/)
  act(admin,'training.notify',{sessionId})
  assert.throws(()=>act(teacher,'checkin',{sessionId}),{status:403})
  assert.throws(()=>act(lead,'training.record',{sessionId,type:'member',person}),/身份/)
  act(admin,'training.record',{sessionId,type:'member',person})
  assert.throws(()=>act(admin,'training.record',{sessionId,type:'teacher',person:id}),{status:403})
  assert.throws(()=>act(admin,'training.complete',{sessionId}),{status:403})
  assert.throws(()=>act(lead,'training.complete',{sessionId,coachProof:{name:'样本教练',image}}),{status:403})
  store.seed.role_assignment.find(r=>r.person_id===lead).club_id='C02'
  act(lead,'training.complete',{sessionId,coachProof:{name:'样本教练',image}})
  const after=state()
  assert.equal(after.stats.cost,null)
  assert.equal(after.coach.hours,0)
  assert.equal(after.trainingHub.statements[0].amount,18002)
  assert.equal(after.trainingHub.statements[0].lines[0].byRole,lead)
  act(admin,'training.cost',{sessionId,venueFee:0,instructionFee:0,otherCost:0})
  assert.equal(state().stats.cost,0)
})

test('新排期、签到费率、成本与确认月结重开数据库后保留',t=>{
  const {mkdtempSync,rmdirSync,unlinkSync,existsSync}=require('node:fs')
  const dir=mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'yl-training-'))
  const file=require('node:path').join(dir,'demo.sqlite')
  let s=openStore(file)
  t.after(()=>{
    if(s?.db.isOpen)s.db.close()
    if(existsSync(file))unlinkSync(file)
    rmdirSync(dir)
  })
  const eventId=approvedActivity((role,action,fields)=>perform(s,{role,action,...fields}))
  const {requestId}=perform(s,{...schedule,eventId,role:lead,action:'training.apply',weeks:1})
  const {ids:[sessionId]}=perform(s,{role:admin,action:'training.review',requestId,approve:true})
  perform(s,{role:admin,action:'training.cost',sessionId,venueFee:20000,instructionFee:24000,otherCost:0})
  perform(s,{role:member,action:'checkin',sessionId})
  perform(s,{role:lead,action:'complete',sessionId,coachProof:{name:'陈老师',image}})
  const {period,lineIds,person}=training.info(s).trainingHub.statements[0]
  perform(s,{role:admin,action:'training.confirm',period,lineIds,person})
  const before=training.info(s)
  s.db.close()
  s=openStore(file)
  const after=training.info(s)
  assert.deepEqual(after,before)
  assert.equal(after.rows[0].cost,44000)
  assert.equal(after.trainingHub.statements[0].amount,24000)
  assert.ok(after.trainingHub.statements[0].confirmedAt)
})
