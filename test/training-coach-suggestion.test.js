'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const hub=role=>snapshot(s,role).trainingHub
  const apply=fields=>perform(s,{role:'M002',action:'training.apply',clubId:'C21',title:'分声部练习',
    date:'2026-11-03',hours:2,venueId:'V01',slot:'18:00–19:30',...fields})
  const review=(requestId,approve)=>perform(s,{role:'M004',action:'training.review',requestId,approve,note:approve?'':'请更新建议'})
  return {s,hub,apply,review}
}

test('建议教练仅负责人和管理员可核对，审批后自主训练仍可直接结课',t=>{
  const {s,hub,apply,review}=fixture(t)
  const {requestId}=apply({suggestedCoachName:' 朱老师 ',suggestedCoachUnit:' 文化中心 '})
  for(const role of ['M002','M004']){
    const r=hub(role).requests.find(r=>r.id===requestId)
    assert.equal(r.suggestedCoachName,'朱老师')
    assert.equal(r.suggestedCoachUnit,'文化中心')
  }
  assert.throws(()=>apply({suggestedCoachName:'另一位老师'}),/重复提交/)
  const {ids:[sessionId]}=review(requestId,true)
  const session=hub('M002').sessions.find(r=>r.id===sessionId)
  assert.ok(!session.coachId&&!session.teachingUnit)
  assert.doesNotMatch(JSON.stringify(session),/suggestedCoach/)
  assert.doesNotMatch(JSON.stringify(hub('M001')),/suggestedCoach|朱老师/)
  perform(s,{role:'M002',action:'training.complete',sessionId})
  assert.deepEqual(hub('M004').statements,[])
})

test('姓名与单位可分别填写，退回重提可替换或清空建议',t=>{
  const {hub,apply,review}=fixture(t)
  const {requestId}=apply({suggestedCoachUnit:'文化中心'})
  const current=()=>hub('M004').requests.find(r=>r.id===requestId)
  assert.equal(current().suggestedCoachUnit,'文化中心')
  assert.ok(!('suggestedCoachName' in current()))
  review(requestId,false)
  apply({requestId,suggestedCoachName:'孙老师',suggestedCoachUnit:''})
  assert.equal(current().suggestedCoachName,'孙老师')
  assert.ok(!('suggestedCoachUnit' in current()))
  review(requestId,false)
  apply({requestId,suggestedCoachName:'  ',suggestedCoachUnit:''})
  assert.ok(!('suggestedCoachName' in current())&&!('suggestedCoachUnit' in current()))
})

test('建议字段限制长度，不能覆盖教练库中的正式排课人选',t=>{
  const {s,hub,apply,review}=fixture(t)
  for(const fields of [{suggestedCoachName:'王'.repeat(61)},{suggestedCoachUnit:'甲'.repeat(81)}]){
    assert.throws(()=>apply(fields),{status:400})
  }
  const {requestId}=apply({coachId:'M003',course:'合唱排练',suggestedCoachName:'朱老师',suggestedCoachUnit:'文化中心'})
  const {ids:[sessionId]}=review(requestId,true)
  const lesson=hub('M004').sessions.find(r=>r.id===sessionId)
  assert.equal(lesson.coachId,'M003')
  assert.equal(lesson.coachName,'陈老师')
  assert.throws(()=>perform(s,{role:'M002',action:'training.complete',sessionId,coachProof:{name:'朱老师'}}),/教练姓名/)
})
