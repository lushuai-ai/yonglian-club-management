'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')

function fixture(t){
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-17T14:00:00+08:00')})
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const member=(action,fields={})=>perform(s,{role:'M001',action,...fields})
  const profile={height:170,weight:60,age:25,gender:'女'}
  member('coach.profile.save',{profile})
  member('coach.profile.save',{profile,demoMember:'M026'})
  s.run("INSERT INTO daily(person,date) VALUES('M001','2026-12-16'),('M026','2026-12-16')")
  perform(s,{role:'M002',action:'notify'})
  member('roster.signup',{kind:'training',id:1})
  member('checkin',{sessionId:1})
  member('signup',{id:'TRY-12'})
  return (question,demoMember)=>member('coach.ask',{question,demoMember,external:false})
}
const explanation=plan=>[plan.reply,...plan.picks.map(p=>p.reason)].join('\n')

test('教练区分本人已参加的训练、已报名的活动与普通打卡，不引用其他会员的记录',async t=>{
  const ask=fixture(t)
  const plan=await ask('帮我安排近期计划')
  assert.equal(plan.source,'local')
  const text=explanation(plan)
  assert.match(text,/(?:参加|参与|签到|出席)[^。\n]*周四合唱排练|周四合唱排练[^。\n]*(?:参加|参与|签到|出席)/)
  assert.match(text,/报名[^。\n]*合唱体验公开课|合唱体验公开课[^。\n]*报名/)
  assert.doesNotMatch(text,/每日签到/)
  assert(!plan.picks.some(p=>p.key==='event:TRY-12'||p.key==='training:1'))
  assert.deepEqual(new Set(plan.picks.map(p=>p.scope)),new Set(['joined','trial']))
  const other=await ask('帮我安排近期计划','M026')
  assert.doesNotMatch(explanation(other),/周四合唱排练|每日签到/)
})

test('明确要求两类时同时推荐本队和跨队场次，限定范围时尊重会员的选择',async t=>{
  const ask=fixture(t)
  for(const [question,expected] of [
    ['已加入和未加入的俱乐部都推荐',['joined','trial']],
    ['我参加过合唱，接下来还有什么推荐',['joined','trial']],
    ['只推荐已加入的俱乐部',['joined']],
    ['只推荐没加入的俱乐部',['trial']]
  ]){
    const {picks}=await ask(question)
    assert.deepEqual(new Set(picks.map(p=>p.scope)),new Set(expected),question)
  }
})
