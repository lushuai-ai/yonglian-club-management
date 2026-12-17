'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')

test('会员看板按编号去重，逐家核对名单，保留跨会信息并隔离仅台账模式',async t=>{
  const {rosterRows,clubRoster}=await import('../public/roster.js')
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const data=snapshot(s,'M004')
  const vm={official:false,clubs:data.clubs,ctx:{data}}
  const members=rosterRows(vm)
  const all=clubRoster(members,'')
  assert.equal(all.terms,data.stats.memberships)
  assert.equal(all.rows.length,data.stats.members)
  assert.equal(all.multi,41)
  for(const c of data.clubs){
    const {rows}=clubRoster(members,c.id)
    const expected=new Set(data.memberships.filter(m=>m.club_id===c.id).map(m=>m.person_id))
    assert.equal(rows.length,c.members)
    assert.deepEqual(new Set(rows.map(r=>r.id)),expected)
  }
  assert.equal(clubRoster(members,'C21').rows.find(p=>p.id==='M001').clubs.size,5)
  assert.deepEqual(rosterRows({...vm,official:true}),[])
})

test('同名会员独立统计，重复入会不重复显示，导入来源随俱乐部切换',async()=>{
  const {rosterRows,clubRoster}=await import('../public/roster.js')
  const clubs=[{id:'A',name:'网球'},{id:'B',name:'合唱'}]
  const data={
    people:[{id:'P1',name:'示例'},{id:'P2',name:'示例'}],
    memberships:[
      {person_id:'P1',club_id:'A'},
      {person_id:'P1',club_id:'B',source:'本地导入'},
      {person_id:'P1',club_id:'B',source:'本地导入'},
      {person_id:'P2',club_id:'A'}
    ]
  }
  const people=rosterRows({ctx:{data},clubs})
  const all=clubRoster(people,'')
  assert.equal(all.rows.length,2)
  assert.equal(all.multi,1)
  assert.equal(all.terms,4)
  const a=clubRoster(people,'A'),b=clubRoster(people,'B')
  assert.equal(a.rows[0].imports,0)
  assert.equal(b.rows.length,1)
  assert.equal(b.rows[0].imports,2)
  assert.equal(b.rows[0].clubs.size,2)
  assert.match(b.rows[0].search,/网球/)
})
