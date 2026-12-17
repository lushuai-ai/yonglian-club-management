'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

const plan={clubId:'C21',title:'合唱集训',venueId:'V01',date:'2026-11-30',hours:2}
const early='08:00–09:30',next='09:30–10:30',late='18:00–19:30'
const when=t=>[t.date,t.slot]
function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const lead=(action,args)=>perform(s,{role:'M002',action,...args})
  const admin=(action,args)=>perform(s,{role:'M004',action,...args})
  const state=(role='M004')=>snapshot(s,role)
  const apply=fields=>lead('training.apply',{...plan,...fields})
  const approve=requestId=>admin('training.review',{requestId,approve:true})
  const booked=()=>state().leisure.occupied.filter(o=>o.kind==='training'&&o.name===plan.title).sort((a,b)=>a.id-b.id).map(when)
  const signup=id=>perform(s,{role:'M001',action:'roster.signup',kind:'training',id})
  return {lead,admin,state,apply,approve,booked,signup}
}

test('单天可选连续和不连续时段，按时间分场并独立占场、报名和取消',t=>{
  const {apply,approve,lead,state,booked,signup}=fixture(t)
  const slots=[early,next,late]
  const {requestId}=apply({slots:[late,early,next]})
  assert.deepEqual(state().trainingHub.requests[0].slots,slots)
  assert.throws(()=>apply({slots}),{status:409})
  assert.deepEqual(booked(),[])
  const {ids}=approve(requestId)
  assert.equal(ids.length,3)
  const hub=state().trainingHub
  assert.deepEqual(hub.requests[0].ids,ids)
  const sessions=hub.sessions.filter(r=>r.requestId===requestId)
  assert.deepEqual(sessions.map(r=>r.id),ids)
  assert.deepEqual(sessions.map(r=>r.time),slots)
  assert.ok(sessions.every(r=>r.series===ids[0]&&!r.recurring&&r.hours===2&&r.notified))
  assert.deepEqual(booked(),slots.map(slot=>[plan.date,slot]))
  const mine=()=>state('M001').trainingHub.sessions.filter(r=>ids.includes(r.id))
  signup(ids[2])
  lead('training.cancel',{sessionId:ids[1]})
  assert.deepEqual(booked(),[[plan.date,early],[plan.date,late]])
  assert.deepEqual(mine().map(r=>[r.id,r.registered]),[[ids[0],false],[ids[2],true]])
})

test('跨日申请按天和时段组合，审批遇到最后一场被占用时整批保持待审',t=>{
  const {apply,approve,admin,state,booked}=fixture(t)
  const endDate='2026-12-01'
  const {requestId}=apply({endDate,slots:[late,early]})
  const hold=admin('leisure.hold',{date:endDate,venueId:plan.venueId,slot:late})
  assert.throws(()=>approve(requestId),{status:409})
  assert.equal(state().trainingHub.requests[0].status,'待审批')
  assert.deepEqual(booked(),[])
  admin('leisure.cancel',{id:hold.id})
  const {ids}=approve(requestId)
  assert.deepEqual(booked(),[[plan.date,early],[plan.date,late],[endDate,early],[endDate,late]])
  assert.deepEqual(state('M001').trainingHub.sessions.filter(r=>ids.includes(r.id)).map(r=>r.frequency),
    ['daily','daily','daily','daily'])
})

test('管理员直接排期每周保留所选时段，跨场馆检查本队和教练的排期',t=>{
  const {admin,apply,state,booked}=fixture(t)
  const {ids}=admin('training.schedule',{...plan,coachId:'M003',slots:[late,next],frequency:'weekly',endDate:'2026-12-10'})
  assert.deepEqual(booked(),[[plan.date,next],[plan.date,late],['2026-12-07',next],['2026-12-07',late]])
  const rows=state().trainingHub.sessions.filter(r=>ids.includes(r.id))
  assert.equal(rows.length,4)
  assert.ok(rows.every(r=>r.frequency==='weekly'&&r.series===ids[0]))
  assert.throws(()=>apply({venueId:'V02',slots:[early,late]}),{status:409})
  assert.throws(()=>admin('training.schedule',{...plan,clubId:'C02',venueId:'V02',coachId:'M003',slots:[early,next]}),{status:409})
})

test('无效时段不能提交，旧单时段申请退回后可调整为多时段',t=>{
  const {apply,approve,admin,state,booked}=fixture(t)
  for(const slots of [[],[early,early],[early,'08:00–10:30'],[early,null],early]){
    assert.throws(()=>apply({slots}),{status:400})
  }
  assert.throws(()=>apply({slots:[],slot:early}),{status:400})
  assert.deepEqual(state().trainingHub.requests,[])
  const {requestId}=apply({slot:early})
  assert.throws(()=>apply({slots:[early]}),{status:409})
  admin('training.review',{requestId,approve:false,note:'改为分组训练'})
  assert.equal(apply({requestId,slots:[late,next]}).requestId,requestId)
  assert.deepEqual(state().trainingHub.requests[0].slots,[next,late])
  approve(requestId)
  assert.deepEqual(booked(),[[plan.date,next],[plan.date,late]])
})
