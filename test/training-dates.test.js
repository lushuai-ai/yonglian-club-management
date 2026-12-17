'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

const plan={clubId:'C21',title:'合唱集训',venueId:'V01',slot:'18:00–19:30',hours:2,date:'2026-11-30'}
const cycles=html=>[...html.matchAll(/<span class="mc-cycle">([^<]+)<\/span>/g)].map(m=>m[1])
function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const lead=(action,args)=>perform(s,{role:'M002',action,...args})
  const admin=(action,args)=>perform(s,{role:'M004',action,...args})
  const apply=fields=>lead('training.apply',{...plan,...fields})
  const approve=requestId=>admin('training.review',{requestId,approve:true})
  const member=(personId='M001')=>({role:'M001',personId,esc:String,data:snapshot(s,'M001',personId)})
  return {lead,admin,apply,approve,member,hub:()=>snapshot(s,'M004').trainingHub}
}

test('首尾同日只排一场，起止时间取场馆时段；无效日期、频率、非预约时段不能申请',t=>{
  const {apply,approve,hub}=fixture(t)
  for(const fields of [{endDate:'2026-11-29'},{endDate:'2026-11-31'},{endDate:'2027-01-01'},
    {date:'2026-06-30',endDate:'2026-07-01'},{endDate:'2026-12-02',frequency:'other'},{slot:'18:10–19:20'}]){
    assert.throws(()=>apply(fields),{status:400})
  }
  assert.equal(hub().requests.length,0)
  const {requestId}=apply({endDate:plan.date,startTime:'07:00',endTime:'23:00'})
  assert.deepEqual(hub().requests[0].days,[plan.date])
  assert.throws(()=>apply({weeks:1}),{status:409})
  const {ids}=approve(requestId)
  assert.equal(ids.length,1)
  const session=hub().sessions.find(r=>r.id===ids[0])
  assert.deepEqual([session.date,session.time,session.hours,session.recurring],[plan.date,plan.slot,2,false])
})

test('跨月每天一场，申请和审批均检查中间日冲突，整批通过后会员可逐场选择',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-11-29T09:00:00+08:00'))
  const {discovery}=await import('../public/member.js')
  const {lead,admin,apply,approve,hub,member}=fixture(t)
  const range={endDate:'2026-12-02'}
  const days=['2026-11-30','2026-12-01','2026-12-02']
  const hold=()=>admin('leisure.hold',{date:days[1],slot:plan.slot,venueId:plan.venueId})
  const first=hold()
  assert.throws(()=>apply(range),{status:409})
  admin('leisure.cancel',{id:first.id})
  const {requestId}=apply(range)
  assert.deepEqual(hub().requests[0].days,days)
  const second=hold()
  assert.throws(()=>approve(requestId),{status:409})
  assert.equal(hub().requests[0].status,'待审批')
  assert.deepEqual(member().data.trainingHub.sessions,[])
  assert.ok(!hub().sessions.some(r=>r.requestId===requestId))
  admin('leisure.cancel',{id:second.id})
  const {ids}=approve(requestId)
  assert.deepEqual(member().data.trainingHub.sessions.map(r=>r.date),days)
  const home=discovery(member(),{})
  assert.deepEqual(cycles(home),['周期训练 · 每天'])
  assert.match(home,/3 场可选/)
  assert.equal(home.match(/class="mc-event mc-lesson"/g).length,1)
  assert.deepEqual(member('M026').data.trainingHub.sessions.map(r=>r.date),days)
  for(const sessionId of [ids[0],ids[2]])lead('training.trial',{sessionId,allowTrial:false})
  const guest=member('M026')
  assert.deepEqual(guest.data.trainingHub.sessions.map(r=>r.date),[days[1]])
  assert.deepEqual(cycles(discovery(guest,{})),['周期训练 · 每天'])
})

test('按周排期以首日为准，截止日在两场之间时不额外排课，兼容旧周数',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-11-29T09:00:00+08:00'))
  const {trainingDates}=await import('../public/training-dates.js')
  const {discovery}=await import('../public/member.js')
  const {admin,member}=fixture(t)
  const days=['2026-11-30','2026-12-07','2026-12-14']
  assert.deepEqual(trainingDates({date:plan.date,weeks:3}).days,days)
  admin('training.schedule',{...plan,endDate:'2026-12-16',frequency:'weekly',notify:true})
  assert.deepEqual(member().data.trainingHub.sessions.map(r=>r.date),days)
  assert.deepEqual(cycles(discovery(member(),{})),['周期训练 · 每周一'])
})
