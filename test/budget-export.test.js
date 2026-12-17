'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const {budgetRows,exportBudget,walletPanel}=require('../public/budget.js')

test('年度预算导出全部俱乐部，预占和实际结算分列，汇总使用全局执行率',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const submit=name=>perform(s,{role:'M002',action:'submit',name,date:'2026-12-21',lines:[{category:'保险费',amount:50_000}]})
  const {id}=submit('合唱演出')
  perform(s,{role:'M004',action:'review',id,approve:true})
  perform(s,{role:'M002',action:'end',id})
  perform(s,{role:'M004',action:'settle',id,actual:30_005,coachAttended:false})
  submit('合唱交流')
  const {clubs,stats,events}=snapshot(s,'M004')
  const vm={official:false,stats,clubs,events,club:clubs[0],ctx:{esc:String,money:v=>v/100}}
  assert.match(walletPanel(vm),/data-export-budget.*导出 Excel/)
  const rows=budgetRows(vm)
  assert.equal(rows.length,vm.clubs.length+2)
  assert.deepEqual(rows.slice(1,-1).map(r=>r[0]),vm.clubs.map(c=>c.id))
  assert.deepEqual(rows.find(r=>r[0]==='C21'),['C21','合唱俱乐部',10000,500,300.05,9199.95,30005/1000000])
  assert.deepEqual(rows.at(-1),['合计',vm.clubs.length+' 家俱乐部',266000,500,300.05,265199.95,30005/26600000])
  assert.doesNotMatch(walletPanel({official:true}),/data-export-budget/)
  assert.equal(exportBudget({official:true}),undefined)
})

test('预算工作簿保留未填金额与真实零值，数值列按金额或百分比展示，汇总行不参与筛选',async t=>{
  const clubs=[
    {id:'C01',name:'甲',limit:20000,spent:2500,reserved:0,available:17500},
    {id:'C02',name:'乙',limit:null,spent:null,reserved:null,available:null},
    {id:'C03',name:'丙',limit:0,spent:0,reserved:0,available:0}
  ]
  const vm={clubs,stats:clubs[0]}
  const rows=budgetRows(vm)
  assert.deepEqual(rows[2].slice(2),[null,null,null,null,null])
  assert.deepEqual(rows[3].slice(2),[0,0,0,0,null])
  let blob,filename
  t.mock.method(URL,'createObjectURL',file=>{blob=file;return 'blob:budget'})
  t.mock.method(URL,'revokeObjectURL',()=>{})
  t.mock.method(globalThis,'setTimeout',fn=>fn())
  const link={click(){filename=this.download},remove(){}}
  globalThis.document={createElement:()=>link,body:{append(){}}}
  t.after(()=>{delete globalThis.document})
  exportBudget(vm)
  assert.match(filename,/2026.*预算.*演示数据\.xlsx$/)
  const xml=Buffer.from(await blob.arrayBuffer()).toString('utf8')
  assert.match(xml,/sheet name="年度预算"/)
  assert.match(xml,/r="E2" s="2"><v>25<\/v>/)
  assert.match(xml,/r="G2" s="3"><v>0\.125<\/v>/)
  assert.doesNotMatch(xml,/r="[C-G]3"|r="G4"/)
  assert.match(xml,/r="G5" s="6"><v>0\.125<\/v>/)
  assert.match(xml,/numFmtId="10"/)
  assert.match(xml,/autoFilter ref="A1:G4"/)
})
