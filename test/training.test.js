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
function approvedActivity(act,fields=proposal){
  const {id}=act(lead,'submit',fields)
  act(admin,'review',{id,approve:true})
  return id
}

test('日常自主训练忽略自填教练姓名和费用，不同队同一时段可各自训练，无人签到也可直接完成',t=>{
  const {act,state,store}=fixture(t)
  const {ids:[sessionId]}=approveSchedule(act,{...schedule,coachId:null,coachName:'自填姓名'})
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

test('日常和关联活动的训练均可独立选教练，始终从教练库核对姓名和课程',t=>{
  const {act,state,store}=fixture(t)
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['合唱排练','发声练习'],rate:12000})
  const eventId=approvedActivity(act)
  store.save({...store.getOrder(eventId),coachId:'旧教练',teachingUnit:'旧单位'},admin,'旧版活动')
  const form={...schedule,eventId,coachName:'伪造姓名',eventName:'伪造活动',course:undefined,weeks:1}
  assert.throws(()=>act(lead,'training.apply',{...form,useCoach:'false'}),{status:400})
  assert.throws(()=>act(lead,'training.apply',{...form,coachId:'无效教练'}),/教练/)
  assert.throws(()=>act(lead,'training.apply',{...form,teachingUnit:'单位'}),/一项/)
  for(const teachingUnit of [' ', '某'.repeat(81),'两\n行'])assert.throws(
    ()=>act(lead,'training.apply',{...form,coachId:null,teachingUnit}),/授课单位/)
  const {ids:[first]}=approveSchedule(act,form)
  const {ids:[second]}=approveSchedule(act,{...form,date:'2026-11-04',course:'发声练习'})
  const {ids:[third]}=approveSchedule(act,{...form,date:'2026-11-05',useCoach:false})
  const {ids:[fourth]}=approveSchedule(act,{...form,date:'2026-11-06',eventId:''})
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
  assert.equal(byId(third).teachingUnit,null)
  assert.equal(byId(fourth).eventId,'')
  assert.equal(byId(fourth).coachId,teacher)
})

test('申请仅限本队已批活动，审批复核活动状态及教练课程，异常时整批保留待审',t=>{
  const {act,state,store}=fixture(t)
  const apply=eventId=>act(lead,'training.apply',{...schedule,eventId})
  const {id}=act(lead,'submit',proposal)
  for(const eventId of [id,'TRY-12','未找到'])assert.throws(()=>apply(eventId),{status:409})
  act(admin,'review',{id,approve:true})
  const assignment=store.seed.role_assignment.find(r=>r.person_id===lead)
  assignment.club_id='C02'
  assert.throws(()=>act(lead,'training.apply',{...schedule,clubId:'C02',eventId:id}),{status:403})
  assignment.club_id='C21'
  const {requestId}=apply(id)
  const approve=()=>act(admin,'training.review',{requestId,approve:true})
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['新课程'],rate:12000})
  assert.throws(approve,/可教课程/)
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
  const {ids:[sessionId,empty]}=approveSchedule(act,{...schedule,coachId:null,teachingUnit})
  const finish=coachProof=>act(lead,'training.complete',{sessionId,coachProof})
  act(member,'roster.signup',{kind:'training',id:sessionId})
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

test('负责人训练申请仅保留申请和记录，独立排期直接显示场次，其他身份仍按原范围访问',async()=>{
  const {trainingMenu}=await import('../public/training.js')
  assert.deepEqual(trainingMenu({role:lead},'trainingApply'),{title:'训练申请',initial:'apply',choices:['apply','requests']})
  assert.deepEqual(trainingMenu({role:lead},'sessions'),{title:'训练排期',initial:'list',choices:[]})
  assert.deepEqual(trainingMenu({role:member},'sessions').choices,['list'])
  assert.deepEqual(trainingMenu({role:admin},'sessions').choices,['list','stats','requests','schedule'])
  assert.equal(trainingMenu({role:admin},'trainingReview').initial,'requests')
  assert.deepEqual(trainingMenu({role:admin,official:true},'sessions').choices,['stats'])
})

