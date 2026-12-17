'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore,dateCN}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const image=require('./fixtures/coach-photo.cjs')

const member='M001',lead='M002',coach='M003',admin='M004'
const fix={latitude:31.2345,longitude:120.2345,accuracy:7.5}
const form={
  clubId:'C21',name:'合唱联谊',date:'2026-12-24',location:'音乐排练厅',
  startTime:'14:00',endTime:'15:00',lines:[{category:'保险',amount:1000}]
}
function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,payload={})=>perform(s,{...payload,role,action})
  const sign=(kind,id,location=null)=>act(member,'attendance.sign',{kind,id,location})
  const view=(role=member)=>snapshot(s,role).attendance
  const score=()=>snapshot(s,member).merit.points
  return {s,act,sign,view,score}
}

test('正式活动按本人和场次去重，签到同步到场名单，结束后积分可撤销或恢复',t=>{
  const {act,sign,view,score,s}=fixture(t)
  const {id}=act(lead,'submit',form)
  assert.throws(()=>sign('activity',id),/未发布/)
  act(admin,'review',{id,approve:true})
  assert.throws(()=>sign('activity',id),/报名/)
  act(member,'signup',{id})
  const result=act(member,'attendance.sign',{kind:'activity',id,location:fix,name:'其他会员',at:'2020-01-01',place:'错误地点'})
  assert.equal(result.duplicate,false)
  const r=result.record
  assert.equal(r.person,member)
  assert.equal(r.name,s.roles[member].name)
  assert.equal(r.at.slice(0,10),dateCN().slice(0,10))
  assert.equal(r.date,form.date)
  assert.equal(r.title,form.name)
  assert.equal(r.place,form.location)
  assert.equal(r.source,'地图定位')
  assert.deepEqual(r.location,fix)
  assert.deepEqual(sign('activity',id),{record:r,duplicate:true})
  assert.deepEqual(view().counts,{activity:1,training:0,daily:0})
  for(const viewer of [lead,admin]){
    assert.equal(view(viewer).counts.activity,1)
    assert.equal(view(viewer).records[0].source,'地图定位')
    assert.equal(view(viewer).records[0].location,null)
  }
  assert.throws(()=>view(coach),{status:403})
  assert.deepEqual(snapshot(s,member,coach).attendance.records,[])
  assert.equal(snapshot(s,lead).events[0].signups[0].attended,true)
  assert.throws(()=>act(member,'cancel',{id}),/签到/)
  assert.equal(score(),0)
  act(lead,'end',{id})
  assert.equal(score(),10)
  assert.throws(()=>sign('activity',id),/结束/)
  act(lead,'merit.attendance',{id,person:member,selected:false})
  assert.equal(score(),0)
  assert.equal(view().records[0].valid,false)
  assert.equal(view().counts.activity,0)
  act(lead,'merit.attendance',{id,person:member,selected:true})
  assert.equal(score(),10)
  assert.deepEqual(view().records,[r])
})

test('候补、非本会、冒名及非法定位均不能写入，体验签到保留场次地点但不计奖分',t=>{
  const {act,sign,view,score,s}=fixture(t)
  assert.equal(act(member,'signup',{id:'TRY-DANCE'}).status,'候补')
  assert.throws(()=>sign('activity','TRY-DANCE'),/候补/)
  // Simulate a legacy registration before club visibility was enforced.
  s.run("INSERT INTO registrations(oid,person,status) VALUES('TRY-BASKETBALL',?,'已报名')",member)
  assert.throws(()=>sign('activity','TRY-BASKETBALL'),{status:403})
  const id='TRY-12'
  act(member,'signup',{id})
  for(const role of [coach,admin]){
    assert.throws(()=>act(role,'attendance.sign',{kind:'activity',id}),{status:403})
  }
  assert.throws(()=>act(lead,'attendance.sign',{kind:'activity',id:'TRY-TENNIS'}),{status:403})
  assert.throws(()=>act(member,'attendance.sign',{kind:'activity',id,person:coach}),{status:403})
  for(const bad of [{latitude:91},{longitude:-181},{accuracy:-1},{latitude:'1'},{accuracy:Infinity}]){
    assert.throws(()=>sign('activity',id,{...fix,...bad}),/定位/)
  }
  assert.deepEqual(view().records,[])
  const {record}=sign('activity',id)
  assert.equal(record.isSample,true)
  assert.equal(record.location,null)
  assert.equal(record.source,'场次地点')
  assert.equal(record.place,s.getOrder(id).location)
  assert.equal(view().counts.activity,1)
  assert.equal(score(),0)
  assert.throws(()=>act(member,'cancel',{id}),/签到/)
  s.transaction(s.reset)
  assert.deepEqual(view().records,[])
})

