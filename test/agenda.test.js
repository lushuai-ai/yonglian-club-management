'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const image=require('./fixtures/coach-photo.cjs')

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
  perform(db,{role:'M001',action:'roster.signup',kind:'training',id:1})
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
  const training=recentTraining(ctx(),lessons)
  for(const [html,count] of [[alerts,2],[training,1]]){
    assert.equal(html.match(/class="mc-art"/g)?.length,count)
    assert.equal(html.match(/class="mc-alert-date"/g)?.length,count)
    assert.equal(html.match(/class="mc-alert-club"/g)?.length,count)
  }
  assert.match(alerts,/data-go="detail" data-id="TRY-TENNIS"/)
  assert.match(alerts,/data-do="cancel" data-id="TRY-TENNIS"[^>]*>取消报名/)
  assert.match(alerts,/data-do="signActivity" data-id="TRY-TENNIS"[^>]*>活动签到/)
  assert.match(alerts,/data-do="cancel" data-id="TRY-DANCE"[^>]*>退出候补/)
  assert.equal(alerts.match(/data-do="signActivity"/g)?.length,1)
  assert.match(training,/data-go="trainingDetail" data-id="1"/)
  assert.match(training,/陈老师 · 2 课时 · 1 人报名/)
  assert.match(training,/data-do="checkin" data-session="1"/)
  assert.match(training,/我的训练提醒/)
  assert.match(training,/周四合唱排练/)
  assert.doesNotMatch(training,/网球双打交流夜|舞蹈节奏体验课/)
  run('checkin')
  assert.equal(reminders(ctx())[0].member,true)
  perform(db,{role:'M002',action:'complete',coachProof:{name:'陈老师',image}})
  run('cancel','TRY-TENNIS')
  run('cancel','TRY-DANCE')
  assert.deepEqual(reminders(ctx()),[])
})

test('跨队活动提醒可退出候补和取消报名，递补后可直接签到，签到后仅保留详情与状态',async t=>{
  const {reminders,agenda}=await import('../public/member.js')
  const db=openStore(':memory:')
  t.after(()=>db.db.close())
  const {id}=perform(db,{role:'M002',action:'submit',name:'合唱交流会',date:'2026-12-24',capacity:1,
    lines:[{category:'保险费',amount:1000}]})
  perform(db,{role:'M004',action:'review',id,approve:true})
  const guest=(action,fields)=>perform(db,{role:'M001',demoMember:'M026',action,id,...fields})
  const card=()=>{
    const ctx={role:'M001',personId:'M026',data:snapshot(db,'M001','M026'),esc:String}
    return agenda(ctx,reminders(ctx))
  }
  perform(db,{role:'M001',action:'signup',id})
  assert.equal(guest('signup',{trial:true}).status,'候补')
  assert.match(card(),/退出候补/)
  assert.doesNotMatch(card(),/data-do="signActivity"|取消报名/)
  guest('cancel')
  assert.match(card(),/暂无活动安排/)
  guest('signup',{trial:true})
  perform(db,{role:'M001',action:'cancel',id})
  assert.match(card(),/取消报名/)
  assert.match(card(),/活动签到/)
  guest('cancel')
  assert.doesNotMatch(card(),/合唱交流会|活动签到|取消报名/)
  guest('signup',{trial:true})
  guest('attendance.sign',{kind:'activity'})
  const signed=card()
  assert.ok(signed.includes('data-go="detail" data-id="'+id+'"'))
  assert.match(signed,/已签到/)
  assert.doesNotMatch(signed,/data-do="(?:signActivity|cancel)"|退出候补|取消报名/)
})

