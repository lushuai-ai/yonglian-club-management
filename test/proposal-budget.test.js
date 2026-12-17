'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const {parseNotice}=require('../notice-parser')
const editor=import('../public/proposal-budget.js')
const cents=value=>Math.round(Number(value)*100)
test('预算样表的十项合计与原件一致，含两笔食宿和一笔外部承担',async()=>{
  const {draftLines,budgetPayload}=await editor
  const {lines,total}=parseNotice(`物资名称 数量 单位 单价（元） 小计（元） 备注
保险 31 人 150 4650 年度保险
补给 1 批 2000 2000
交通食宿服装体检 25 人 / / 由主办方承担
拔河服 14 件 760 10640 指定供应商：示例厂
拔河鞋 15 双 799 11985
队服 7 套 900 6300
食宿 2人*4天 人/天 300 2400
食宿 5人*2天 人/天 150 1500
往返高铁 7 人 600 4200
不可预估费用 / / 1000 1000
合计（元）44675`,'拔河俱乐部')
  const {rows}=budgetPayload(draftLines(lines),cents)
  assert.equal(rows.length,10)
  assert.equal(rows[2].covered,true)
  assert.equal(rows[3].supplier,'示例厂')
  assert.deepEqual(rows.slice(6,8).map(x=>[x.quantity,x.quantityExpression]),[[8,'2×4'],[10,'5×2']])
  assert.equal(rows.reduce((n,r)=>n+r.amount,0),4467500)
  assert.equal(total,4467500)
})

test('单价推荐优先匹配服务项目与合同，不用合同备注猜测科目，参考样表不进入合同库',async t=>{
  const {recommend}=await editor
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const prices=()=>snapshot(s,'M002').prices
  assert.equal(recommend(prices(),'保险费','人')[0].price,2000)
  assert.equal(recommend(prices(),'交通费','趟')[0].price,120000)
  assert.equal(recommend(prices(),'拔河鞋','双')[0].tag,'样表参考')
  assert.ok(snapshot(s,'M004').prices.every(p=>p.tag!=='样表参考'))
  assert.equal(recommend(prices(),'餐饮费','人次').length,0)
  perform(s,{role:'M004',action:'contract',supplier:'供应商示例',code:'Q-01',year:2026,
    item:'拔河鞋',unit:'双',quota:1000000,price:70000,detail:'另有餐饮费'})
  const selected=recommend(prices(),'拔河鞋','双')[0]
  assert.equal(selected.supplier,'供应商示例')
  assert.equal(recommend(prices(),'餐饮费','人次').length,0)
})

test('旧单金额、待询价、乘式和外部承担在回填时保留',async()=>{
  const {draftLines,budgetPayload}=await editor
  const lines=draftLines([{category:'交通费',quantity:3,amount:10000,quote:{unit:'趟',price:3000}},
    {category:'住宿费',covered:true,remark:'主办方承担',amount:0}])
  const {rows}=budgetPayload(lines,cents)
  assert.equal(rows[0].amount,10000)
  assert.equal(rows[1].quantity,undefined)
  lines[0].quantity='2人×4天'
  lines[0].value=''
  assert.equal(budgetPayload(lines,cents).field,'value')
  lines[0].value='2.15'
  assert.equal(budgetPayload(lines,cents).rows[0].amount,1720)
  lines[0].quantity='2+4'
  assert.equal(budgetPayload(lines,cents).field,'quantity')
})
