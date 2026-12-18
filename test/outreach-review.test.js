'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openLedgerStore}=require('./fixtures/ledger-demo.cjs')
const {snapshot}=require('../state')
const {leaderReview,leaderRecap,reviewedEvents}=require('../public/leader-review.js')
const {monthRange,yearOf}=require('../public/leader-schedule.js')
const {recap,recapList,yearReview}=require('../public/member.js')
const {openHonor}=require('../public/review-honors.js')

function fixture(t,club){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T09:00:00+08:00'))
  const s=openLedgerStore()
  t.after(()=>s.db.close())
  s.seed.training_month.push({id:'training-demo',club_id:'C02',year:2026,month:1,
    sessions:3,hours:6,attendances:18,cost:null,数据来源:'台账导入'})
  s.seed.role_assignment.find(r=>r.person_id==='M002').club_id=club
  const context=role=>({role,data:snapshot(s,role),esc:v=>String(v??'').replaceAll('<','&lt;'),money:n=>n/100})
  return {leader:context('M002'),member:context('M001')}
}

test('共享日期解析识别两种原表月份区间，年度筛选兼容仅填写年份、月份或完整日期的记录',()=>{
  assert.deepEqual(monthRange('2026年1月-2月').slice(1),['2026','1','2'])
  assert.deepEqual(monthRange('2026年4-5月').slice(1),['2026','4','5'])
  assert.deepEqual([{year:2023},{date_raw:'2024年10月'},{start_date:'2025-12-31'},{date:'2026-01-01'}].map(yearOf),
    ['2023','2024','2025','2026'])
})

test('回顾按原月份排序并保留跨期汇总，历史授课按编号去重、按条单列',t=>{
  const {leader}=fixture(t,'C07')
  const {data}=leader
  const rows=reviewedEvents({...data,archives:[...data.archives,...data.outreach]})
  assert.deepEqual(rows.filter(e=>e.isTeachingRecord).map(e=>e.id),['LES012','LES008','LES005'])
  const page=leaderReview(leader,{mode:'2026'})
  assert.match(page,/1<\/b> 场活动[\s\S]*3<\/b> 条授课记录/)
  assert.match(page,/2026-06-01 18:00-20:00[\s\S]*2026年4-5月[\s\S]*2026年1月-2月/)
  assert.equal(page.match(/跨期汇总/g).length,2)
  assert.doesNotMatch(page,/LES001|46174/)
  const detail=leaderRecap(leader,'LES008')
  for(const value of ['跨期汇总','2026年4-5月 17:30-19:30','对外授课或交流','示例网球场','服务单位','网球夜校',
    '授课或交流人员','匿名档案 P023','匿名档案 P024','20 课时','第 10 行'])assert.ok(detail.includes(value),value)
  assert.doesNotMatch(detail,/查看活动申请单|参与人数|参演人数|预算|实付/)
})

test('历史授课保留同单位不同日期，不改变训练统计，会员无法从回顾访问',t=>{
  const {leader,member}=fixture(t,'C02')
  const {outreach}=leader.data
  const page=leaderReview(leader)
  assert.equal(page.match(/data-id="LES\d+"/g).length,9)
  const training=html=>html.match(/<section class="mc-sheet lr-training"[\s\S]*?<\/section>/)[0]
  assert.equal(training(page),training(leaderReview({...leader,data:{...leader.data,outreach:[]}})))
  assert.doesNotMatch(yearReview(member,{})+recapList(member,outreach)+recap(member,'LES001',outreach),
    /LES001|示例培训中心|匿名档案 P002/)
})

test('正常申请的对外活动可填荣誉，历史授课单不能关联，授课字段仅负责人回顾可见',t=>{
  const {leader,member}=fixture(t,'C21')
  const order={id:'event-1',name:'音乐交流',date:'2026-12-11',status:'待结算',clubId:'C21',signups:[],
    activityType:'对外授课或交流',serviceUnit:'校外单位',lecturers:'<张老师>',teachingHours:1.5}
  leader.data.events.push(order)
  const detail=leaderRecap(leader,order.id)
  assert.match(detail,/校外单位[\s\S]*&lt;张老师>[\s\S]*1.5 课时[\s\S]*查看活动申请单/)
  assert.doesNotMatch(recapList(member,[order])+recap(member,order.id,[order]),/校外单位|张老师|1.5 课时/)

  const history={id:'lesson-1',isTeachingRecord:true}
  const dialog={setAttribute(){},querySelector:()=>({}),showModal(){}}
  globalThis.document={createElement:()=>dialog}
  t.after(()=>{delete globalThis.document})
  openHonor(leader,{querySelector:()=>({append(){}})},[history,order],{})
  assert.match(dialog.innerHTML,/value="event-1"/)
  assert.doesNotMatch(dialog.innerHTML,/lesson-1/)
  const msg=openHonor({...leader,toast:v=>v},null,[history],{})
  assert.match(msg,/暂无.*可关联/)
})
