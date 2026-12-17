'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const image=require('./fixtures/coach-photo.cjs')

function start(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const leader='M002',admin='M004'
  const {id}=perform(s,{role:leader,action:'submit',name:'合唱汇演',date:'2026-12-24',lines:[{category:'场地费',amount:50000}]})
  const act=(action,fields={},role=leader)=>perform(s,{role,action,id,...fields})
  const upload=coachProof=>act('coachProof.event',{coachProof})
  const view=(role=leader)=>act('coachProof.view',{kind:'event'},role)
  act('review',{approve:true},admin)
  return {s,id,act,upload,view}
}

test('负责人在活动结束后上传姓名和照片，管理员可核验，会员和匿名状态不返回凭证',t=>{
  const {s,id,act,upload,view}=start(t)
  const coachProof={name:'李老师',image}
  assert.throws(()=>upload(coachProof),{status:409})
  act('end')
  for(const role of ['M001','M003','M004']){
    assert.throws(()=>act('coachProof.event',{coachProof},role),{status:403})
  }
  for(const proof of [{name:' ',image},{name:'陈老师'},{name:'陈老师',image:'data:image/jpeg;base64,not-a-photo'}]){
    assert.throws(()=>upload(proof),{status:400})
  }
  assert.throws(()=>act('settle',{actual:1000}),/教练/)
  assert.throws(()=>act('settle',{actual:1000,coachAttended:true}),/教练/)
  assert.throws(()=>view(),{status:404})
  const saved=upload(coachProof)
  assert.equal(saved.name,'李老师')
  assert.equal(saved.by,'M002')
  assert.ok(saved.at)
  for(const role of ['M001',null,'M002','M004']){
    const event=snapshot(s,role).events.find(e=>e.id===id)
    assert.deepEqual(event.coachProof,['M002','M004'].includes(role)?saved:undefined)
    if(!role||role==='M001')assert(!JSON.stringify(event).includes(saved.name))
    assert(!JSON.stringify(event).includes('base64,'))
  }
  assert.deepEqual(view('M004'),{...saved,image})
  assert.throws(()=>view('M001'),{status:403})
  assert.throws(()=>act('coachProof.view',{kind:'event',id:'other'}),{status:404})
  assert.throws(()=>act('settle',{actual:1000,coachAttended:false}),{status:409})
  act('settle',{actual:1000,coachAttended:true})
  assert.throws(()=>upload(coachProof),{status:409})
  act('audit',{approve:false,note:'需核对姓名'},'M004')
  upload({name:'王老师',image})
  act('settle',{actual:1100,coachAttended:true})
  act('audit',{approve:true},'M004')
  assert.equal(view().name,'王老师')
  assert.throws(()=>upload(coachProof),{status:409})
  assert.equal(s.one('select count(*) as n from training_sign').n,0)
  s.transaction(s.reset)
  assert.throws(()=>view(),{status:404})
})

test('明确无教练的普通活动可以结算，旧教练身份无法独立访问',t=>{
  const {s,act,view}=start(t)
  const roles=snapshot(s,'M001').roles
  assert.deepEqual(Object.keys(roles).sort(),['M001','M002','M004'])
  assert.throws(()=>snapshot(s,'M003'),{status:403})
  assert.throws(()=>act('local.status',{},'M003'),{status:403})
  act('end')
  act('settle',{actual:1000,coachAttended:false})
  assert.equal(snapshot(s,'M004').events[0].coachAttended,false)
  assert.throws(()=>view(),{status:404})
})
