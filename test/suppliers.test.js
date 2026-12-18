'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const directory=require('../directory')
const editor=import('../public/proposal-budget.js')
const cents=value=>Math.round(Number(value)*100)
const contract={supplier:'春风赛事',item:'报名费',year:2026,unit:'人',code:'CF-18',price:3250,quota:null}

function setup(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const run=(action,data,role='M004')=>perform(s,{...data,action,role})
  const submit=line=>run('submit',{name:'联赛',date:'2026-12-26',lines:[line]},'M002')
  return {s,run,submit,leader:()=>snapshot(s,'M002'),admin:()=>snapshot(s,'M004')}
}

test('管理员可独立维护供应商，名称去重，会员不可见，负责人不能改库',t=>{
  const {s,run,leader,admin}=setup(t)
  const entry={name:'春风 A',service:'赛事报名'}
  for(const role of ['M001','M002'])assert.throws(()=>run('supplier.save',entry,role),{status:403})
  const {id}=run('supplier.save',entry)
  assert.throws(()=>run('supplier.save',{name:'春风ａ'}),/已存在/)
  assert.deepEqual(snapshot(s,'M001').suppliers,[])
  assert.equal(leader().suppliers.find(r=>r.id===id).count,0)
  run('supplier.save',{id,name:'春风 B',service:'交通费',active:false})
  assert.equal(admin().suppliers.find(r=>r.id===id).name,'春风 B')
  assert.ok(!leader().suppliers.some(r=>r.id===id))
  s.reset()
  assert.ok(!admin().suppliers.some(r=>r.name==='春风 B'))
})

test('教练指导合并人员、单位和教练课时报价，未确认人员及其他服务不可选',async t=>{
  const {s,run,submit,leader,admin}=setup(t)
  // 只在本用例中导入模拟报价，包含同一供应商的非指导项目和未确认供应商。
  s.seed.price.push(...[
    ['PRC009','示例工作室','排练录音',50],
    ['PRC010','示例工作室','教练指导',null],
    ['PRC011','示例培训中心','课时费',120],
    ['PRC012','示例运动学校','授课费',100],
    ['PRC013','','教练指导',90]
  ].map(([id,supplier,project,price])=>({id,supplier,project,price,unit:'课时',detail:'',
    price_status:price==null?'待询价':'模拟价',数据来源:'演示数据'})))
  directory.init(s)
  const {lookupRows,selectQuote,draftLines,budgetPayload}=await editor
  const [line]=draftLines([{category:'教练指导',quantity:2}])
  const options=()=>lookupRows(leader(),line,'')
  const choices=options()
  assert.deepEqual(choices.map(p=>p.id).sort(),['COACH-M003','PRC010','PRC011','PRC012'])
  assert.equal(choices.find(p=>p.coachId==='M003').price,12000)
  for(const p of choices)assert.ok(admin().suppliers.some(r=>r.id===p.supplierId&&r.guidance))
  const pending=choices.find(p=>p.id==='PRC010')
  assert.equal(pending.price,null)
  assert.ok(selectQuote(line,pending))
  assert.equal(budgetPayload([line],cents).field,'value')
  line.value='128.5'
  const [row]=budgetPayload([line],cents).rows
  const {id}=submit(row)
  assert.equal(s.getOrder(id).budget,25700)
  run('supplier.save',{id:pending.supplierId,name:pending.supplier,estimate:15500,unit:'场',guidance:true})
  const [updated]=options().filter(p=>p.supplierId===pending.supplierId)
  assert.deepEqual([updated.id,updated.price,updated.unit],['PRC010',15500,'场'])
  assert.equal(options().length,4)
  assert.equal(s.getOrder(id).lines[0].unitPrice,12850)
  assert.throws(()=>submit({...row,priceId:'PRC009'}),/指导标签/)
  run('supplier.save',{id:pending.supplierId,name:pending.supplier,guidance:false})
  assert.throws(()=>submit(row),/指导标签/)
  assert.throws(()=>submit({...row,priceId:undefined}),/指导标签/)
  assert.equal(options().length,3)
})