test('负责人在排期按场次直接查名单、签到、取消和结课，管理员保留单场成本表单',async t=>{
  const {openTraining}=await import('../public/training.js')
  const {act,store}=fixture(t)
  const {ids:[approved]}=approveSchedule(act,{...schedule,coachId:null})
  const {ids:[direct]}=act(admin,'training.schedule',{...schedule,date:'2026-12-09',weeks:1,notify:false})
  act(lead,'notify')
  act(member,'roster.signup',{kind:'training',id:approved})
  const original=global.document
  t.after(()=>{if(original)global.document=original;else delete global.document})
  function panel(role){
    const clicks=[]
    const dialog={
      classList:{toggle(){}},setAttribute(){},showModal(){},
      querySelector:key=>key==='.tr-body'?{scrollTop:0}:null,
      addEventListener:(type,fn)=>{if(type==='click')clicks.push(fn)}
    }
    global.document={createElement:()=>dialog,body:{append(){}}}
    openTraining({role,data:snapshot(store,role),esc:String,money:n=>String(n/100)},'sessions')
    return {dialog,async click(tr,id){
      for(const fn of clicks)await fn({target:{closest:key=>key==='[data-tr]'?{dataset:{tr,id}}:null}})
    }}
  }
  const leader=panel(lead)
  const quick=(list,id)=>{
    const session=list.dialog.innerHTML.split(`data-session-id="${id}"`)[1].split('</section>')[0]
    return session.split('class="tr-actions tr-quick">')[1].replaceAll('<wbr>','')
  }
  assert.match(quick(leader,1),/查看报名名单[\s\S]*训练签到[\s\S]*取消本场训练[\s\S]*结束训练并提交凭证/)
  assert.match(quick(leader,approved),/>结束训练<\/button>/)
  assert.match(quick(leader,direct),/发送通知/)
  assert.doesNotMatch(quick(leader,direct),/训练签到/)
  const fees=/费用|成本|场地费|指导费|data-form="cost"|¥/
  assert.doesNotMatch(leader.dialog.innerHTML,fees)
  for(const id of [1,approved,direct]){
    const controls=quick(leader,id)
    assert.ok(controls.includes(`data-roster-id="${id}"`))
    assert.deepEqual([...controls.matchAll(/data-tr="(\w+)"[^>]*data-id="(\d+)"/g)].map(m=>[m[1],Number(m[2])]),
      [[id===direct?'notify':'checkin',id],['cancel',id],['complete',id]])
    assert.match(leader.dialog.innerHTML,new RegExp('data-tr="detail"[^>]*data-id="'+id+'"'))
    await leader.click('detail',id)
    assert.doesNotMatch(leader.dialog.innerHTML,fees)
    assert.match(leader.dialog.innerHTML,/查看报名名单/)
    assert.match(leader.dialog.innerHTML,/到场签到/)
    if(id===approved)assert.match(leader.dialog.innerHTML,/已报名<\/small><strong>1<\/strong>/)
    if(id===direct)assert.match(leader.dialog.innerHTML,/发送通知/)
    await leader.click('back')
  }
  act(lead,'training.complete',{sessionId:1,coachProof:{name:'陈老师',image}})
  act(lead,'training.cancel',{sessionId:approved})
  const updated=panel(lead)
  assert.match(quick(updated,1),/查看打卡照片/)
  assert.doesNotMatch(quick(updated,1),/训练签到|取消本场训练|结束训练/)
  assert.ok(updated.dialog.innerHTML.includes(`data-cancelled-id="${approved}"`))
  assert.ok(!updated.dialog.innerHTML.includes(`data-session-id="${approved}"`))
  const manager=panel(admin)
  assert.doesNotMatch(manager.dialog.innerHTML,/tr-quick|取消本场训练/)
  await manager.click('detail',direct)
  assert.match(manager.dialog.innerHTML,/本场成本[\s\S]*场地费[\s\S]*指导费[\s\S]*其他费用[\s\S]*保存成本/)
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
test('训练申请关闭体验后，退回重提和审批发布均保留选择，负责人可以只开放其中一场',t=>{
  const {act,store}=fixture(t)
  const {requestId}=act(lead,'training.apply',{...schedule,allowTrial:false})
  act(admin,'training.review',{requestId,approve:false,note:'修改训练名称'})
  act(lead,'training.apply',{...schedule,requestId,title:'合唱分组练习'})
  const {ids}=act(admin,'training.review',{requestId,approve:true})
  const visible=()=>snapshot(store,member,'M026').trainingHub.sessions.filter(r=>ids.includes(r.id)).map(r=>r.id)
  assert.equal(ids.length,2)
  assert.deepEqual(visible(),[])
  act(lead,'training.trial',{sessionId:ids[1],allowTrial:true})
  assert.deepEqual(visible(),[ids[1]])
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
  const {state,store}=fixture(t)
  const {trainingHub:h,official}=state()
  assert.equal(h.coaches.filter(c=>c.active).length,1)
  assert.equal(h.coaches.flatMap(c=>c.certificates).length,36)
  assert.equal(h.lessons,undefined)
  const {outreach}=snapshot(store,admin)
  assert.equal(outreach.length,12)
  assert.equal(outreach.reduce((a,r)=>a+r.teachingHours,0),105)
  assert.equal(h.history.length,12)
  assert.equal(h.statements.length,0)
  assert.equal(official.cost,null)
  assert.equal(official.hours,142)
})
test('教练档案不再使用年度目标，编辑类型、课程和费率时保留旧库原值',t=>{
  const {store,act,state}=fixture(t)
  function checkProfiles(){
    const {coach,trainingHub}=state()
    for(const profile of [coach,...trainingHub.coaches]){
      assert.ok(!Object.hasOwn(profile,'targetSessions'))
      assert.ok(!Object.hasOwn(profile,'targetHours'))
    }
    return trainingHub.coaches.find(c=>c.id===teacher)
  }
  checkProfiles()
  const savedTargets=()=>({...store.one('SELECT targetSessions,targetHours FROM training_staff WHERE id=?',teacher)})
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['合唱排练'],rate:12000,targetSessions:-1,targetHours:'无效'})
  assert.deepEqual(savedTargets(),{targetSessions:null,targetHours:null})
  store.run('UPDATE training_staff SET targetSessions=12,targetHours=24 WHERE id=?',teacher)
  act(admin,'training.profile',{id:teacher,kind:'外聘',courses:['发声练习'],rate:13000})
  assert.deepEqual(savedTargets(),{targetSessions:12,targetHours:24})
  const coach=checkProfiles()
  assert.equal(coach.kind,'外聘')
  assert.deepEqual(coach.courses,['发声练习'])
  assert.equal(coach.rate,13000)
})
test('升级旧排期表保留已有场次和旧申请，新增无教练场次仍受场地限制',t=>{
  const {store,act,state}=fixture(t)
  const {ids:[sessionId]}=act(admin,'training.schedule',{...schedule,weeks:1})
  act(member,'roster.signup',{kind:'training',id:sessionId})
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
  const daily=approveSchedule(act,{...schedule,weeks:1,date:'2026-11-05',coachId:null})
  assert.equal(state().trainingHub.sessions.find(t=>t.id===daily.ids[0]).coachId,null)
})
test('旧库周四训练补齐签到快照，重复初始化不增加记录，恢复样本清空新增记录',t=>{
  const {act,state,store}=fixture(t)
  store.run('UPDATE training SET notified=1,member=1,teacher=1,completed=1 WHERE id=1')
  training.init(store)
  training.init(store)
  const hub=state().trainingHub
  assert.equal(hub.sessions[0].signs.length,2)
  assert.equal(hub.sessions[0].signupCount,0)
  const roll=act(lead,'roster.view',{kind:'training',id:1})
  assert.equal(roll.registered,0)
  assert.equal(roll.attended,1)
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
    act(member,'roster.signup',{kind:'training',id:sessionId})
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
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['合唱排练'],rate:13000})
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
test('同月同名活动和日常授课逐场区分，核对课时费不重复占用活动预算',t=>{
  const {act,store}=fixture(t)
  const form={...proposal,lines:[{category:'课时费',amount:24000}]}
  const first=approvedActivity(act,form),second=approvedActivity(act,form)
  for(const [eventId,date] of [[first,'2026-11-03'],[second,'2026-11-04'],['','2026-11-05']]){
    const {ids:[sessionId]}=approveSchedule(act,{...schedule,weeks:1,eventId,date,eventName:'自填名称'})
    act(lead,'training.complete',{sessionId,coachProof:{name:'陈老师',image}})
  }
  const {trainingHub,stats}=snapshot(store,admin)
  assert.equal(trainingHub.statements.length,1)
  const {lines,period,person,lineIds,amount}=trainingHub.statements[0]
  assert.deepEqual(lines.map(l=>[l.clubId,l.eventId,l.eventName,l.fee]),[
    [schedule.clubId,first,form.name,24000],[schedule.clubId,second,form.name,24000],[schedule.clubId,'','',24000]
  ])
  assert.equal(amount,72000)
  act(lead,'end',{id:first})
  act(admin,'settle',{id:first,actuals:[lines[0].fee]})
  act(admin,'training.confirm',{period,person,lineIds})
  const after=snapshot(store,admin)
  assert.equal(after.stats.reserved,stats.reserved-24000)
  assert.equal(after.stats.spent,stats.spent+24000)
  assert.deepEqual(after.trainingHub.statements[0].lines,lines)
  for(const role of [lead,member])assert.deepEqual(snapshot(store,role).trainingHub.statements,[])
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
  perform(s,{role:member,action:'roster.signup',kind:'training',id:sessionId})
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
