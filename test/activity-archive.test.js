'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {balance,snapshot}=require('../state')
const {list}=require('../activity-archive')

const entry={role:'M004',action:'ledger.add',name:'春日联合音乐会',clubIds:['C21','C20'],date:'2026-03-01'}
function fixture(t){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-25T16:05:00Z'))
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  return {s,add:fields=>perform(s,{...entry,...fields})}
}

test('补录仅管理员可用，校验俱乐部、北京时间、人数与活动内容，空值不作零处理',t=>{
  const {s,add}=fixture(t)
  for(const role of ['M001','M002'])assert.throws(()=>add({role}),{status:403})
  for(const fields of [
    {clubIds:[]},{clubIds:['C21','C21']},{clubIds:['C21','不存在']},{name:'   '},
    {date:'2026-02-29'},{endDate:'2026-02-28'},{endDate:'2026-12-27'},
    {participants:-1},{participants:0,performers:1},{performers:2.5},{participants:1000001},
    {location:'馆'.repeat(161)},{recap:'字'.repeat(1001)}
  ])assert.throws(()=>add(fields),{status:400})
  assert.deepEqual(list(s),[])
  const {id}=add({date:'2026-12-26',endDate:'',participants:'',performers:0})
  const [record]=list(s)
  assert.equal(record.id,id)
  assert.equal(record.end_date,'2026-12-26')
  assert.equal(record.participant_count,null)
  assert.equal(record.performer_count,0)
})

test('联合活动按同名、同日和俱乐部交集去重，涵盖历史、补录、体验与正式活动',t=>{
  const {s,add}=fixture(t)
  const archive=s.seed.activity.find(row=>row.id==='ACT003')
  assert.throws(()=>add({name:archive.name,date:archive.start_date,clubIds:['C21']}),{status:409})
  assert.throws(()=>add({name:s.sample.name,date:s.sample.date}),{status:409})
  const {id}=perform(s,{role:'M002',action:'submit',name:entry.name,date:entry.date,lines:[{category:'保险费',amount:2000}]})
  assert.throws(()=>add(),{status:409})
  perform(s,{role:'M004',action:'review',id,approve:true})
  assert.equal(s.getOrder(id).status,'待结算')
  assert.throws(()=>add(),{status:409})
  const first=add({date:'2026-03-02'})
  assert.throws(()=>add({name:' 春日 联合音乐会 ',date:'2026-03-02',clubIds:['C20']}),{status:409})
  const second=add({date:'2026-03-02',clubIds:['C07']})
  assert.notEqual(first.id,second.id)
  assert.equal(list(s).length,2)
})

test('跨年补录重启后保留，不影响申请和余额，相关负责人可关联荣誉，重置后清理',t=>{
  const dir=mkdtempSync(join(tmpdir(),'yl-ledger-'))
  const path=join(dir,'archive.sqlite')
  let s=openStore(path)
  t.after(()=>{if(s.db.isOpen)s.db.close();rmSync(dir,{recursive:true,force:true})})
  const before=balance(s,s.orders())
  const {id}=perform(s,{...entry,date:'2025-05-01',endDate:'2025-05-02',
    organizer:'活动组',location:'礼堂',level:'村级',activityType:'组织',participants:80,performers:12,
    recap:'联合演出',budget:10000,actual:9000})
  const unrelated=perform(s,{...entry,clubIds:['C01']})
  s.db.close()
  s=openStore(path)
  assert.deepEqual(s.orders(),[])
  assert.deepEqual(balance(s,s.orders()),before)
  assert.equal(s.seed.activity.some(row=>row.id===id),false)
  const row=list(s).find(row=>row.id===id)
  assert.equal(row.year,2025)
  assert.equal(row.end_date,'2025-05-02')
  assert.deepEqual(row.club_ids,['C21','C20'])
  assert.equal(row.participant_count,80)
  assert.equal(row.performer_count,12)
  assert.equal(row.recap,'联合演出')
  assert.equal(row.budget,null)
  assert.equal(row.actual_cost,null)
  const leader=snapshot(s,'M002')
  assert.ok(leader.archives.some(a=>a.id===id))
  assert.ok(!leader.archives.some(a=>a.id===unrelated.id))
  const award={role:'M002',action:'achievement',kind:'honor',name:'优秀奖',issuer:'活动组',
    date:'2025-05-02',participant_ids:['M001']}
  assert.throws(()=>perform(s,{...award,id:unrelated.id}),{status:403})
  assert.equal(perform(s,{...award,id}).record.activity_id,id)
  const member=snapshot(s,'M001')
  assert.ok(member.archives.some(a=>a.id===id))
  assert.ok(member.honors.some(h=>h.activity_id===id))
  s.transaction(s.reset)
  assert.deepEqual(list(s),[])
  assert.equal(s.one('SELECT COUNT(*) AS n FROM achievements').n,0)
})
