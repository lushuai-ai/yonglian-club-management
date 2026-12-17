'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')

// Exercise the dialog handlers with real snapshots and no browser dependencies.
async function sheet(t,role='M001'){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T09:00:00+08:00'))
  const {openAttendance}=await import('../public/attendance.js')
  const db=openStore(':memory:')
  const act=(action,fields={})=>perform(db,{role,action,...fields})
  const fresh=(viewer=role)=>snapshot(db,viewer)
  const fields=new Map()
  const q=selector=>{
    if(!fields.has(selector))fields.set(selector,{})
    return fields.get(selector)
  }
  const dialog={
    querySelector:q,setAttribute(){},remove(){},
    showModal(){this.open=true},close(){this.open=false;this.onclose()}
  }
  const previous=global.document,previousWindow=global.window
  const confirm=t.mock.fn(()=>true)
  global.window={confirm}
  global.document=Object.assign(new EventTarget(),{
    querySelector:()=>null,createElement:()=>dialog,body:{append(){}}
  })
  t.after(()=>{
    if(dialog.open)dialog.close()
    if(previous===undefined)delete global.document
    else global.document=previous
    if(previousWindow===undefined)delete global.window
    else global.window=previousWindow
    db.db.close()
  })
  const toast=t.mock.fn(),refresh=t.mock.fn()
  const open=(...args)=>openAttendance({role,data:fresh(),esc:String,act,fresh,toast,refresh},...args)
  const sync=async()=>{
    document.dispatchEvent(new CustomEvent('yl-revision',{detail:db.revision()}))
    await new Promise(resolve=>setImmediate(resolve))
  }
  return {act,dialog,q,open,sync,toast,refresh,confirm,fresh}
}

test('未报名或仅候补时签到弹窗为空，指定未报名场次也无法打开签到表',async t=>{
  const {act,dialog,q,open,toast}=await sheet(t)
  act('notify',{role:'M002'})
  act('signup',{id:'TRY-DANCE'})
  open('activity','TRY-TENNIS')
  open('training',1)
  assert.equal(toast.mock.callCount(),2)
  assert.ok(!dialog.open)
  open()
  assert.match(dialog.innerHTML,/暂无可签到的活动或训练/)
  assert.doesNotMatch(dialog.innerHTML,/可报名活动|报名本场活动|data-attendance-enroll/)
  assert.ok(q('select').disabled&&q('[data-attendance-submit]').hidden)
  assert.equal(q('[data-attendance-home]').hidden,false)
})

test('签到弹窗只列本人报名的场次，另一窗口取消报名时移除选项且不自动改签其他场次',async t=>{
  const {act,dialog,q,open,sync,toast}=await sheet(t)
  const lesson={kind:'training',id:1}
  act('notify',{role:'M002'})
  act('roster.signup',lesson)
  act('signup',{id:'TRY-TENNIS'})
  act('signup',{id:'TRY-DANCE'})
  open('activity','TRY-TENNIS')
  assert.match(dialog.innerHTML,/已报名活动/)
  assert.doesNotMatch(dialog.innerHTML,/结束签到|data-attendance-end/)
  assert.match(dialog.innerHTML,/已报名训练/)
  assert.deepEqual([...dialog.innerHTML.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]),['activity:TRY-TENNIS','training:1'])
  act('roster.cancel',lesson)
  await sync()
  assert.doesNotMatch(q('select').innerHTML,/已报名训练/)
  assert.equal(q('select').value,'activity:TRY-TENNIS')
  act('roster.signup',lesson)
  act('cancel',{id:'TRY-TENNIS'})
  await sync()
  assert.equal(dialog.open,false)
  assert.match(toast.mock.calls.at(-1).arguments[0],/不可签到/)
})

test('负责人本人签到保留全场签到，取消结束不改状态，确认后刷新并交管理员结算',async t=>{
  const {act,open,q,dialog,sync,refresh,confirm,fresh,toast}=await sheet(t,'M002')
  const {id}=act('submit',{name:'合唱交流',date:'2026-12-24',lines:[{category:'保险费',amount:1000}]})
  act('review',{role:'M004',id,approve:true})
  const status=()=>fresh('M004').events.find(e=>e.id===id).status
  open('activity',id)
  assert.match(q('[data-attendance-submit]').innerHTML,/本人签到/)
  await q('form').onsubmit({preventDefault(){}})
  assert.equal(status(),'报名中')
  assert.equal(confirm.mock.callCount(),0)
  open('activity',id)
  const finish=q('[data-attendance-end]')
  assert.ok(q('[data-attendance-submit]').disabled)
  assert.ok(!finish.disabled&&!finish.hidden)
  assert.equal(finish.textContent,'结束签到')
  act('signup',{role:'M001',id})
  act('attendance.sign',{role:'M001',kind:'activity',id})
  await sync()
  confirm.mock.mockImplementationOnce(()=>false)
  await finish.onclick()
  assert.match(confirm.mock.calls[0].arguments[0],/合唱交流[\s\S]*报名 1 人，其中 1 人已签到[\s\S]*管理员结算/)
  assert.ok(dialog.open)
  assert.equal(status(),'报名中')
  await Promise.all([finish.onclick(),finish.onclick()])
  assert.equal(confirm.mock.callCount(),2)
  assert.equal(status(),'待结算')
  assert.equal(dialog.open,false)
  assert.equal(refresh.mock.callCount(),2)
  assert.match(toast.mock.calls.at(-1).arguments[0],/待管理员结算/)
})

test('结束签到仅对活动开放，体验场无需负责人本人代签，结束后转入回顾并保留会员出勤',async t=>{
  const {act,open,q,confirm,fresh}=await sheet(t,'M002')
  const {upcoming,archiveRows,yearReview,sampleDetail}=await import('../public/member.js')
  const id='TRY-12'
  act('notify')
  act('signup',{role:'M001',id})
  act('attendance.sign',{role:'M001',id,kind:'activity'})
  open('training',1)
  const finish=q('[data-attendance-end]')
  assert.ok(finish.hidden&&finish.disabled)
  await finish.onclick()
  assert.equal(confirm.mock.callCount(),0)
  q('select').value='activity:'+id
  q('select').onchange()
  assert.ok(!finish.hidden&&!finish.disabled)
  await finish.onclick()
  const leader=fresh()
  assert.equal(leader.sample.status,'待结算')
  assert.match(sampleDetail({data:leader,esc:String},leader.sample),/待管理员结算/)
  assert.ok(!leader.attendance.records.some(r=>r.id===id&&r.person==='M002'))
  assert.ok(!leader.trainingHub.sessions.find(t=>t.id===1).completed)
  const data=fresh('M001')
  assert.ok(!upcoming(data).some(e=>e.id===id))
  assert.equal(archiveRows(data).filter(e=>e.id===id).length,1)
  assert.match(yearReview({data,role:'M001',esc:String},{}),/1<\/b> 场参与/)
  assert.equal(data.merit.points,0)
})
