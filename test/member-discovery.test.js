'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')

function fixture(t){
  const db=openStore(':memory:')
  t.after(()=>db.db.close())
  const run=(role,action,fields)=>perform(db,{role,action,...fields})
  const ctx=(personId='M001')=>({role:'M001',personId,esc:String,data:snapshot(db,'M001',personId)})
  return {db,run,ctx}
}

test('会员首页四个栏目按北京时间从今天到两个月后的同日展示，跨年零点滚动',async t=>{
  const {discovery,catalogue,reminders}=await import('../public/member.js')
  let now=Date.parse('2026-12-26T15:59:59Z')
  t.mock.method(Date,'now',()=>now)
  const {db,ctx}=fixture(t)
  const user=ctx()
  const days=['2026-12-25','2026-12-26','2027-01-02','2027-02-26','2027-02-27','2027-02-28']
  const activities=days.map((date,i)=>({date,id:'a'+i,name:'活动'+i,clubId:'C21',status:'报名中',signups:[],capacity:5}))
  const other=activities.map(e=>({...e,id:'x'+e.id,clubId:'C06',outsideClub:true}))
  const sessions=days.map((date,i)=>({date,id:i+1,title:'训练'+i,clubId:'C21',notified:true,roster:['M001'],slot:'09:00–10:30',hours:2}))
  const trials=sessions.map(t=>({...t,id:10+t.id,clubId:'C06',outsideClub:true,allowTrial:true,roster:[]}))
  Object.assign(user.data,{events:activities.slice().reverse(),showcase:[],otherActivities:other,trainingHub:{sessions:[...sessions,...trials]}})
  const offerings=()=>[...discovery(user,{}).matchAll(/data-(?:activity|session-id)="([^"]+)"/g)].map(m=>m[1])
  assert.deepEqual(offerings(),['a1','a2','a3','xa1','xa2','xa3','2','3','4','12','13','14'])
  assert.equal(discovery(user,{}).match(/未来 2 个月 · 12月26日至2027年2月26日（北京时间）/g).length,4)
  const before=db.revision()
  now+=1000
  assert.notEqual(db.revision(),before)
  assert.deepEqual(offerings(),['a2','a3','a4','xa2','xa3','xa4','3','4','5','13','14','15'])
  assert.match(catalogue(user,{mode:'all'}),/data-activity="a5"/)
  activities[5].signups=[{id:'M001',status:'已报名'}]
  sessions[5].registered=true
  assert.deepEqual(reminders(user).map(e=>e.id),[6,'a5'])
  now=Date.parse('2026-12-31T09:00:00+08:00')
  assert.match(discovery(user,{}),/12月31日至2027年2月28日/)
  assert.ok(offerings().includes('16'))
  now=Date.parse('2027-12-31T09:00:00+08:00')
  assert.match(discovery(user,{}),/12月31日至2028年2月29日/)
})

test('负责人发布后本队会员可按场次报名训练，报名后进入提醒，取消报名后重新开放',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T18:30:00+08:00'))
  const {discovery,reminders}=await import('../public/member.js')
  const {targets}=await import('../public/attendance.js')
  const {run,ctx}=fixture(t)
  const home=(filter={},person)=>discovery(ctx(person),filter)
  const plan={title:'合唱基础练习',clubId:'C21',date:'2026-12-23',weeks:2,hours:2,venueId:'V01',slot:'18:00–19:30'}
  const {requestId}=run('M002','training.apply',plan)
  assert.match(home(),/我所在俱乐部的近期训练/)
  assert.match(home(),/其他俱乐部的近期训练[\s\S]*暂无其他俱乐部开放体验的训练/)
  assert.doesNotMatch(home(),/合唱基础练习|周四合唱排练|报名训练/)
  const {ids:[id,later]}=run('M004','training.review',{requestId,approve:true})
  const page=home()
  assert.ok(page.indexOf('我所在俱乐部的近期训练')>page.indexOf('其他俱乐部的活动'))
  assert.match(page,/合唱基础练习/)
  assert.match(page,/周期训练 · 每周三/)
  assert.match(page,/2 场可选/)
  assert.match(page,new RegExp('<option value="'+later+'">12月30日</option>'))
  assert.equal(page.match(/class="mc-event mc-lesson"/g).length,1)
  assert.match(page,new RegExp('data-roster-action="signup" data-kind="training" data-roster-id="'+id+'"'))
  assert.doesNotMatch(page,/训练签到|data-do="checkin"/)
  assert.equal(ctx().data.trainingHub.sessions.some(t=>t.id===later),true)
  assert.ok(!page.includes('data-session-id="'+later+'"'))
  assert.match(home({},'M026'),/其他俱乐部的近期训练[\s\S]*合唱基础练习[\s\S]*报名体验/)
  assert.doesNotMatch(home({trainingClub:'C07'}),/合唱基础练习/)
  assert.match(home({club:'C07',trainingClub:'C21'}),/合唱基础练习/)
  assert.deepEqual(targets(ctx()),[])
  const fields={kind:'training',id}
  run('M001','roster.signup',fields)
  assert.match(home(),new RegExp('data-session-id="'+later+'"'))
  assert.match(home(),/周期训练 · 每周三/)
  assert.doesNotMatch(home(),/name="trainingDate"/)
  assert.match(home({},'M005'),/合唱基础练习/)
  assert.deepEqual(reminders(ctx()).map(r=>r.id),[id])
  assert.deepEqual(targets(ctx()).map(r=>r.id),[id])
  run('M001','roster.cancel',fields)
  assert.match(home(),/合唱基础练习/)
  assert.deepEqual(targets(ctx()),[])
  run('M002','training.cancel',{sessionId:id})
  assert.match(home(),new RegExp('data-session-id="'+later+'"'))
  assert.doesNotMatch(home(),new RegExp('data-session-id="'+id+'"'))
  run('M002','training.cancel',{sessionId:later})
  assert.doesNotMatch(home(),/合唱基础练习/)
  run('M002','notify')
  assert.match(home(),/周四合唱排练/)
})

