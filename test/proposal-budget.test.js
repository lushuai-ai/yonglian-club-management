'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {parseNotice}=require('../notice-parser')
const editor=import('../public/proposal-budget.js')
const cents=value=>Math.round(Number(value)*100)
test('虚构预算样表的十项合计与填报金额一致，含两笔食宿和一笔外部承担',async()=>{
  const {draftLines,budgetPayload}=await editor
  const {lines,total}=parseNotice(`物资名称 数量 单位 单价（元） 小计（元） 备注
保险 31 人 150 4650 年度保险
补给 1 批 2000 2000
交通食宿服装体检 25 人 / / 由主办方承担
拔河服 14 件 180 2520 指定供应商：示例装备商
拔河鞋 15 双 260 3900
队服 7 套 320 2240
食宿 2人*4天 人/天 300 2400
食宿 5人*2天 人/天 150 1500
往返高铁 7 人 450 3150
不可预估费用 / / 1000 1000
合计（元）23360`,'拔河俱乐部')
  const {rows}=budgetPayload(draftLines(lines),cents)
  assert.equal(rows.length,10)
  assert.equal(rows[2].covered,true)
  assert.equal(rows[3].supplier,'示例装备商')
  assert.deepEqual(rows.slice(6,8).map(x=>[x.quantity,x.quantityExpression]),[[8,'2×4'],[10,'5×2']])
  assert.equal(rows.reduce((n,r)=>n+r.amount,0),2336000)
  assert.equal(total,2336000)
})

test('单价按服务与单位匹配，样表仅供参考，旧报价的合同信息不参与排序、搜索或展示',async t=>{
  const {recommend,lookupRows,lineInfo,budgetEditor,draftLines}=await editor
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const prices=()=>snapshot(s,'M002').prices
  assert.equal(recommend(prices(),'保险费','人')[0].price,2000)
  assert.equal(recommend(prices(),'交通费','趟')[0].price,120000)
  assert.equal(recommend(prices(),'拔河鞋','双')[0].tag,'样表参考')
  assert.ok(snapshot(s,'M004').prices.every(p=>p.tag!=='样表参考'))
  assert.equal(recommend(prices(),'餐饮费','人次').length,0)
  const category='拔河鞋',unit='双'
  const quote={id:'price',supplier:'供应商示例',project:category,unit,price:25000,detail:'另有餐饮费'}
  const legacy={...quote,id:'legacy',supplier:'旧档',contract:'Q-01',tag:'合同价',year:2026,limit:1000000}
  const data={prices:[...prices(),quote,legacy],suppliers:[]}
  assert.deepEqual(recommend(data.prices,category,unit).slice(0,2),[quote,legacy])
  assert.equal(recommend(data.prices,'餐饮费','人次').length,0)
  const ctx={data,esc:String,money:n=>n/100}
  const row={category,unit,quote:legacy,amount:25000,quantity:1,unitPrice:25000}
  for(const term of ['Q-01','2026'])assert.deepEqual(lookupRows(data,row,term),[])
  for(const html of [lineInfo(row,ctx),budgetEditor(ctx,{lines:draftLines([row])},cents,80000)]){
    assert.match(html,/旧档.*¥250/s)
    assert.doesNotMatch(html,/合同|Q-01|2026|1000000/)
  }
})

test('教练指导只列启用且带指导标签的项目，保留多项报价、原科目和数量，待询价允许补录',async()=>{
  const {lookupRows,selectQuote,draftLines,budgetPayload,budgetEditor}=await editor
  const suppliers=['示例教练','腰鼓队','已停用','设备供应商'].map((name,i)=>({id:i+1,name,active:i!==2,guidance:i!==3}))
  const entry=(i,project,price,unit)=>({id:project,supplierId:i+1,supplier:suppliers[i].name,guidance:true,project,price,unit})
  const coach=entry(0,'球类教学',18550,'课时')
  const second=entry(0,'团队训练',30000,'场')
  const pending=entry(1,'腰鼓指导',null,null)
  const other={...entry(1,'教练指导',9000,'件'),guidance:false}
  const data={suppliers,prices:[coach,second,pending,other,entry(2,'比赛指导',20000,'次'),entry(3,'器材指导',8000,'件')]}
  const ctx={data,esc:String,money:n=>n/100}
  const [line]=draftLines([{category:'教练指导',quantity:6,quantityExpression:'2×3',remark:'排练'}])
  const render=()=>budgetEditor(ctx,{lines:[line]},cents,300000)
  assert.match(render(),/data-pb-add="\d+"><span>＋<\/span>教练指导<\/button>.*value="课时".*>选教练</s)
  assert.deepEqual(lookupRows(data,line,''),[coach,second,pending])
  assert.deepEqual(lookupRows(data,line,'腰鼓'),[pending])
  assert.equal(selectQuote(line,other),false)
  assert.equal(selectQuote(line,{...other,id:undefined}),false)
  assert.ok(selectQuote(line,second))
  assert.deepEqual([line.category,line.supplier,line.value,line.unit,line.quantity,line.remark],['教练指导','示例教练','300','场','2×3','排练'])
  assert.ok(selectQuote(line,pending))
  assert.deepEqual([line.supplierId,line.priceId,line.unit,line.value],[2,pending.id,'课时',''])
  assert.match(render(),/腰鼓队.*请填写预估单价/s)
  assert.equal(budgetPayload([line],cents).field,'value')
  line.value='100.50'
  line.quantity='2人×3课时'
  const [row]=budgetPayload([line],cents).rows
  assert.equal(row.amount,60300)
  assert.equal(row.quantityExpression,'2×3')
  assert.deepEqual(budgetPayload(draftLines([row],data.prices),cents).rows,[row])
})

test('公益指导可采用零元报价，普通手填、待询价和旧课时费仍校验正数',async()=>{
  const {selectQuote,draftLines,budgetPayload}=await editor
  const quote={id:'free',supplierId:8,supplier:'公益教练',guidance:true,price:0,project:'授课费',unit:'课时'}
  const [line]=draftLines([{category:'教练 指导',quantity:2,unitPrice:0}])
  assert.equal(budgetPayload([line],cents).field,'value')
  assert.ok(selectQuote(line,quote))
  const [row]=budgetPayload([line],cents).rows
  assert.equal(row.category,'教练指导')
  assert.equal(row.amount,0)
  assert.deepEqual(budgetPayload(draftLines([{...row,quote}]),cents).rows,[row])
  assert.ok(selectQuote(line,{...quote,price:null}))
  line.value='0'
  assert.equal(budgetPayload([line],cents).field,'value')
  const [old]=draftLines([{category:'课时费',unit:'课时',amount:20000}])
  assert.equal(selectQuote(old,quote),false)
  assert.ok(selectQuote(old,{...quote,price:22200}))
  assert.equal(old.category,'课时费')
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