test('训练通知仅开放报名，个人提醒和签到入口跟随本人报名、取消和签到状态',async t=>{
  const {reminders,recentTraining,greeting,trainingDetail}=await import('../public/member.js')
  const db=openStore(':memory:')
  t.after(()=>db.db.close())
  const view=()=>{
    const ctx={role:'M001',data:snapshot(db,'M001'),esc:String}
    const items=reminders(ctx)
    return {card:recentTraining(ctx,items),summary:greeting(ctx,5,items)}
  }
  const act=(action,demoMember='M001')=>perform(db,{role:'M001',action,kind:'training',id:1,demoMember})
  const detail=()=>trainingDetail({role:'M001',data:snapshot(db,'M001'),esc:String},1)
  perform(db,{role:'M002',action:'notify'})
  assert.match(view().card,/暂无已报名的训练/)
  assert.doesNotMatch(view().card,/周四合唱排练|0 人报名|训练签到/)
  act('roster.signup','M005')
  assert.doesNotMatch(view().card,/周四合唱排练/)
  act('roster.signup')
  const {card,summary}=view()
  assert.match(summary,/已报名 1 场/)
  assert.match(card,/周四合唱排练/)
  assert.match(card,/2 人报名/)
  assert.match(card,/训练签到/)
  assert.match(card,/data-roster-action="cancel" data-kind="training" data-roster-id="1"\s*>取消报名/)
  assert.doesNotMatch(card,/报名训练|非本俱乐部会员|data-roster-action="signup"/)
  const info=detail()
  for(const text of ['周四合唱排练','合唱俱乐部','永卓文体生活馆','10:30–12:00','陈老师','取消报名','训练签到']){
    assert.ok(info.includes(text),text)
  }
  act('roster.cancel')
  assert.doesNotMatch(view().card,/周四合唱排练|训练签到|取消报名/)
  assert.deepEqual(perform(db,{role:'M002',action:'roster.view',kind:'training',id:1}).rows.map(r=>r.id),['M005'])
  act('roster.signup')
  act('attendance.sign')
  assert.match(view().card,/已签到/)
  assert.match(view().card,/data-go="trainingDetail" data-id="1"/)
  assert.doesNotMatch(view().card,/训练签到|报名训练|取消报名/)
  assert.match(detail(),/已签到/)
  assert.doesNotMatch(detail(),/取消报名/)
})

test('同日同名的两场跨队训练按场次进入详情，取消和签到按钮指向所选时段',async t=>{
  const {reminders,recentTraining,trainingDetail}=await import('../public/member.js')
  const db=openStore(':memory:')
  t.after(()=>db.db.close())
  const slots=['08:00–09:30','13:00–14:30']
  const {ids}=perform(db,{role:'M004',action:'training.schedule',clubId:'C06',title:'羽球入门',
    venueId:'V04',date:'2026-12-23',hours:2,slots,notify:true})
  for(const id of ids)perform(db,{role:'M001',action:'roster.signup',kind:'training',id,trial:true})
  const ctx={role:'M001',data:snapshot(db,'M001'),esc:String}
  const cards=recentTraining(ctx,reminders(ctx))
  for(const [i,id] of ids.entries()){
    assert.ok(cards.includes(`data-go="trainingDetail" data-id="${id}"`))
    const html=trainingDetail(ctx,id)
    assert.ok(html.includes(slots[i]))
    assert.ok(html.includes(`data-roster-action="cancel" data-kind="training" data-roster-id="${id}"`))
    assert.ok(html.includes(`data-do="checkin" data-session="${id}"`))
  }
})