test('同日多时段可按具体时间报名，本队和跨队页面均不误标周期训练',async t=>{
  const {discovery}=await import('../public/member.js')
  const {targets}=await import('../public/attendance.js')
  t.mock.method(Date,'now',()=>Date.parse('2026-12-01T09:00:00+08:00'))
  const {ctx,run}=fixture(t)
  const slots=['08:00–09:30','13:00–14:30']
  const {ids:[a,b]}=run('M004','training.schedule',{clubId:'C21',title:'合唱练习',hours:2,
    venueId:'V01',date:'2026-12-02',slots,notify:true})
  for(const person of ['M001','M026']){
    const html=discovery(ctx(person),{})
    assert.equal(html.match(/class="mc-event mc-lesson"/g).length,1)
    assert.doesNotMatch(html,/周期训练/)
    for(const slot of slots)assert.ok(html.includes('12月2日 '+slot))
    const key=html.match(/data-series="([^"]+)"/)[1]
    const selected=discovery(ctx(person),{trainingDates:new Map([[key,b]])})
    assert.ok(selected.includes('data-roster-id="'+b+'"'))
    run('M001','roster.signup',{kind:'training',id:b,demoMember:person,trial:person==='M026'})
    assert.deepEqual(targets(ctx(person)).filter(r=>r.lesson).map(r=>r.id),[b])
  }
  const roster=id=>run('M002','roster.view',{kind:'training',id})
  assert.equal(roster(a).registered,0)
  assert.equal(roster(b).registered,2)
  assert.equal(roster(b).slot,slots[1])
})

test('外队按批次合并，报名日期可选，同名的独立排期和未开放日期互不影响',async t=>{
  const {discovery}=await import('../public/member.js')
  const {targets}=await import('../public/attendance.js')
  t.mock.method(Date,'now',()=>Date.parse('2026-12-01T09:00:00+08:00'))
  const {ctx,run}=fixture(t)
  const plan={clubId:'C21',title:'合唱基础练习',hours:2,venueId:'V01',slot:'18:00–19:30',notify:true}
  const {ids:[a,b,c]}=run('M004','training.schedule',{...plan,date:'2026-12-02',weeks:3})
  run('M004','training.schedule',{...plan,date:'2026-12-23',weeks:1})
  run('M002','training.trial',{sessionId:b,allowTrial:false})
  const guest=()=>ctx('M026')
  const offers=(filter={})=>discovery(guest(),filter).split('id="mc-trial-offers"')[1]
  const html=offers()
  assert.equal(html.match(/class="mc-event mc-lesson"/g).length,2)
  assert.equal(html.match(/周期训练/g).length,1)
  assert.match(html,/2 场可选/)
  assert.doesNotMatch(html,/12月9日/)
  assert.ok(!guest().data.trainingHub.sessions.some(t=>t.id===b))
  const key=html.match(/data-series="([^"]+)"/)[1]
  run('M001','roster.signup',{kind:'training',id:c})
  const selected=offers({trainingDates:new Map([[key,c]])})
  assert.ok(selected.includes('data-go="trainingDetail" data-id="'+c+'"'))
  assert.match(selected,new RegExp('1 人报名[\\s\\S]*?data-roster-id="'+c+'"\\s+data-trial'))
  run('M001','roster.signup',{demoMember:'M026',kind:'training',id:c,trial:true})
  assert.deepEqual(targets(guest()).filter(r=>r.lesson).map(r=>r.id),[c])
  assert.match(offers(),new RegExp('data-session-id="'+a+'"'))
  assert.doesNotMatch(offers(),/12月16日|2 场可选/)
})

test('训练卡按开课时间排列，已完成、未发布、已取消、本人已签到和其他队场次均不提供报名',async t=>{
  const {discovery}=await import('../public/member.js')
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T09:00:00+08:00'))
  const {ctx}=fixture(t)
  const user=ctx()
  const base={date:'2026-12-17',clubId:'C21',title:'周四排练',notified:true,roster:['M001'],slot:'18:00–19:30',hours:2}
  user.data.trainingHub.sessions=[{},{completed:true},{notified:false},{cancelledAt:'2026-12-17'},{member:true},
    {roster:['M005']},{slot:'10:30–12:00'}].map((fields,i)=>({...base,id:i+1,...fields}))
  assert.deepEqual([...discovery(user,{}).matchAll(/data-session-id="(\d+)"/g)].map(m=>m[1]),['7','1'])
})
