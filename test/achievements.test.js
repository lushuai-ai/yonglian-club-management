'use strict'

const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

test('已结算活动关联一项荣誉和两篇报道，按来源筛选，恢复时级联清理', t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T18:30:00+08:00'))
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const leader='M002', admin='M004', date='2026-12-24'
  const {id}=perform(s,{role:leader,action:'submit',name:'合唱比赛',date,lines:[{category:'保险费',amount:50_000}]})
  const record=(fields,role=leader)=>perform(s,{role,action:'achievement',id,date,...fields})
  const award={kind:'honor',name:'比赛一等奖',issuer:'比赛组委会',level:'市级'}
  const report={kind:'publicity',title:'合唱比赛圆满举行',media:'文体周刊',url:'https://example.org/news'}
  assert.throws(()=>record(award),{status:409})
  perform(s,{role:admin,action:'review',id,approve:true})
  perform(s,{role:leader,action:'end',id})
  perform(s,{role:admin,action:'settle',id,actual:30_000,coachAttended:false})
  const before=snapshot(s)
  assert.throws(()=>record(award,admin),{status:403})
  assert.throws(()=>record({...award,id:'TRY-12'}),{status:404})
  for (const invalid of [
    {...award,issuer:'  '}, {...award,date:'2026-02-30'}, {...report,date:'2025-01-02'},
    {...report,url:'javascript:void(0)'}, {...report,media:''}, {...report,kind:'other'},
  ]) assert.throws(()=>record(invalid),{status:400})
  assert.deepEqual(snapshot(s).stats,before.stats)

  const honor=record(award).record
  const first=record(report).record
  const next=record({...report,media:'合唱月报',url:''}).record
  assert.throws(()=>record({...award,name:' 比赛一等奖 '}),{status:409})
  assert.throws(()=>record(report),{status:409})
  for (const item of [honor,first,next]) {
    assert.equal(item.activity_id,id)
    assert.equal(item.数据来源,'演示数据')
    assert.deepEqual(item.club_ids,['C21'])
  }
  const done=snapshot(s)
  assert.deepEqual(done.honors.filter(r=>r.activity_id===id),[honor])
  assert.deepEqual(done.publicity.filter(r=>r.activity_id===id),[next,first])
  assert.deepEqual(done.stats,{...before.stats,honors:26,publicity:52})
  assert.deepEqual(done.official,before.official)
  assert.deepEqual(done.events,before.events)

  s.transaction(s.reset)
  const clean=snapshot(s)
  assert.deepEqual(clean.honors,before.honors)
  assert.deepEqual(clean.publicity,before.publicity)
})
