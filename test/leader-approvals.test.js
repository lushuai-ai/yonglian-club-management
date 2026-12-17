'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const leader='M002',admin='M004'

async function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const {leaderApprovals}=await import('../public/leader-approvals.js')
  const render=()=>leaderApprovals({data:snapshot(s,leader),role:leader,roles:s.roles,
    esc:x=>String(x??'').replaceAll('<','&lt;'),money:x=>x/100},()=>'')
  return {render,lead:(action,args)=>perform(s,{...args,role:leader,action}),
    decide:(action,args)=>perform(s,{...args,role:admin,action})}
}

test('审核分列本人提交的活动和训练，体验场和直接排期不充当申请',async t=>{
  const {render}=await fixture(t)
  const html=render()
  assert.match(html,/活动方案与预算[\s\S]*暂未提交活动方案和预算/)
  assert.match(html,/训练申请[\s\S]*暂未提交训练申请/)
  assert.doesNotMatch(html,/合唱体验公开课|周四合唱排练/)
})

test('活动预算跟踪驳回、重提和批复，保留原单入口，隐藏上轮意见',async t=>{
  const {render,lead,decide}=await fixture(t)
  const form={name:'合唱交流会',date:'2026-12-28',lines:[{category:'保险费',amount:20000}]}
  const {id}=lead('submit',form)
  assert.match(render(),/待审批[\s\S]*¥200[\s\S]*等待审核/)
  assert.ok(render().includes('data-go="detail" data-id="'+id+'"'))
  decide('review',{id,approve:false,note:'请核对人数'})
  assert.match(render(),/已驳回[\s\S]*请核对人数[\s\S]*查看并修改/)
  lead('submit',{id,...form})
  assert.doesNotMatch(render(),/请核对人数|已驳回|已通过/)
  decide('review',{id,approve:true,note:'同意方案'})
  assert.match(render(),/管理员已通过[\s\S]*已发布[\s\S]*同意方案/)
})

test('训练按申请展示多个时段、退回意见、重新排课及部分取消',async t=>{
  const {render,lead,decide}=await fixture(t)
  const form={clubId:'C21',title:'合唱集训',venueId:'V01',date:'2026-11-30',hours:2,slots:['08:00–09:30','18:00–19:30']}
  const {requestId}=lead('training.apply',form)
  assert.match(render(),/08:00–09:30、18:00–19:30[\s\S]*2 场[\s\S]*待排课/)
  assert.ok(render().includes('data-module="trainingApply" data-request="'+requestId+'"'))
  decide('training.review',{requestId,approve:false,note:'换个时间'})
  assert.match(render(),/已退回[\s\S]*换个时间[\s\S]*查看并修改/)
  lead('training.apply',{...form,requestId,date:'2026-12-01'})
  const {ids}=decide('training.review',{requestId,approve:true})
  lead('training.cancel',{sessionId:ids[0]})
  assert.match(render(),/已通过[\s\S]*已排课[\s\S]*已取消 1 场/)
  assert.doesNotMatch(render(),/换个时间/)
})
