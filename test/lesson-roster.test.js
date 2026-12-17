'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

test('负责人可选择教练，关联活动不分配名单权限，仅有教练的训练开放对应的带队名单',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,fields)=>perform(s,{role,action,...fields})
  const hub=()=>snapshot(s,'M002').trainingHub
  const {id:coachId}=act('M004','training.profile',{name:'胡老师',kind:'外聘',courses:['舞台指导'],rate:5000,memberId:'M020'})
  const {id:eventId}=act('M002','submit',{name:'春晚合唱演出',date:'2026-12-29',lines:[{category:'活动物资',amount:1000}]})
  const assigned=()=>hub().coaches.some(c=>c.id===coachId)
  assert.equal(assigned(),false)
  assert.deepEqual(hub().availableCoaches.find(c=>c.id===coachId),{id:coachId,name:'胡老师',courses:['舞台指导'],active:true})
  act('M004','review',{id:eventId,approve:true})
  assert.equal(assigned(),false)
  assert.equal(snapshot(s,'M002').events[0].coachName,undefined)
  for(const useCoach of [true,false]){
    const {requestId}=act('M002','training.apply',{title:'演出排练',clubId:'C21',eventId,coachId:useCoach?coachId:null,
      date:useCoach?'2026-12-20':'2026-12-21',hours:2,weeks:1,venueId:'V01',slot:'18:00–19:30'})
    const {ids:[id]}=act('M004','training.review',{requestId,approve:true})
    assert.equal(assigned(),true)
    assert.throws(()=>act('M001','roster.view',{kind:'event',id:eventId,demoMember:'M020'}),{status:403})
    const lesson=hub().sessions.find(t=>t.id===id)
    assert.equal(lesson.eventId,eventId)
    assert.equal(lesson.eventName,'春晚合唱演出')
    assert.equal(lesson.coachId,useCoach?coachId:null)
    act('M001','roster.signup',{kind:'training',id})
    const roster=demoMember=>act('M001','roster.view',{kind:'training',id,demoMember})
    if(useCoach)assert.equal(roster('M020').rows[0].name,'张三')
    else assert.throws(()=>roster('M020'),{status:403})
    assert.throws(()=>roster('M003'),{status:403})
  }
})
