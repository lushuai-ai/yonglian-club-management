'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

test('负责人只看到获批安排，关联训练沿用名单权限，选择无教练时不授予权限',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,fields)=>perform(s,{role,action,...fields})
  const hub=()=>snapshot(s,'M002').trainingHub
  const {id:coachId}=act('M004','training.profile',{name:'胡老师',kind:'外聘',courses:['舞台指导'],rate:5000,memberId:'M020'})
  const {id:eventId}=act('M002','submit',{name:'春晚合唱演出',date:'2026-12-29',lines:[{category:'活动物资',amount:1000}]})
  const assigned=()=>hub().coaches.some(c=>c.id===coachId)
  assert.equal(assigned(),false)
  act('M004','review',{id:eventId,approve:true,coachId})
  assert.equal(assigned(),true)
  assert.equal(snapshot(s,'M002').events[0].coachName,'胡老师')
  for(const useCoach of [true,false]){
    const {requestId}=act('M002','training.apply',{title:'演出排练',clubId:'C21',eventId,useCoach,
      date:useCoach?'2026-12-20':'2026-12-21',hours:2,weeks:1,venueId:'V01',slot:'18:00–19:30'})
    const {ids:[id]}=act('M004','training.review',{requestId,approve:true})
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
