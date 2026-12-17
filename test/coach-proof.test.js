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

test('活动无教练字段，不能上传或读取教练凭证，管理员可直接按实付结算',t=>{
  const {s,id,act,upload,view}=start(t)
  const proof={name:'李老师',image}
  assert.throws(()=>upload(proof),{status:403})
  act('end')
  for(const role of ['M001','M002','M003','M004']){
    assert.throws(()=>act('coachProof.event',{coachProof:proof},role),{status:403})
  }
  assert.throws(()=>act('settle',{actual:1000,coachAttended:true},'M004'),/仅适用于训练/)
  assert.throws(()=>act('settle',{actual:1000}),{status:403})
  act('settle',{actual:1000},'M004')
  const e=s.getOrder(id)
  assert.equal(e.status,'已结算')
  assert.equal(e.actual,1000)
  for(const key of ['coachId','coachName','teachingUnit','coachAttended','coachProof'])assert.ok(!(key in e))
  assert.throws(()=>view('M004'),/仅适用于训练/)
  assert.equal(s.one('SELECT COUNT(*) AS n FROM coach_proofs').n,0)
  assert.equal(s.one('SELECT COUNT(*) AS n FROM training_sign').n,0)
})

test('旧活动的未指定标记、授课人及照片不再进入活动页面，历史原件不受影响',t=>{
  const {s,id,act,view}=start(t)
  const fields=['coachId','coachName','teachingUnit','coachAttended','coachProof']
  const original=s.getOrder(id)
  s.save({...original,coachId:null},'M004','旧版审批')
  assert.ok(!('coachId' in snapshot(s,'M002').events.find(e=>e.id===id)))
  s.save({...original,coachId:'M003',coachName:'陈老师',teachingUnit:'原授课单位',coachAttended:true},'M004','旧版审批')
  s.run("INSERT INTO coach_proofs VALUES('event',?,'陈老师',?,'2026-12-01','M002')",id,Buffer.from('legacy'))
  for(const role of ['M001','M002','M004',null]){
    const event=snapshot(s,role).events.find(e=>e.id===id)
    assert.ok(event)
    for(const key of fields)assert.ok(!(key in event))
  }
  for(const role of ['M002','M004'])assert.throws(()=>view(role),/仅适用于训练/)
  assert.throws(()=>view('M001'),{status:403})
  act('end')
  act('settle',{actual:1100},'M004')
  assert.equal(s.getOrder(id).actual,1100)
  assert.equal(s.one("SELECT name FROM coach_proofs WHERE kind='event' AND ref=?",id).name,'陈老师')
})

test('旧教练身份无法独立访问',t=>{
  const {s,act}=start(t)
  assert.deepEqual(Object.keys(snapshot(s,'M001').roles).sort(),['M001','M002','M004'])
  assert.throws(()=>snapshot(s,'M003'),{status:403})
  assert.throws(()=>act('local.status',{},'M003'),{status:403})
})
