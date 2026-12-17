'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const training=require('../training')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const image=require('./fixtures/coach-photo.cjs')

const lead='M002',member='M001',teacher='M003',admin='M004'
const coachProof={name:'陈老师',image}
function fixture(t) {
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,fields={})=>perform(s,{role,action,...fields})
  return {s,act,hub:()=>training.info(s).trainingHub}
}

test('仅负责人可凭排课教练姓名及打卡照片结课，缺失或错配不计入签到和月结',t=>{
  const {s,act,hub}=fixture(t)
  const finish=proof=>act(lead,'complete',{coachProof:proof})
  assert.throws(()=>finish(),/教练姓名和打卡照片/)
  act(lead,'notify')
  assert.throws(()=>finish({name:'陈老师'}),/打卡照片/)
  act(member,'roster.signup',{kind:'training',id:1})
  act(member,'checkin')
  assert.throws(()=>training.act(s,{role:teacher,action:'checkin'}),{status:403})
  assert.throws(()=>act(admin,'training.record',{type:'teacher',person:teacher}),{status:403})
  for(const role of [admin,member])assert.throws(()=>act(role,'training.complete',{coachProof}),{status:403})
  assert.throws(()=>act(lead,'training.attachProof',{sessionId:1,coachProof}),{status:409})
  for(const invalid of [null,{name:'陈老师'},{image},{name:'其他教练',image},{name:'陈老师',image:'伪造照片'}]){
    assert.throws(()=>finish(invalid),{status:400})
  }
  assert.equal(hub().statements.length,0)
  assert.equal(s.training().teacher,false)
  assert.equal(s.training().completed,false)
  finish(coachProof)
  assert.throws(()=>finish(coachProof),{status:409})
  const {sessions:[first],statements:[bill]}=hub()
  assert.equal(first.attendances,1)
  assert.equal(first.teacher,true)
  assert.equal(first.completed,true)
  assert.equal(bill.person,teacher)
  assert.equal(bill.lines[0].byRole,lead)
  assert.equal(bill.hours,2)
  assert.equal(bill.amount,24000)
  const view=(role,id=1)=>act(role,'coachProof.view',{kind:'training',id})
  for(const role of [lead,admin]){
    const data=snapshot(s,role)
    assert.equal(data.training.coachProof.name,coachProof.name)
    assert.equal(data.training.coachProof.by,lead)
    assert.deepEqual(data.training.coachProof,data.trainingHub.sessions[0].coachProof)
    assert.equal(JSON.stringify(data).includes(image),false)
    assert.deepEqual(view(role),{...data.training.coachProof,image})
  }
  assert.throws(()=>view(member),{status:403})
  assert.throws(()=>view(teacher),{status:403})
  assert.throws(()=>view(admin,2),{status:404})
  const own=snapshot(s,member)
  assert.equal(own.training.coachProof,undefined)
  assert.equal(own.trainingHub.sessions[0].coachProof,undefined)
})

test('凭证、教练签到和结课在同一事务中，失败后可重新提交',t=>{
  const {s,act,hub}=fixture(t)
  act(lead,'notify')
  act(member,'roster.signup',{kind:'training',id:1})
  act(member,'checkin')
  s.db.exec("CREATE TRIGGER abort_finish BEFORE UPDATE OF completed ON training BEGIN SELECT RAISE(ABORT,'测试结课失败'); END")
  const finish=()=>act(lead,'training.complete',{sessionId:1,coachProof})
  assert.throws(finish,/测试结课失败/)
  assert.equal(hub().sessions[0].teacher,false)
  s.db.exec('DROP TRIGGER abort_finish')
  finish()
  assert.equal(hub().statements[0].lines.length,1)
})

test('历史教练签到结课及已月结场次补凭证不重复登记，不按现价重算，不允许覆盖',t=>{
  const {s,act,hub}=fixture(t)
  s.run('UPDATE training SET notified=1,member=1,teacher=1 WHERE id=1')
  training.init(s)
  act(admin,'training.profile',{id:teacher,kind:'内部培养',courses:['合唱排练'],rate:30000})
  const old=hub().sessions[0].signs
  act(lead,'complete',{coachProof})
  assert.deepEqual(hub().sessions[0].signs,old)
  assert.equal(hub().statements[0].amount,24000)

  s.transaction(s.reset)
  s.run('UPDATE training SET notified=1,member=1,teacher=1,completed=1 WHERE id=1')
  training.init(s)
  const {period,person,lineIds}=hub().statements[0]
  act(admin,'training.confirm',{period,person,lineIds})
  const before=hub().statements
  const attach=role=>act(role,'training.attachProof',{sessionId:1,coachProof})
  assert.throws(()=>attach(admin),{status:403})
  attach(lead)
  assert.throws(()=>attach(lead),{status:409})
  assert.deepEqual(hub().statements,before)
})

test('管理员直排仅允许对应俱乐部负责人通知、修改费用和结课',t=>{
  const {s,act,hub}=fixture(t)
  const {ids:[sessionId]}=act(admin,'training.schedule',{title:'水上合唱',coachId:teacher,clubId:'C01',course:'合唱排练',
    date:'2026-11-10',hours:1,venueId:'V02',slot:'18:00–19:30'})
  const finish=()=>act(lead,'training.complete',{sessionId,coachProof})
  assert.throws(finish,{status:403})
  assert.throws(()=>act(lead,'training.notify',{sessionId}),{status:403})
  assert.throws(()=>act(lead,'training.cost',{sessionId,venueFee:100}),{status:403})
  s.seed.role_assignment.find(r=>r.person_id===lead).club_id='C01'
  assert.throws(()=>act(member,'checkin',{sessionId}),/通知/)
  act(lead,'training.notify',{sessionId})
  act(lead,'training.cost',{sessionId,venueFee:100})
  act(member,'roster.signup',{kind:'training',id:sessionId})
  act(member,'checkin',{sessionId})
  finish()
  assert.equal(hub().statements[0].amount,12000)
  assert.equal(hub().statements[0].lines[0].clubId,'C01')
})
