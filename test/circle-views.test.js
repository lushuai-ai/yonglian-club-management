'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const posts=()=>snapshot(s,'M001').leisure.posts
  return {
    s,posts,
    publish:demoMember=>perform(s,{role:'M001',demoMember,action:'leisure.post',clubId:'C21',text:'排练花絮'}).id,
    view:(role,ids,demoMember)=>perform(s,{role,demoMember,action:'leisure.view',ids}),
    find:id=>posts().find(p=>p.id===id)
  }
}

test('同一人每篇动态每天只计一次浏览，北京时间零点后重新计数，不展示访客身份',t=>{
  let now=Date.parse('2026-12-17T23:59:59+08:00')
  t.mock.method(Date,'now',()=>now)
  const {publish,view,find}=fixture(t)
  const first=publish(),second=publish()
  const before=find(first)
  assert.equal(before.views,0)
  assert.equal(view('M002',[first,first,second]).recorded,2)
  assert.equal(view('M002',[first]).recorded,0)
  assert.deepEqual(find(first),{...before,views:1})
  assert.equal(find(second).views,1)
  now+=1000
  view('M002',[first])
  assert.equal(find(first).views,2)
  assert.equal(find(second).views,1)
})

test('浏览量按当前会员区分，排除本人和后台管理员',t=>{
  const {publish,view,find}=fixture(t)
  const id=publish('M005')
  view('M001',[id],'M005')
  assert.equal(find(id).views,0)
  view('M001',[id])
  view('M001',[id],'M006')
  view('M001',[id],'M006')
  assert.throws(()=>view('M003',[id]),{status:403})
  view('M001',[id],'M003')
  assert.throws(()=>view('M004',[id]),{status:403})
  assert.equal(find(id).views,3)
})

test('删除动态后忽略迟到的浏览记录，同批其他动态照常统计，重置后清空',t=>{
  const {s,posts,publish,view,find}=fixture(t)
  const original=posts()
  const removed=publish(),kept=publish()
  view('M002',[removed])
  perform(s,{role:'M004',action:'leisure.deletePost',id:removed,confirm:true})
  assert.equal(view('M001',[removed,kept],'M003').recorded,1)
  assert.equal(s.one('SELECT 1 FROM leisure_views WHERE post=?',removed),undefined)
  assert.equal(find(removed),undefined)
  assert.equal(find(kept).views,1)
  view('M001',original.map(p=>p.id),'M003')
  s.transaction(s.reset)
  assert.equal(s.one('SELECT 1 FROM leisure_views'),undefined)
  assert.deepEqual(posts(),original)
})

test('浏览上报仅接受 1 至 50 个有效编号，非法批次不写入',t=>{
  const {publish,view,find}=fixture(t)
  const id=publish()
  for(const ids of [undefined,[],id,[id,0],[id,1.5],[String(id)],Array(51).fill(id)]){
    assert.throws(()=>view('M002',ids),{status:400})
  }
  assert.equal(find(id).views,0)
  assert.equal(view('M002',Array(50).fill(id)).recorded,1)
})