test('指导标签和预估报价可维护，停用后不再推荐，零价只允许选中公益报价',async t=>{
  const {run,leader,submit,s}=setup(t)
  const {lookupRows,selectQuote,draftLines,budgetPayload}=await editor
  const [line]=draftLines([{category:'教练指导',quantity:3}])
  const name='春风工作室'
  const {id}=run('supplier.save',{name,guidance:true,unit:'课时',estimate:0})
  const options=()=>lookupRows(leader(),line,name)
  assert.ok(selectQuote(line,options()[0]))
  const [row]=budgetPayload([line],cents).rows
  assert.equal(s.getOrder(submit(row).id).budget,0)
  assert.throws(()=>submit({...row,priceId:undefined}),/单价/)
  assert.throws(()=>submit({...row,category:'交通费'}),/单价/)
  for(const estimate of [-1,100.5,'12',1e10])assert.throws(()=>run('supplier.save',{id,name,estimate}),/报价/)
  run('supplier.save',{id,name,estimate:9850})
  directory.init(s)
  assert.equal(options()[0].price,9850)
  assert.throws(()=>submit(row),/单价/)
  run('supplier.save',{id,name,active:false})
  assert.deepEqual(options(),[])
  assert.throws(()=>submit(row),/失效/)
})

test('同名教练挂到原供应商，变更费率只同步新报价，预算不等于活动指派教练',async t=>{
  const {run,leader,submit,s,admin}=setup(t)
  const {lookupRows,selectQuote,draftLines,budgetPayload}=await editor
  const [line]=draftLines([{category:'教练指导',quantity:3}])
  const {id}=run('supplier.save',{name:'小 许',guidance:true,estimate:9500})
  const profile={name:'小许',kind:'外聘',courses:['声乐'],rate:10500}
  const {id:coachId}=run('training.profile',profile)
  const options=()=>lookupRows(leader(),line,'声乐')
  assert.equal(admin().suppliers.filter(s=>s.name.replace(/\s/g,'')==='小许').length,1)
  assert.throws(()=>run('training.profile',profile),/已绑定/)
  assert.deepEqual(options().map(p=>[p.supplierId,p.price,p.coachId]),[[id,10500,coachId]])
  assert.ok(selectQuote(line,options()[0]))
  const [row]=budgetPayload([line],cents).rows
  const order=submit(row)
  run('training.profile',{...profile,id:coachId,rate:13000})
  assert.equal(options()[0].price,13000)
  const saved=s.getOrder(order.id)
  assert.equal(saved.budget,31500)
  assert.equal(saved.lines[0].quote.price,10500)
  assert.equal(saved.coachId,undefined)
  s.db.exec('DROP TABLE suppliers')
  directory.init(s)
  assert.equal(options()[0].price,13000)
  s.reset()
  assert.equal(options().length,0)
  assert.ok(leader().prices.some(p=>p.coachId==='M003'))
})

test('没有匹配报价时不列供应商，手填须同时提供名称、单价和单位，保留原数量',async t=>{
  const {run,leader,submit,s}=setup(t)
  const {lookupRows,selectQuote,draftLines,budgetPayload}=await editor
  const {id}=run('supplier.save',{name:contract.supplier,service:'赛事报名服务'})
  run('supplier.save',{name:'清风旅行社'})
  const data=leader()
  const [line]=draftLines([{category:'报名费',quantity:3,unit:'人',unitPrice:6500}])
  for(const query of ['','赛事报名','春风','清风旅行社'])assert.deepEqual(lookupRows(data,line,query),[])
  const quote={supplierId:id,supplier:contract.supplier,price:6500,unit:'人'}
  for(const change of [{unit:''},{price:undefined},{price:0},{supplier:' '}])assert.equal(selectQuote(line,{...quote,...change}),false)
  assert.equal(line.supplier,'')
  assert.ok(selectQuote(line,quote))
  const [row]=budgetPayload([line],cents).rows
  const order=s.getOrder(submit(row).id)
  assert.equal(order.budget,19500)
  assert.equal(order.lines[0].supplierId,id)
  assert.equal(order.lines[0].supplier,contract.supplier)
  assert.deepEqual(budgetPayload(draftLines(order.lines),cents).rows,[row])
})

