'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const {enrollLeader,jointActivity}=require('./fixtures/people-demo.cjs')

const lead='M002',admin='M004',member='M001',clubId='C21'
const findMember=board=>board.rows.find(r=>r.id===member)
function fixture(t){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T12:00:00+08:00'))
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,args={})=>perform(s,{...args,role,action})
  const roster=()=>snapshot(s,lead).nominations
  const nominate=(people=[member],reason='')=>act(lead,'merit.nominate',{clubId,people,reason})
  return {s,act,roster,nominate}
}

test('评优名额按本队年度会员去重计算，越权、重复或超额提报整批拒绝',t=>{
  const {s,act,roster,nominate}=fixture(t)
  assert.equal(roster().rows.length,13)
  assert.equal(roster().limit,1)
  for(const role of [member,admin]){
    assert.throws(()=>act(role,'merit.nominate',{clubId,people:[member]}),{status:403})
  }
  assert.throws(()=>act(lead,'merit.nominate',{clubId:'C07',people:[member]}),{status:403})
  assert.throws(()=>nominate([member,'M006']),{status:403})
  assert.throws(()=>nominate([member,member]),{status:400})
  assert.throws(()=>nominate([member,'M005']),{status:409})
  assert.equal(roster().used,0)
  // One member has two non-overlapping membership periods within the year.
  const rows=Array.from({length:6},(_,i)=>({values:['X'+i,'新会员'+i,clubId,'2026-01-01','2026-05-31']}))
  rows.push({values:['X0','新会员0',clubId,'2026-06-01']})
  act(admin,'importMembers',{rows,commit:true})
  assert.equal(roster().rows.length,19)
  assert.equal(roster().limit,1)
  act(admin,'importMembers',{rows:[{values:['X6','新会员6',clubId,'2026-01-01']}],commit:true})
  assert.equal(roster().limit,2)
  nominate([member,'X6'])
  assert.equal(roster().used,2)
  // A second club cannot use a shared member's pending nomination.
  s.seed.role_assignment.find(r=>r.person_id===lead).club_id='C07'
  assert.equal(roster().limit,1)
  assert.equal(roster().used,0)
  assert.equal(findMember(roster()).nomination,null)
  assert.throws(()=>act(lead,'merit.nominate',{clubId:'C07',people:[member]}),{status:409})
})

test('年度优秀会员独立审核，退回可重提，旧审核失效，通过和撤销同步称号与名额',t=>{
  const {s,act,roster,nominate}=fixture(t)
  assert.deepEqual(nominate([member],'全年热心服务'),{ok:true})
  const state=snapshot(s,admin)
  assert.equal(state.pendingNominations,1)
  assert.equal(state.events.length,0)
  assert.equal(state.trainingHub.requests.length,0)
  const first=findMember(act(admin,'merit.board')).nomination
  assert.equal(first.status,'待审核')
  assert.equal(first.reason,'全年热心服务')
  assert.equal(first.clubId,clubId)
  assert.throws(()=>nominate(['M005']),{status:409})
  for(const role of [member,lead]){
    assert.throws(()=>act(role,'merit.review',{id:first.id,approve:true}),{status:403})
  }
  act(admin,'merit.review',{id:first.id,approve:false,note:'请补充事迹'})
  assert.equal(roster().used,0)
  assert.equal(findMember(roster()).nomination.status,'已退回')
  assert.equal(findMember(roster()).nomination.note,'请补充事迹')
  nominate()
  const {id}=findMember(roster()).nomination
  assert.notEqual(id,first.id)
  assert.throws(()=>act(admin,'merit.review',{id:first.id,approve:true}),{status:409})
  const approved=findMember(act(admin,'merit.review',{id,approve:true}))
  assert.equal(approved.nomination.status,'已通过')
  assert.equal(snapshot(s,admin).pendingNominations,0)
  assert.equal(snapshot(s,member).merit.award.points,0)
  assert.equal(roster().used,1)
  assert.throws(()=>act(admin,'merit.review',{id,approve:false}),{status:409})
  assert.throws(()=>nominate(['M005']),{status:409})
  act(admin,'merit.recognize',{person:member,selected:false,expected:0})
  assert.equal(findMember(roster()).nomination.status,'已撤销')
  assert.equal(snapshot(s,member).merit.award,null)
  assert.equal(roster().used,0)
  nominate(['M005'])
  s.transaction(s.reset)
  assert.equal(roster().used,0)
  assert.ok(roster().rows.every(r=>!r.nomination))
})