test('会员签到仅显示本人已报名场次，不显示可报名、候补、已取消和他人报名',async t=>{
  const {targets}=await import('../public/attendance.js')
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const run=(action,fields={})=>perform(s,{role:'M001',action,...fields})
  const list=()=>targets({role:'M001',data:snapshot(s,'M001')})
  const id='TRY-TENNIS'
  assert.deepEqual(list(),[])
  assert.throws(()=>run('attendance.sign',{kind:'activity',id}),/报名/)
  run('signup',{id:'TRY-DANCE'})
  assert.deepEqual(list(),[])
  run('signup',{id})
  assert.deepEqual(list().map(e=>e.key),['activity:'+id])
  run('cancel',{id})
  assert.deepEqual(list(),[])
  assert.throws(()=>run('attendance.sign',{kind:'activity',id}),/报名/)
  run('signup',{id})
  run('attendance.sign',{kind:'activity',id})
  assert.ok(list().find(e=>e.id===id).signed)
  perform(s,{action:'notify',role:'M002'})
  run('roster.signup',{kind:'training',id:1,demoMember:'M005'})
  assert.ok(!list().some(e=>e.kind==='training'))
  run('roster.signup',{kind:'training',id:1})
  assert.deepEqual(list().map(e=>e.key),['training:1','activity:'+id])
  assert.ok(list().every(e=>['activity','training'].includes(e.kind)&&e.id&&e.place))
  run('roster.cancel',{kind:'training',id:1})
  assert.deepEqual(list().map(e=>e.key),['activity:'+id])
  assert.throws(()=>run('attendance.sign',{kind:'training',id:1}),/报名/)
  assert.deepEqual(targets({role:'M001',personId:'M026',data:snapshot(s,'M001','M026')}),[])
})

test('仅本人报名的场次进入提醒，跨日和未定时间如实显示',async()=>{
  const {reminders}=await import('../public/member.js')
  const base={date:'2026-12-22',status:'报名中',signups:[{id:'M001',status:'已报名'}]}
  const data={events:[
    {...base,id:'unknown'},
    {...base,id:'twoDays',startTime:'09:00',endTime:'17:00',endDate:'2026-12-23'},
    {...base,id:'slot',slot:'08:00–09:30',venueName:'一号馆',location:'一号馆'},
    {...base,id:'other',signups:[{id:'M003',status:'已报名'}]},
    {...base,id:'ended',status:'待结算'}
  ],trainingHub:{sessions:[
    {roster:['M001'],notified:false,registered:true},{roster:['M003'],notified:true,registered:true},
    {roster:['M001'],notified:true,registered:true,completed:true},{roster:['M001'],notified:true,registered:false}
  ]}}
  const list=reminders({data,role:'M001'})
  assert.deepEqual(list.map(e=>e.id),['slot','twoDays','unknown'])
  assert.equal(list[0].place,'一号馆')
  assert.equal(list[0].time,'08:00–09:30')
  assert.equal(list[1].time,'09:00–12月23日 17:00')
  assert.equal(list[2].time,'时间待定')
})

test('负责人本人签到选项按所属俱乐部与通知状态展示，不受其他会员出勤影响',async t=>{
  const {targets}=await import('../public/attendance.js')
  const db=openStore(':memory:')
  t.after(()=>db.db.close())
  const run=(role,action,payload={})=>perform(db,{role,action,...payload})
  const list=()=>targets({role:'M002',data:snapshot(db,'M002')})
  const {id}=run('M002','submit',{clubId:'C21',name:'合唱交流',date:'2026-12-24',lines:[{category:'保险费',amount:1000}]})
  assert.deepEqual(list().map(e=>e.key),['activity:TRY-12'])
  run('M004','review',{id,approve:true})
  run('M002','notify')
  run('M001','roster.signup',{kind:'training',id:1})
  run('M001','attendance.sign',{kind:'training',id:1})
  run('M001','signup',{id})
  run('M001','attendance.sign',{kind:'activity',id})
  assert.deepEqual(list().map(e=>e.key),['training:1','activity:'+id,'activity:TRY-12'])
  assert.ok(list().every(e=>!e.signed))
  run('M002','attendance.sign',{kind:'training',id:1})
  run('M002','attendance.sign',{kind:'activity',id})
  assert.deepEqual(list().map(e=>e.record?.person),['M002','M002',undefined])
  run('M002','training.complete',{sessionId:1,coachProof:{name:'陈老师',image}})
  run('M002','end',{id})
  assert.deepEqual(list().map(e=>e.key),['activity:TRY-12'])
})