test('旧报价自动关联供应商，仅按名称和项目查找，停用后保留旧单并拦截旧草稿',async t=>{
  const {run,leader,admin,submit,s}=setup(t)
  const {lookupRows,selectQuote,draftLines,budgetPayload}=await editor
  run('contract',contract)
  run('contract',{...contract,supplier:'春风 赛事',item:'赛事组织',unit:'场',price:null})
  const data=leader()
  const [line]=draftLines([{category:'报名费',quantity:3,unit:'人',unitPrice:6500}])
  assert.deepEqual(lookupRows(data,line,'cf-18'),[])
  const results=lookupRows(data,line,'春风赛事')
  assert.equal(results.length,1)
  const {id,name,count}=data.suppliers.find(s=>s.name===contract.supplier)
  assert.equal(count,2)
  assert.equal(results[0].supplierId,id)
  assert.ok(selectQuote(line,results[0]))
  assert.equal(line.value,'32.5')
  assert.equal(line.unit,'人')
  const [row]=budgetPayload([line],cents).rows
  assert.equal(row.amount,9750)
  const order=s.getOrder(submit(row).id)
  assert.throws(()=>run('supplier.save',{id,name:'更名'}),/不能修改名称/)
  const other=run('supplier.save',{name:'春雨赛事'})
  assert.throws(()=>submit({...row,supplierId:other.id,supplier:'春雨赛事'}),/报价与供应商不一致/)
  run('supplier.save',{id,name,active:false})
  assert.ok(!leader().prices.some(p=>p.supplierId===id))
  assert.ok(admin().prices.some(p=>p.supplierId===id))
  assert.throws(()=>submit(row),/报价已失效/)
  assert.throws(()=>submit({...row,priceId:undefined}),/已停用/)
  assert.throws(()=>submit({...row,priceId:undefined,supplierId:undefined}),/已停用/)
  assert.throws(()=>run('contract',{...contract,code:'CF-19'}),/已停用/)
  assert.deepEqual(s.getOrder(order.id),order)
  run('supplier.save',{id,name,active:true})
  assert.ok(leader().prices.some(p=>p.supplierId===id))
})

test('保险费只显示带单价的保险报价，同一供应商的交通费、合同备注和无价保险均不混入',async t=>{
  const {run,leader,submit,s}=setup(t)
  const {lookupRows,selectQuote,draftLines,budgetPayload,recommend}=await editor
  const [line]=draftLines([{category:'保险费',unit:'人',quantity:6,quantityExpression:'2×3',unitPrice:15000,remark:'保留说明'}])
  assert.deepEqual(lookupRows(leader(),line,'').map(p=>p.id),['PRC-DEMO-001'])
  run('contract',{...contract,item:'意外险',unit:'份',price:1875})
  run('contract',{...contract,item:'交通',detail:'赠送保险费'})
  run('contract',{...contract,item:'保险费',price:null})
  run('contract',{...contract,code:'QA-2',item:'活动保险',price:2500})
  const data=leader()
  const offers=lookupRows(data,line,'')
  assert.equal(offers.length,3)
  assert.deepEqual(offers,recommend(data.prices,line.category,line.unit))
  assert.equal(lookupRows(data,line,'春风').length,2)
  for(const term of ['交通','包车','龙狮','腰鼓','音乐创作','赠送'])assert.deepEqual(lookupRows(data,line,term),[])
  const [quote]=lookupRows(data,line,'意外险')
  assert.equal(quote.project,'意外险')
  assert.ok(!selectQuote(line,data.prices.find(p=>p.project==='交通')))
  assert.ok(selectQuote(line,quote))
  assert.deepEqual([line.priceId,line.supplierId,line.supplier,line.unit,line.value,line.quantity,line.remark],
    [quote.id,quote.supplierId,contract.supplier,'份','18.75','2×3','保留说明'])
  const [row]=budgetPayload([line],cents).rows
  assert.equal(row.amount,11250)
  const [saved]=s.getOrder(submit(row).id).lines
  assert.deepEqual(saved.quote,quote)
  assert.deepEqual(budgetPayload(draftLines([saved],data.prices),cents).rows,[row])
})

test('空白自定义费用可按项目搜索，采用样表报价一起填入科目、供应商、价格与单位',async t=>{
  const {leader}=setup(t)
  const {lookupRows,selectQuote,draftLines}=await editor
  const [line]=draftLines([])
  const data=leader()
  const [quote]=lookupRows(data,line,'拔河鞋')
  assert.ok(selectQuote(line,quote))
  assert.deepEqual([line.category,line.supplier,line.value,line.unit],['拔河鞋','示例装备商','260','双'])
  assert.deepEqual(lookupRows(data,line,'队服'),[])
})

test('旧合同和台账在首次升级时归入供应商库，重复启动不覆盖停用状态或服务范围',t=>{
  const {s,run,admin}=setup(t)
  run('contract',contract)
  s.db.exec('DROP TABLE suppliers')
  directory.init(s)
  const data=admin()
  assert.ok(data.prices.every(p=>!p.supplier||p.supplierId))
  const {id,name}=data.suppliers.find(r=>r.name===contract.supplier)
  run('supplier.save',{id,name,service:'赛事',active:false})
  directory.init(s)
  const after=admin()
  assert.equal(after.suppliers.length,data.suppliers.length)
  assert.ok(after.suppliers.some(r=>r.id===id&&!r.active&&r.service==='赛事'))
})