test('画像和评优共用参与明细，报名、签到、个人奖与参与活动集体奖分别核对',t=>{
  const {s,act,roster,nominate}=fixture(t)
  const profile=()=>snapshot(s,admin).memberProfiles[member]
  const {id}=act(lead,'submit',{name:'合唱展演',date:'2026-12-20',lines:[{category:'服装',amount:1000}]})
  act(admin,'review',{id,approve:true})
  act(member,'signup',{id})
  act(member,'signup',{id:'TRY-DANCE'}) // 候补
  act(member,'signup',{id:'TRY-TENNIS'})
  act(lead,'notify')
  act(member,'roster.signup',{kind:'training',id:1})
  assert.equal(profile().activities.length,2)
  assert.ok(profile().activities.every(a=>a.registered&&!a.attended))
  assert.equal(profile().trainings[0].attended,false)
  assert.deepEqual(findMember(roster()).activities.map(a=>a.id),[id])
  for(let i=0;i<2;i++){
    act(member,'attendance.sign',{kind:'activity',id})
    act(member,'attendance.sign',{kind:'training',id:1})
  }
  act(lead,'end',{id})
  act(admin,'settle',{id,actual:500})
  const award={kind:'honor',id,date:'2026-12-20',issuer:'市文体协会',level:'市级'}
  act(lead,'achievement',{...award,name:'团体金奖'})
  act(lead,'achievement',{...award,name:'个人金奖',recipient_ids:[member]})
  nominate()
  const row=findMember(act(admin,'merit.board'))
  assert.deepEqual(row.profile,profile())
  assert.deepEqual(row.profile.activities.filter(a=>a.attended).map(a=>a.id),[id])
  assert.deepEqual(row.profile.trainings.map(t=>[t.id,t.registered,t.attended]),[[1,true,true]])
  assert.deepEqual(row.profile.honors.map(h=>[h.name,h.personal]).sort(),[['个人金奖',true],['团体金奖',false]])
  assert.ok(row.profile.honors.every(h=>h.activityId===id&&h.activityName==='合唱展演'))
  assert.deepEqual(snapshot(s,admin).memberProfiles.M005.honors,[])
  assert.equal(snapshot(s,member).memberProfiles,undefined)
  assert.equal(snapshot(s,member).nominations,undefined)
  act(lead,'merit.attendance',{id,person:member,selected:false})
  act(lead,'training.cancel',{sessionId:1})
  assert.deepEqual(profile().trainings,[])
  assert.ok(profile().activities.every(a=>!a.attended))
  assert.deepEqual(profile().honors.map(h=>h.name),['个人金奖'])
})

test('历史联合活动仅关联明确的参与人员，多项荣誉合计一场，保持原有积分',t=>{
  const {s,act,roster}=fixture(t)
  enrollLeader(s)
  jointActivity(s)
  for(const name of ['优秀组织奖','团体一等奖']){
    act(lead,'achievement',{kind:'honor',id:'ACT003',name,date:'2026-02-17',issuer:'文体协会',participant_ids:[member]})
  }
  const row=findMember(roster())
  assert.deepEqual(row.activities.map(a=>[a.id,a.registered,a.attended]),[['ACT003',false,true]])
  assert.equal(row.honors.length,2)
  assert.equal(snapshot(s,member).merit.points,0)
  assert.deepEqual(snapshot(s,admin).memberProfiles[lead].honors,[])
})
