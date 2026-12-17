'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const attendance=require('../attendance')
const training=require('../training')
const {perform}=require('../actions')
const image=require('./fixtures/coach-photo.cjs')

const role='M001',other='M005',outside='M006'
const location={latitude:31.2,longitude:120.123,accuracy:7}

function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const sign=(person,kind,id,extra={})=>attendance.act(s,{role,action:'attendance.sign',kind,id,...extra},person)
  const info=person=>attendance.info(s,role,person)
  return {s,sign,info}
}

test('切换会员后，历史签到、活动会籍与定位按本人隔离，拒绝替人签到',t=>{
  const {s,sign,info}=fixture(t)
  assert.throws(()=>sign(role,'activity','TRY-12',{personId:other}),{status:403})
  assert.throws(()=>sign(other,'activity','TRY-12',{person:role}),{status:403})
  assert.throws(()=>sign(outside,'activity','TRY-12'),{status:403})
  assert.throws(()=>sign(role,'activity','TRY-12'),/报名/)
  const {record}=sign(other,'activity','TRY-12',{location})
  assert.equal(record.person,other)
  assert.equal(record.name,s.names[other])
  assert.deepEqual(record.location,location)
  s.run("INSERT INTO daily(person,date) VALUES(?,'2026-12-01'),(?,'2026-12-02')",role,other)
  assert.throws(()=>sign(other,'daily','2026-12-02'),/活动或训练/)
  assert.equal(info(other).records.find(r=>r.kind==='daily').date,'2026-12-02')
  assert.equal(info(role).records.find(r=>r.kind==='daily').date,'2026-12-01')
  assert.deepEqual(info(other).counts,{activity:1,training:0,daily:1})
  assert.deepEqual(info(role).counts,{activity:0,training:0,daily:1})
  assert.deepEqual(info(null).records,[])
  assert.equal(attendance.signed(s,other,'TRY-12'),true)
  assert.equal(attendance.signed(s,role,'TRY-12'),false)
  for(const viewer of ['M002','M004']){
    const {records}=attendance.info(s,viewer,other)
    assert.equal(records.length,3)
    assert.ok(records.every(r=>r.location===null))
  }
  assert.deepEqual(attendance.info(s,'M003',other).records,[])
})

test('首场和新排课按各会员出勤，重建旧库索引不重复也不误计张三',t=>{
  const {s,sign,info}=fixture(t)
  training.act(s,{role:'M002',action:'notify'})
  const checkin={role,action:'checkin',sessionId:1}
  assert.throws(()=>training.act(s,{...checkin,personId:role},other),{status:403})
  assert.throws(()=>sign(outside,'training',1),{status:403})
  const signup=(id,demoMember)=>perform(s,{role,action:'roster.signup',kind:'training',id,demoMember})
  signup(1,other)
  assert.throws(()=>training.act(s,checkin),/报名/)
  assert.throws(()=>sign(role,'training',1),/报名/)
  assert.equal(sign(other,'training',1,{location}).record.person,other)
  assert.equal(sign(other,'training',1).duplicate,true)
  assert.equal(s.training().member,false)
  training.init(s)
  assert.equal(info(role).counts.training,0)
  assert.equal(info(other).counts.training,1)
  assert.equal(training.info(s).trainingHub.sessions[0].attendances,1)
  signup(1,role)
  assert.equal(sign(role,'training',1).duplicate,false)
  assert.equal(s.training().member,true)
  training.init(s)
  assert.throws(()=>training.act(s,{role:'M003',action:'checkin'},other),{status:403})
  training.act(s,{role:'M002',action:'complete',coachProof:{name:'陈老师',image}})
  const [row]=training.info(s).rows
  assert.equal(row.attendances,2)
  assert.deepEqual(row.memberIds,[role,other])
  const {ids:[id]}=training.act(s,{role:'M004',action:'training.schedule',title:'基础训练',
    course:'合唱排练',coachId:'M003',hours:2,venueId:'V01',slot:'18:00–19:30',
    date:'2026-12-20',clubId:'C21',notify:true})
  assert.throws(()=>sign(other,'training',id),/报名/)
  signup(id,other)
  assert.equal(sign(other,'training',id).record.person,other)
  assert.equal(info(other).counts.training,2)
  assert.equal(info(role).counts.training,1)
})

test('正式活动签到写入所选会员的出勤记录',t=>{
  const {s,sign,info}=fixture(t)
  const {id}=perform(s,{role:'M002',action:'submit',clubId:'C21',name:'合唱联谊',date:'2026-12-24',
    location:'音乐排练厅',startTime:'14:00',endTime:'15:00',lines:[{category:'保险',amount:1000}]})
  perform(s,{role:'M004',action:'review',id,approve:true})
  s.run("INSERT INTO registrations(oid,person,status) VALUES(?,?,'已报名')",id,other)
  const {record}=sign(other,'activity',id)
  assert.equal(record.person,other)
  assert.equal(s.one('SELECT person FROM member_attendance WHERE oid=?',id).person,other)
  assert.equal(info(other).counts.activity,1)
  assert.equal(info(role).counts.activity,0)
})