test('负责人以带队身份签到本队活动，按人按场去重，不占名额或代替教练凭证',t=>{
  const {s,act,sign,view}=fixture(t)
  const {id}=act(lead,'submit',{...form,capacity:1})
  const mark=(extra={})=>act(lead,'attendance.sign',{kind:'activity',id,...extra})
  assert.throws(()=>mark(),/未发布/)
  act(admin,'review',{id,approve:true})
  assert.equal(act(member,'signup',{id}).status,'已报名')
  sign('activity',id,fix)
  for(const key of ['person','personId','member','memberId','demoMember']){
    assert.throws(()=>mark({[key]:member}),{status:403})
  }
  const result=mark({location:fix})
  assert.equal(result.duplicate,false)
  assert.equal(result.record.person,lead)
  assert.equal(result.record.name,s.roles[lead].name)
  assert.deepEqual(result.record.location,fix)
  assert.deepEqual(mark(),{duplicate:true,record:result.record})
  assert.equal(view(lead).counts.activity,2)
  assert.equal(view(lead).records.find(r=>r.person===member).location,null)
  assert.ok(view(admin).records.every(r=>r.location===null))
  assert.equal(view(member).counts.activity,1)
  assert.deepEqual(act(lead,'roster.view',{kind:'event',id}).rows.map(r=>r.id),[member])
  act(lead,'end',{id})
  assert.throws(()=>mark(),/结束/)
  assert.throws(()=>act(lead,'settle',{id,actual:500}),/教练/)
  act(lead,'coachProof.event',{id,coachProof:{name:'陈老师',image}})
  assert.equal(view(lead).counts.activity,2)
  assert.equal(act(admin,'merit.board').rows.find(p=>p.id===lead).points,0)
  const sample=mark({id:'TRY-12'})
  assert.ok(sample.record.valid&&sample.record.isSample)
  assert.equal(view(lead).counts.activity,3)
})

test('负责人训练签到纳入出勤，与报名人数、教练课时分开，可独立提交教练打卡照片',t=>{
  const {s,act,view}=fixture(t)
  const mark=(id=1,extra={})=>act(lead,'attendance.sign',{kind:'training',id,...extra})
  assert.throws(()=>mark(),/通知/)
  act(lead,'notify')
  assert.throws(()=>mark(1,{personId:member}),{status:403})
  const {record}=mark(1,{location:fix})
  assert.deepEqual(mark('1'),{duplicate:true,record})
  assert.equal(record.person,lead)
  assert.equal(s.training().member,false)
  assert.equal(s.training().teacher,false)
  assert.equal(view(member).counts.training,0)
  assert.equal(view(lead).counts.training,1)
  const session=()=>snapshot(s,lead).trainingHub.sessions.find(t=>t.id===1)
  assert.equal(session().attendances,1)
  assert.equal(session().signupCount,0)
  assert.throws(()=>act(lead,'complete'),/教练/)
  act(lead,'complete',{coachProof:{name:'陈老师',image}})
  assert.throws(()=>mark(),/完成/)
  assert.equal(session().coachProof.name,'陈老师')
  assert.equal(session().attendances,1)
  assert.equal(session().teacher,true)
  assert.equal(view(admin).counts.training,1)
  assert.equal(act(admin,'merit.board').rows.find(p=>p.id===lead).points,0)
})

test('跨俱乐部排期按负责人当前授权限制签到，已有记录不能越权重放',t=>{
  const {s,act,sign,view}=fixture(t)
  const schedule={title:'赛前训练',course:'合唱排练',coachId:coach,hours:2,venueId:'V01',slot:'18:00–19:30',date:'2026-12-20',notify:true}
  const {ids:[mine]}=act(admin,'training.schedule',{...schedule,clubId:'C21'})
  const {ids:[other]}=act(admin,'training.schedule',{...schedule,clubId:'C02',date:'2026-12-21'})
  const mark=id=>act(lead,'attendance.sign',{kind:'training',id})
  assert.throws(()=>mark(other),{status:403})
  sign('training',mine)
  assert.equal(mark(mine).duplicate,false)
  assert.equal(mark(mine).duplicate,true)
  assert.equal(view(lead).counts.training,2)
  assert.equal(act(lead,'roster.view',{kind:'training',id:mine}).registered,1)
  s.seed.role_assignment.find(r=>r.person_id===lead).club_id='C02'
  assert.throws(()=>mark(mine),{status:403})
  assert.equal(view(lead).counts.training,0)
  assert.equal(mark(other).record.clubId,'C02')
  assert.equal(view(lead).counts.training,1)
})

