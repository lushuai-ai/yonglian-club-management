'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

test('文体圈按发布标签统计，切换俱乐部、搜索和删除动态时同步更新',async t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const {renderCircleAdmin}=await import('../public/circle-admin.js')
  const act=(action,input)=>perform(s,{role:'M004',action,...input})
  const post=clubId=>act('leisure.post',{role:'M001',clubId,text:'新年分享'}).id
  const id=post('C21')
  post('C21')
  post('C07')
  act('leisure.like',{role:'M002',id,liked:true})
  for(const text of ['精彩','期待下次'])act('leisure.comment',{role:'M002',id,text})

  globalThis.IntersectionObserver=class {disconnect(){}}
  t.after(()=>delete globalThis.IntersectionObserver)
  const elements=new Map()
  const querySelector=key=>{
    if(!elements.has(key))elements.set(key,{value:'',querySelectorAll:()=>[]})
    return elements.get(key)
  }
  const ctx={data:snapshot(s,'M004'),role:'M004',esc:String,act,refresh(){},toast(){}}
  const filters={club:'',query:''}
  renderCircleAdmin({querySelector},ctx,filters,{icon:()=>''})
  const summary=querySelector('.ca-summary'),club=querySelector('select'),search=querySelector('input')
  club.focus=()=>{}
  const click=dataset=>({target:{closest:()=>({dataset})}})
  const counts=()=>Array.from(summary.innerHTML.matchAll(/<tr>(.*?)<\/tr>/gs),row=>
    Array.from(row[1].matchAll(/<td>(\d+)<\/td>/g),cell=>Number(cell[1]))).slice(1)
  search.value='新年分享'
  search.oninput()
  assert.match(summary.innerHTML,/合唱俱乐部.*网球俱乐部.*合计/s)
  assert.deepEqual(counts(),[[2,1,2],[1,0,0],[3,1,2]])
  summary.onclick(click({circleClub:'C21'}))
  assert.deepEqual(filters,{club:'C21',query:'新年分享'})
  assert.doesNotMatch(summary.innerHTML,/网球俱乐部/)
  assert.deepEqual(counts(),[[2,1,2]])
  assert.equal(querySelector('[role=status]').textContent,'2 条')
  const dialog=querySelector('dialog')
  dialog.showModal=()=>{dialog.open=true}
  dialog.close=()=>{dialog.open=false}
  querySelector('.ca-list').onclick(click({deletePost:id}))
  await querySelector('[data-confirm-delete]').onclick()
  assert.deepEqual(counts(),[[1,0,0]])
  summary.onclick(click({circleClub:''}))
  assert.equal(querySelector('[role=status]').textContent,'2 条')
  search.value='无匹配结果'
  search.oninput()
  assert.deepEqual(counts(),[[0,0,0]])
})
