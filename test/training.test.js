'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const training=require('../training')
const {snapshot}=require('../state')
const {perform}=require('../actions')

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
test('训练申请与直接排期分权，申请待审不占位，审核发布按俱乐部通知所有场次',t=>{
  const {act,state,store}=fixture(t)
  for(const role of [lead,teacher,member])assert.throws(()=>act(role,'training.schedule',schedule),{status:403})
  for(const role of [teacher,member,admin])assert.throws(()=>act(role,'training.apply',schedule),{status:403})
  const form={...schedule,clubId:'C01',notify:false}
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
  const {act,state}=fixture(t)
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
  const book=(role,fields)=>role===lead?approveSchedule(act,{...schedule,...fields}):act(role,'training.schedule',{...schedule,...fields})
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
  const official=state().official
  const {ids}=approveSchedule(act)
  const sign=sessionId=>{
    act(member,'checkin',{sessionId})
    act(member,'checkin',{sessionId})
    act(teacher,'checkin',{sessionId})
    act(teacher,'checkin',{sessionId})
  }
  const confirm=bill=>act(admin,'training.confirm',{period:bill.period,person:bill.person,lineIds:bill.lineIds})
  sign(ids[0])
  assert.equal(state().trainingHub.statements.length,0)
  assert.equal(state().coach.completedHours,0)
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['合唱排练'],rate:13000,targetHours:4,targetSessions:2})
  act(teacher,'checkin',{sessionId:ids[0]})
  act(lead,'complete',{sessionId:ids[0]})
  const interim=state().trainingHub.statements[0]
  assert.equal(interim.amount,24000)
  assert.throws(()=>confirm(interim),/未完成/)
  sign(ids[1])
  act(lead,'training.cost',{sessionId:ids[1],venueFee:20000,instructionFee:26000,otherCost:0})
  act(lead,'complete',{sessionId:ids[1]})
  assert.throws(()=>confirm(interim),/变化/)
  const bill=state().trainingHub.statements[0]
  assert.equal(bill.hours,4)
  assert.equal(bill.amount,50000)
  assert.throws(()=>act(lead,'training.confirm',{period:bill.period,person:teacher,lineIds:bill.lineIds}),/身份/)
  confirm(bill)
  assert.throws(()=>confirm(bill),/确认/)
  assert.throws(()=>act(lead,'training.apply',{...schedule,date:'2026-11-19',weeks:1}),/确认/)
  const after=state()
  assert.equal(after.stats.cost,90000)
  assert.equal(after.stats.choir.attendances,612)
  assert.equal(after.coach.completedHours,4)
  assert.equal(after.coach.completedSessions,2)
  assert.deepEqual(after.official,official)
})
test('管理员新建外聘教练、选用课程、发通知、模拟补录；未知成本与零成本分开',t=>{
  const {act,state}=fixture(t)
  const {id}=act(admin,'training.profile',{name:'样本教练',kind:'外聘',courses:['活动指导'],rate:12001})
  const {ids:[sessionId]}=act(admin,'training.schedule',{...schedule,coachId:id,clubId:'C02',
    course:'活动指导',weeks:1,hours:1.5,otherCost:null,notify:false})
  const person=state().trainingHub.sessions.find(r=>r.id===sessionId).roster[0]
  assert.throws(()=>act(admin,'training.record',{sessionId,type:'member',person}),/通知/)
  act(admin,'training.notify',{sessionId})
  assert.throws(()=>act(teacher,'checkin',{sessionId}),/身份/)
  assert.throws(()=>act(lead,'training.record',{sessionId,type:'member',person}),/身份/)
  act(admin,'training.record',{sessionId,type:'member',person})
  act(admin,'training.record',{sessionId,type:'teacher',person:id})
  act(admin,'training.complete',{sessionId})
  const after=state()
  assert.equal(after.stats.cost,null)
  assert.equal(after.coach.hours,0)
  assert.equal(after.trainingHub.statements[0].amount,18002)
  assert.equal(after.trainingHub.statements[0].lines[0].byRole,admin)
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
  const {requestId}=perform(s,{...schedule,role:lead,action:'training.apply',weeks:1})
  const {ids:[sessionId]}=perform(s,{role:admin,action:'training.review',requestId,approve:true})
  for(const role of [member,teacher])perform(s,{role,action:'checkin',sessionId})
  perform(s,{role:lead,action:'complete',sessionId})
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
