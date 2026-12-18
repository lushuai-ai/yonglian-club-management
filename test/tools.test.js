'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const image=require('./fixtures/coach-photo.cjs')
function setup(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  return {s,run:(action,data={},role='M004')=>perform(s,{...data,action,role})}
}
test('Excel 试导入二次校验、别名合并、跨会去重、正式来源隔离与重置',t=>{
  const {s,run}=setup(t)
  const before=snapshot(s)
  s.seed.club.find(c=>c.id==='C21').aliases.push('示例合唱团')
  const rows=['合唱俱乐部','示例合唱团','游泳俱乐部','待核实'].map((club,i)=>({row:i+2,values:['X1','测试会员',club,'2026-01-04','']}))
  const preview=run('importMembers',{rows})
  assert.equal(preview.count,2)
  assert.match(preview.results[1].error,/重复会籍/)
  assert.match(preview.results[3].error,/未核实的俱乐部/)
  assert.deepEqual(snapshot(s).stats,before.stats)
  assert.throws(()=>run('importMembers',{rows,commit:true},'M001'),{status:403})
  assert.equal(run('importMembers',{rows,commit:true}).count,2)
  const after=snapshot(s)
  assert.equal(after.stats.members,201)
  assert.equal(after.stats.memberships,252)
  assert.equal(after.stats.choir.members,14)
  assert.deepEqual(after.official,before.official)
  assert.equal(run('importMembers',{rows}).count,0)
  s.transaction(s.reset)
  assert.deepEqual(snapshot(s).stats,before.stats)
})
test('同一合同跨项目共享额度，空价待询，新活动可按原单复刻',t=>{
  const {s,run}=setup(t)
  const item={code:'TEST',supplier:'货品示例',year:2026,quota:330000,unit:'次',item:'演出服',price:4000}
  run('contract',item)
  run('contract',{...item,item:'灯光',price:null})
  assert.throws(()=>run('contract',{...item,item:'化妆',quota:410000}))
  const p=snapshot(s).prices
  assert.equal(p.at(-1).limit,item.quota)
  assert.equal(p.at(-2).tag,'待询价')
  assert.throws(()=>run('contract',item))
  const form={date:'2026-12-22',name:'游泳培训',clubId:'C01',reference:'ACT003',lines:[{category:'活动费',amount:50000}]}
  assert.throws(()=>run('submit',form,'M002'),{status:403})
  s.seed.role_assignment.find(r=>r.person_id==='M002').club_id=form.clubId
  assert.throws(()=>run('submit',form,'M002'),{status:403})
  assert.ok(!snapshot(s,'M002').histories.some(h=>h.id===form.reference))
  delete form.reference
  const {id}=run('submit',form,'M002')
  run('review',{id,approve:true})
  run('end',{id},'M002')
  run('settle',{id,actual:45000,coachAttended:false})
  assert.equal(snapshot(s).histories.find(h=>h.id===id).actual,45000)
  const copy=run('submit',{...form,reference:id,date:'2026-12-29'},'M002')
  assert.notEqual(copy.id,id)
  assert.equal(s.getOrder(copy.id).actual,null)
  assert.equal(snapshot(s).stats.choir.available,1000000)
})
test('录入新报价不改变已选合同，原单保留服务端参考价、申报额与两个责任单位',t=>{
  const {s,run}=setup(t)
  run('contract',{supplier:'测试甲',code:'HT-1',year:2025,quota:1000000,unit:'趟',item:'用车',price:99000})
  const quote=snapshot(s).prices.at(-1)
  run('contract',{supplier:'测试乙',code:'HT-2',year:2026,quota:2000000,unit:'趟',item:'用车',price:98000})
  const fields={name:'演出交流',date:'2026-12-22',organizer:'测试主办方',implementer:'测试执行单位',
    lines:[{category:'包车',amount:100000,priceId:quote.id,quantity:1,quote:{price:0}}]}
  const {id}=run('submit',fields,'M002')
  const order=s.getOrder(id)
  assert.deepEqual(order.lines[0].quote,quote)
  assert.equal(order.budget,100000)
  assert.equal(order.organizer,fields.organizer)
  assert.equal(order.implementer,fields.implementer)
  fields.lines[0].priceId='INVALID'
  assert.throws(()=>run('submit',fields,'M002'),/报价已失效/)
})
test('模拟登录一次码不能跨身份重放，退出立即失效',t=>{
  const {run}=setup(t)
  const {code}=run('local.code',{provider:'飞书'})
  assert.throws(()=>run('local.exchange',{code},'M001'))
  const {session}=run('local.exchange',{code})
  assert.throws(()=>run('local.exchange',{code}))
  assert.equal(run('local.status',{session}).provider,'飞书')
  run('local.logout',{session})
  assert.throws(()=>run('local.status',{session}))
})
test('年度汇报按俱乐部定位实际场次与已填成本，不把试导入、演示训练混入台账',async t=>{
  const {s,run}=setup(t)
  await run('model.clear',{type:'text'})
  run('importMembers',{rows:[{row:2,values:['TEST_M','测试会员','游泳俱乐部','2026-01-04','']}],commit:true})
  const {ids:[sessionId]}=run('training.schedule',{
    title:'游泳队合唱交流',coachId:'M003',clubId:'C01',course:'合唱排练',date:'2026-11-03',
    weeks:1,hours:2,venueId:'V01',slot:'18:00–19:30',notify:true,venueFee:10000,instructionFee:24000,otherCost:0
  })
  run('training.record',{sessionId,person:'TEST_M',type:'member'})
  s.seed.role_assignment.find(r=>r.person_id==='M002').club_id='C01'
  run('training.complete',{sessionId,coachProof:{name:'陈老师',image}},'M002')
  const report=await run('summary')
  const ref=title=>report.sources.find(r=>r.title===title)
  assert.ok(ref('训练场次').source.includes('#'+sessionId))
  assert.equal(ref('训练成本').value,'340 元')
  assert.doesNotMatch(ref('合唱训练').source,/#|演示/)
  assert.match(ref('会员').source,/本机试导入/)
  const official=await run('summary',{official:true})
  assert.equal(official.sources.find(r=>r.title==='训练成本').value,'未填')
  assert.equal(snapshot(s).official.sessions,71)
})
test('配置只保存在进程，状态不含密钥，保存不产生推理调用，未授权角色不能修改',async t=>{
  const {s,run}=setup(t)
  let calls=0
  t.mock.method(global,'fetch',async()=>{calls++;throw Error('offline')})
  const setting={type:'text',url:'https://example.invalid/chat',name:'example',key:'TEST-ONLY-NOT-AN-ACTUAL-KEY'}
  await assert.rejects(run('model.configure',{...setting,url:'http://example.invalid/chat'}))
  assert.throws(()=>run('model.configure',setting,'M001'))
  const info=await run('model.configure',setting)
  assert.equal(info.text.hasKey,true)
  assert.equal(JSON.stringify(info).includes(setting.key),false)
  assert.equal(JSON.stringify(snapshot(s)).includes(setting.key),false)
  await run('model.clear',{type:'text'})
  assert.equal((await run('model.status')).text.name,'')
  assert.equal(calls,0)
})
