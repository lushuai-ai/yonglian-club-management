'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {openLedgerStore}=require('./fixtures/ledger-demo.cjs')
const {snapshot}=require('../state')
const {perform}=require('../actions')

test.beforeEach(t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T18:30:00+08:00'))
})
function fixture(t){
  const s=openLedgerStore()
  t.after(()=>s.db.close())
  return s
}
function archive(data,id){
  const matches=data.archives.filter(a=>a.id===id)
  assert.equal(matches.length,1,id)
  return matches[0]
}
const payment={role:'M004',action:'settle',id:'ACT003',actual:12345,note:'联合演出交通费'}

test('本年归档活动缺少实付金额时待结算，保留归档状态，不要求有预算或精确日期',t=>{
  const data=snapshot(fixture(t),'M004')
  for(const id of ['ACT001','ACT002','ACT003','ACT005']){
    const row=archive(data,id)
    assert.equal(row.year,2026)
    assert.equal(row.status,'已归档')
    assert.equal(row.actual,null)
    assert.equal(row.settlementStatus,'待结算',id)
  }
})

test('跨俱乐部归档活动只结算一次，重启后原行保留实付分值，会员看不到结算信息，重置后恢复',t=>{
  const dir=mkdtempSync(join(tmpdir(),'yl-archive-settlement-'))
  const path=join(dir,'archive.sqlite')
  let s=openLedgerStore(path)
  t.after(()=>{if(s.db.isOpen)s.db.close();rmSync(dir,{recursive:true,force:true})})
  const before=snapshot(s,'M004')
  const original=archive(before,payment.id)
  const memberRow=archive(snapshot(s,'M001'),payment.id)
  assert.ok(original.club_ids.length>1)
  perform(s,payment)
  assert.equal(archive(snapshot(s,'M004'),payment.id).actual,payment.actual)
  s.db.close()
  s=openLedgerStore(path)
  assert.throws(()=>perform(s,{...payment,actual:1}),{status:409})
  const admin=snapshot(s,'M004')
  for(const view of [admin,snapshot(s,'M002')]){
    const row=archive(view,payment.id)
    assert.equal(row.status,'已归档')
    assert.equal(row.settlementStatus,'已结算')
    assert.equal(row.actual,payment.actual)
    assert.deepEqual(row.club_ids,original.club_ids)
  }
  assert.equal(archive(admin,payment.id).settlementNote,payment.note)
  const member=snapshot(s,'M001')
  assert.deepEqual(archive(member,payment.id),memberRow)
  assert.ok(!JSON.stringify(member).includes(payment.note))
  assert.deepEqual(s.orders(),[])
  assert.deepEqual(admin.events,[])
  assert.equal(admin.stats.events,before.stats.events)
  assert.deepEqual(admin.clubs,before.clubs)
  assert.equal(s.seed.activity.find(a=>a.id===payment.id).actual_cost,null)
  s.transaction(s.reset)
  assert.deepEqual(archive(snapshot(s,'M004'),payment.id),original)
})

test('归档结算拒绝越权、非法金额、未结束的体验场、往年活动、授课记录和未知编号，失败不改变原行',t=>{
  const s=fixture(t)
  const before=snapshot(s,'M004')
  for(const role of ['M001','M002'])assert.throws(()=>perform(s,{...payment,role}),{status:403})
  for(const actual of [-1,0.5,null,'',undefined,10_000_000_000]){
    assert.throws(()=>perform(s,{...payment,actual}),{status:400})
  }
  assert.throws(()=>perform(s,{...payment,id:s.sample.id,actual:0}),{status:409})
  for(const id of [before.priorArchives[0].id,before.outreach[0].id,'ACT999999']){
    assert.throws(()=>perform(s,{...payment,id}),{status:404})
  }
  assert.deepEqual(snapshot(s,'M004').archives,before.archives)
  assert.deepEqual(s.orders(),[])
})

test('本年手动补录的活动可以零元结算，保留复盘且不生成申请或重复结算',t=>{
  const s=fixture(t)
  const {id}=perform(s,{role:'M004',action:'ledger.add',name:'公益合唱交流',clubIds:['C21'],
    date:'2026-11-20',recap:'合唱团交流'})
  const before=snapshot(s,'M004')
  assert.equal(archive(before,id).settlementStatus,'待结算')
  perform(s,{...payment,id,actual:0,note:'无支出'})
  assert.throws(()=>perform(s,{...payment,id}),{status:409})
  const admin=snapshot(s,'M004')
  const row=archive(admin,id)
  assert.equal(row.status,'已归档')
  assert.equal(row.settlementStatus,'已结算')
  assert.equal(row.actual,0)
  assert.equal(row.review_note,'合唱团交流')
  assert.deepEqual(s.orders(),[])
  assert.deepEqual(admin.clubs,before.clubs)
})
