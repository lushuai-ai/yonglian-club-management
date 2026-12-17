'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')

test('会员活动提醒常驻，报名与候补按课表时间排列，签到和取消后同步',async t=>{
  const {reminders,agenda,recentTraining}=await import('../public/member.js')
  const db=openStore(':memory:')
  t.after(()=>db.db.close())
  const ctx=()=>({data:snapshot(db,'M001'),role:'M001',esc:String})
  const run=(action,id,role='M001')=>perform(db,{action,id,role})
  assert.match(agenda(ctx(),reminders(ctx())),/暂无活动安排/)
  run('signup','TRY-DANCE')
  run('signup','TRY-TENNIS')
  run('notify',null,'M002')
  const list=reminders(ctx())
  assert.deepEqual(list.map(e=>e.id),[1,'TRY-TENNIS','TRY-DANCE'])
  assert.equal(list[0].time,'10:30–12:00')
  assert.equal(list[1].time,'18:30–20:00')
  assert.equal(list[1].place,'网球学院 1 号场')
  assert.equal(list[2].wait,true)
  const alerts=agenda(ctx(),list.filter(e=>!e.lesson))
  assert.match(alerts,/候补中/)
  assert.doesNotMatch(alerts,/周四合唱排练/)
  const lessons=list.filter(e=>e.lesson)
  assert.match(recentTraining(ctx(),lessons,{}),/周四合唱排练/)
  assert.doesNotMatch(recentTraining(ctx(),lessons,{club:'C01'}),/周四合唱排练/)
  run('checkin')
  assert.equal(reminders(ctx())[0].member,true)
  run('checkin',null,'M003')
  run('complete',null,'M002')
  run('cancel','TRY-TENNIS')
  run('cancel','TRY-DANCE')
  assert.deepEqual(reminders(ctx()),[])
})

test('签到只关联具体场次，可报名活动需先报名，满员及候补不上签到名单',async t=>{
  const {targets}=await import('../public/attendance.js')
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const run=(action,fields={})=>perform(s,{role:'M001',action,...fields})
  const list=()=>targets({role:'M001',data:snapshot(s,'M001')})
  const id='TRY-TENNIS'
  assert.ok(list().length>0)
  assert.ok(list().every(e=>e.kind==='activity'&&e.requiresSignup&&e.id!=='TRY-DANCE'))
  assert.throws(()=>run('attendance.sign',{kind:'activity',id}),/报名/)
  run('signup',{id:'TRY-DANCE'})
  assert.ok(!list().some(e=>e.id==='TRY-DANCE'))
  run('signup',{id})
  assert.equal(list()[0].key,'activity:'+id)
  assert.ok(!list()[0].requiresSignup)
  run('attendance.sign',{kind:'activity',id})
  assert.ok(list().find(e=>e.id===id).signed)
  perform(s,{action:'notify',role:'M002'})
  assert.equal(list()[0].key,'training:1')
  assert.ok(list().every(e=>['activity','training'].includes(e.kind)&&e.id&&e.place))
  assert.deepEqual(targets({role:'M001',personId:'M026',data:snapshot(s,'M001','M026')}),[])
})

test('仅本人报名或收到通知的场次进入提醒，跨日和未定时间如实显示',async()=>{
  const {reminders}=await import('../public/member.js')
  const base={date:'2026-12-22',status:'报名中',signups:[{id:'M001',status:'已报名'}]}
  const data={events:[
    {...base,id:'unknown'},
    {...base,id:'twoDays',startTime:'09:00',endTime:'17:00',endDate:'2026-12-23'},
    {...base,id:'slot',slot:'08:00–09:30',venueName:'一号馆',location:'一号馆'},
    {...base,id:'other',signups:[{id:'M003',status:'已报名'}]},
    {...base,id:'ended',status:'待结算'}
  ],trainingHub:{sessions:[
    {roster:['M001'],notified:false},{roster:['M003'],notified:true},{roster:['M001'],notified:true,completed:true}
  ]}}
  const list=reminders({data,role:'M001'})
  assert.deepEqual(list.map(e=>e.id),['slot','twoDays','unknown'])
  assert.equal(list[0].place,'一号馆')
  assert.equal(list[0].time,'08:00–09:30')
  assert.equal(list[1].time,'09:00–12月23日 17:00')
  assert.equal(list[2].time,'时间待定')
})
