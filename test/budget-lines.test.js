'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {perform}=require('../actions')
const {openStore}=require('../store')
const {snapshot}=require('../state')

function setup(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(action,data,role='M002')=>perform(s,{role,action,...data})
  const submit=(lines,id)=>act('submit',{name:'比赛方案',date:'2026-12-22',lines,id})
  const available=()=>snapshot(s,'M002').clubs.find(c=>c.id==='C21').available
  return {s,act,submit,available}
}

test('预算逐项记录数量、单价、供应商、备注，保留报价快照并按本队小计预占及结算',t=>{
  const {s,act,submit,available}=setup(t)
  const before=available()
  const priceId='PRC-DEMO-001'
  const quote=snapshot(s,'M002').prices.find(p=>p.id===priceId)
  const lines=[
    {category:'保险费',quantity:31,unit:'人',unitPrice:15000,amount:465000,priceId,quote:{price:0},remark:'年度保险'},
    {category:'餐饮费',quantity:8,quantityExpression:'2×4',unit:'人/天',unitPrice:30000,amount:240000,remark:'领队',supplier:'示例餐厅'},
    {category:'餐饮费',quantity:10,quantityExpression:'5*2',unit:'人/天',unitPrice:15000,amount:150000,remark:'跟队人员',supplier:'示例餐厅'},
    {category:'交通费',quantity:25,unit:'人',unitPrice:null,amount:0,covered:true,remark:'由赛事主办方承担'}
  ]
  const {id}=submit(lines)
  const order=s.getOrder(id)
  assert.equal(order.budget,855000)
  assert.equal(available(),before-855000)
  assert.deepEqual(order.lines[0],{...lines[0],quote,supplier:quote.supplier})
  assert.deepEqual(order.lines.slice(1,3),lines.slice(1,3))
  assert.equal(order.lines[3].covered,true)
  assert.deepEqual(snapshot(s,'M004').events.find(e=>e.id===id).lines,order.lines)
  act('review',{id,approve:false,note:'请补充分工'},'M004')
  assert.equal(available(),before)
  assert.equal(submit(order.lines,id).id,id)
  assert.deepEqual(s.getOrder(id).lines,order.lines)
  act('review',{id,approve:true},'M004')
  assert(!Object.hasOwn(snapshot(s,'M001').events.find(e=>e.id===id),'lines'))
  act('end',{id})
  const settle=amount=>act('settle',{id,actuals:[450000,240000,150000,amount],coachAttended:false},'M004')
  assert.throws(()=>settle(1),/外部承担/)
  assert.equal(s.getOrder(id).status,'待结算')
  settle(0)
  assert.equal(s.getOrder(id).status,'已结算')
  assert.equal(available(),before-840000)
  assert.deepEqual(s.getOrder(id).lines.map(({actual,...line})=>line),order.lines)
})

test('复合数量精确到千分位，小计四舍五入到分，错误单价、算式及过期报价不入账',t=>{
  const {s,submit}=setup(t)
  const good={category:'活动物资',quantity:1.005,quantityExpression:'0.335 × 3',unit:'米',unitPrice:100,amount:101}
  for(const change of [
    {quantity:0},{quantity:1.0051},{quantity:Infinity},{quantityExpression:'2×0.5'},{quantityExpression:'1 + 0.005'},
    {quantityExpression:'1.005×'},{quantityExpression:'0×0'},{quantityExpression:'1e0'},{amount:100},
    {unitPrice:null},{unitPrice:100.5},{unit:' '},{remark:'a'.repeat(501)},{priceId:'不存在'},
    {priceId:'PRC-DEMO-001',supplier:'其他供应商'},{covered:'false'}
  ])assert.throws(()=>submit([{...good,...change}]),{status:400})
  assert.equal(s.orders().length,0)
  const {id}=submit([good])
  assert.equal(s.getOrder(id).budget,101)
})

test('外部承担可不填单价和数量，必须说明承担方，不能产生本队预算或实付',t=>{
  const {s,act,submit,available}=setup(t)
  const before=available()
  const covered={category:'住宿费',covered:true,remark:'由主办方承担',amount:0}
  for(const change of [{unitPrice:1},{amount:1},{remark:' '},{priceId:'PRC-DEMO-001'}]){
    assert.throws(()=>submit([{...covered,...change}]),{status:400})
  }
  const {id}=submit([covered])
  assert.equal(s.getOrder(id).budget,0)
  act('review',{id,approve:true},'M004')
  act('end',{id})
  assert.throws(()=>act('settle',{id,actual:1,coachAttended:false,note:'超支'},'M004'),/外部承担/)
  act('settle',{id,actual:0,coachAttended:false},'M004')
  assert.equal(s.getOrder(id).status,'已结算')
  assert.equal(available(),before)
})