test('训练签到复用实际点名，按通知及会籍限制，兼容旧入口，教师签到不计会员人次',t=>{
  const {act,sign,view,score,s}=fixture(t)
  assert.throws(()=>sign('training',1),/通知/)
  const session={title:'基础训练',course:'合唱排练',coachId:coach,hours:2,venueId:'V01',slot:'18:00–19:30',date:'2026-12-20',notify:true}
  const {ids:[outside]}=act(admin,'training.schedule',{...session,clubId:'C02'})
  assert.throws(()=>sign('training',outside),{status:403})
  const {ids:[next]}=act(admin,'training.schedule',{...session,date:'2026-12-21',clubId:'C21'})
  act(lead,'notify')
  assert.deepEqual(view().records,[])
  assert.equal(sign('training',next).record.title,session.title)
  const initial=sign('training',1,fix)
  assert.equal(initial.record.title,s.training().title)
  assert.deepEqual(sign('training','1'),{duplicate:true,record:initial.record})
  act(member,'checkin')
  assert.throws(()=>act(coach,'checkin'),{status:403})
  assert.deepEqual(view().counts,{activity:0,training:2,daily:0})
  assert.equal(score(),4)
  assert.equal(snapshot(s,lead).trainingHub.sessions.find(t=>t.id===1).attendances,1)
  act(lead,'complete',{coachProof:{name:'陈老师',image}})
  assert.equal(snapshot(s,lead).trainingHub.sessions.find(t=>t.id===1).teacher,true)
  assert.throws(()=>sign('training',1),/已完成/)
  assert.equal(snapshot(s,admin).stats.attendances,1563)
  assert.equal(view().counts.training,2)
})

test('跨会审批按场次当天会籍隔离，导入会籍仅开放有效期内的活动与训练',t=>{
  const {s,act,sign}=fixture(t)
  const clubId='C02',date='2026-12-18',name='会籍范围测试赛',title='会籍范围专项训练'
  s.seed.role_assignment.find(r=>r.person_id===lead).club_id=clubId
  const {id}=act(lead,'submit',{...form,clubId,date,name})
  const {requestId}=act(lead,'training.apply',{title,clubId,date,eventId:'',
    hours:2,weeks:2,venueId:'V01',slot:'18:00–19:30'})
  const mine=()=>snapshot(s,member)
  assert.deepEqual(mine().trainingHub.requests,[])
  act(admin,'review',{id,approve:true})
  const {ids}=act(admin,'training.review',{requestId,approve:true})
  assert.ok(!JSON.stringify(mine()).includes(name))
  assert.ok(!JSON.stringify(mine()).includes(title))
  assert.throws(()=>act(member,'signup',{id}),{status:403})
  assert.throws(()=>sign('training',ids[0]),{status:403})
  act(admin,'importMembers',{commit:true,rows:[{values:[member,s.names[member],clubId,date,date]}]})
  const scoped=mine()
  assert.deepEqual(scoped.events.map(e=>e.id),[id])
  assert.deepEqual(scoped.trainingHub.sessions.map(e=>e.id),[ids[0]])
  assert.equal(act(member,'signup',{id}).status,'已报名')
  sign('activity',id)
  sign('training',ids[0])
  assert.throws(()=>sign('training',ids[1]),{status:403})
  assert.deepEqual(mine().attendance.counts,{activity:1,training:1,daily:0})
})

test('未关联活动或训练的签到一律拒绝，旧版入口也不新增出勤或积分',t=>{
  const {s,act,sign,view,score}=fixture(t)
  const today=dateCN().slice(0,10)
  act(lead,'notify')
  const revision=s.revision()
  for(const kind of ['daily','activity','training',undefined]){
    assert.throws(()=>sign(kind,undefined,fix),/活动或训练/)
  }
  assert.throws(()=>sign('activity','  '),/请选择活动/)
  assert.throws(()=>sign('training',''),/请选择训练场次/)
  assert.throws(()=>sign('daily',today,fix),/活动或训练/)
  assert.throws(()=>act(member,'daily'),/活动或训练/)
  assert.throws(()=>act(member,'checkin',{kind:'daily'}),/活动或训练/)
  assert.equal(s.revision(),revision)
  assert.deepEqual(view().records,[])
  assert.equal(score(),0)
})

test('旧签到保留日期、原定位和历史积分，不补造时间，不计入活动或训练',t=>{
  const {s,act,sign,view,score}=fixture(t)
  const first='2026-10-01',second='2026-10-02',at=second+' 07:15:13'
  s.run('INSERT INTO daily(person,date) VALUES(?,?),(?,?)',member,first,member,second)
  s.run("INSERT INTO attendance_mark(person,kind,target,at,latitude,longitude,accuracy) VALUES(?,'daily',?,?,?,?,?)",
    member,second,at,fix.latitude,fix.longitude,fix.accuracy)
  const history=view()
  assert.deepEqual(history.counts,{daily:2,training:0,activity:0})
  assert.equal(history.records[0].at,at)
  assert.deepEqual(history.records[0].location,fix)
  assert.equal(history.records[1].at,first)
  assert.equal(history.records[1].location,null)
  assert.equal(view(admin).records[0].location,null)
  assert.equal(score(),2)
  assert.throws(()=>sign('daily',first,fix),/活动或训练/)
  assert.throws(()=>act(member,'daily'),/活动或训练/)
  assert.deepEqual(view(),history)
  assert.equal(score(),2)
})
