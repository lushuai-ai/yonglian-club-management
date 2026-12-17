'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const {candidates}=require('../coach-schedule')
const image=require('./fixtures/coach-photo.cjs')

const lead='M002',member='M001',teacher='M003',admin='M004'
const coachProof={name:'陈老师',image}
const plan={clubId:'C21',title:'合唱排练',date:'2026-12-10',venueId:'V01',slot:'18:00–19:30',hours:2}
function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,fields)=>perform(s,{role,action,...fields})
  const state=(role=lead,as)=>snapshot(s,role,as)
  return {s,act,state,cancel:sessionId=>act(lead,'training.cancel',{sessionId})}
}

test('负责人仅能按场次取消本队未结束的训练，已报名和同系列其余日期互不影响',t=>{
  const {act,state,cancel}=fixture(t)
  const {requestId}=act(lead,'training.apply',{...plan,weeks:3})
  const {ids}=act(admin,'training.review',{requestId,approve:true})
  const [first,id,last]=ids
  const candidatesForMember=()=>candidates(state(member),'2026-12-01').filter(e=>e.kind==='training').map(e=>e.id)
  act(member,'roster.signup',{kind:'training',id})
  act(member,'roster.signup',{kind:'training',id:last})
  assert.deepEqual(candidatesForMember(),ids)
  assert.throws(()=>cancel(undefined),{status:400})
  assert.throws(()=>cancel(0),{status:400})
  for(const role of [member,admin])assert.throws(()=>act(role,'training.cancel',{sessionId:id}),{status:403})
  const {ids:[other]}=act(admin,'training.schedule',{...plan,clubId:'C02',venueId:'V02'})
  assert.throws(()=>cancel(other),{status:403})
  const result=cancel(id)
  assert.ok(result.notified&&result.noticeCount>0)
  assert.throws(()=>cancel(id),{status:409})
  assert.deepEqual(candidatesForMember(),[first,last])
  const mine=state(member)
  assert.ok(mine.trainingHub.sessions.find(r=>r.id===last).registered)
  assert.deepEqual(mine.trainingHub.cancelled.map(r=>r.id),[id])
  const current=state()
  assert.deepEqual(current.trainingHub.requests[0].ids,ids)
  assert.equal(current.trainingHub.cancelled[0].requestId,requestId)
  assert.deepEqual(current.trainingHub.sessions.map(r=>r.id),[1,first,last])
  assert.ok(!current.leisure.occupied.some(r=>r.kind==='training'&&r.id===id))
  assert.ok(!current.trainingHub.busy.some(r=>r.date==='2026-12-17'&&r.slot===plan.slot))
  for(const action of ['roster.signup','roster.cancel','roster.view']){
    assert.throws(()=>act(member,action,{id,kind:'training'}),/已取消/)
  }
  for(const action of ['training.notify','training.complete','training.cost','training.attachProof']){
    assert.throws(()=>act(lead,action,{sessionId:id}),/已取消/)
  }
  assert.throws(()=>act(member,'attendance.sign',{kind:'training',id}),/已取消/)
  assert.throws(()=>act(admin,'training.record',{sessionId:id,type:'member',person:member}),/已取消/)
  assert.throws(()=>act(admin,'training.schedule',plan),{status:409})
  const {ids:[next]}=act(admin,'training.schedule',{...plan,date:'2026-12-17',notify:true})
  assert.ok(next>last)
  assert.equal(state(member).trainingHub.sessions.find(r=>r.id===next).signupCount,0)
  assert.deepEqual(state().trainingHub.requests[0].ids,ids)
})

test('仅已通知的本队会员收到取消提醒，每人独立确认，重复确认不产生额外更新',t=>{
  const {act,state,cancel,s}=fixture(t)
  const {ids:[hidden]}=act(admin,'training.schedule',plan)
  assert.equal(cancel(hidden).noticeCount,0)
  assert.deepEqual(state(member).trainingHub.cancelled,[])
  act(lead,'notify')
  const result=cancel(1)
  const notices=person=>state(member,person).trainingHub.cancelled
  const [notice]=notices(member)
  assert.deepEqual(notice,{id:1,clubId:'C21',title:'周四合唱排练',date:'2026-12-17',time:'10:30–12:00',
    slot:'10:30–12:00',location:s.training().location,notified:true,cancelledAt:result.cancelledAt,requestId:null,readAt:null})
  assert.deepEqual(notices('M006'),[])
  assert.equal(state(admin).trainingHub.cancelled.length,2)
  const read=(role,fields)=>act(role,'training.ackCancellation',{sessionId:1,...fields})
  assert.throws(()=>read(lead),{status:403})
  assert.throws(()=>read(member,{demoMember:'M006'}),{status:404})
  assert.throws(()=>read(member,{person:teacher}),{status:403})
  assert.throws(()=>read(member,{sessionId:hidden}),{status:404})
  const {readAt}=read(member)
  assert.ok(readAt)
  assert.equal(notices(member)[0].readAt,readAt)
  assert.equal(notices('M005')[0].readAt,null)
  const after=s.revision()
  assert.equal(read(member).readAt,readAt)
  assert.equal(s.revision(),after)
  read(member,{demoMember:'M005'})
  assert.ok(notices('M005')[0].readAt)
  s.seed.role_assignment.find(r=>r.person_id===lead).club_id='C02'
  assert.deepEqual(state().trainingHub.cancelled,[])
})

test('取消已签到训练时保留原记录，撤回积分与出勤，重排同场地和教练不会串用旧记录',t=>{
  const {s,act,state,cancel}=fixture(t)
  const sessions=act(admin,'training.schedule',{...plan,coachId:teacher,notify:true}).ids
  act(lead,'notify')
  for(const id of [1,...sessions]){
    act(member,'roster.signup',{kind:'training',id})
    act(member,'checkin',{sessionId:id})
    assert.equal(state(member).merit.points,2)
    const lesson=state().trainingHub.sessions.find(r=>r.id===id)
    cancel(id)
    for(const role of [member,lead,admin]){
      const {attendance,trainingHub}=state(role)
      const stamp=attendance.records.find(r=>r.id===id)
      assert.ok(stamp.cancelledAt&&!stamp.valid)
      assert.equal(attendance.counts.training,0)
      assert.ok(!trainingHub.sessions.some(r=>r.id===id))
      assert.deepEqual(trainingHub.statements,[])
    }
    assert.equal(state(member).merit.points,0)
    assert.equal(act(admin,'merit.board').rows.find(r=>r.id===member).points,0)
    assert.throws(()=>act(member,'checkin',{sessionId:id}),/已取消/)
    assert.ok(!state(member,teacher).coachSessions.some(r=>r.kind==='training'&&r.id===id))
    const {ids:[newId]}=act(admin,'training.schedule',{...plan,date:lesson.date,slot:lesson.slot,notify:true,coachId:teacher})
    assert.ok(newId>id)
    const fresh=state(member).trainingHub.sessions.find(t=>t.id===newId)
    assert.equal(fresh.signupCount,0)
    assert.equal(fresh.attendances,0)
  }
  assert.equal(state(member).training,null)
  assert.equal(s.all('SELECT * FROM training_sign').length,2)
})

test('未发通知、零人签到也能提交教练凭证。结课或已有凭证的训练禁止取消',t=>{
  const {s,act,state,cancel}=fixture(t)
  assert.throws(()=>act(lead,'training.complete',{sessionId:1}),/教练姓名/)
  act(lead,'training.complete',{sessionId:1,coachProof})
  const {trainingHub,stats}=state(admin)
  const [session]=trainingHub.sessions
  assert.ok(session.completed&&!session.notified&&session.teacher)
  assert.equal(session.attendances,0)
  assert.equal(trainingHub.statements[0].amount,24000)
  assert.equal(stats.choir.attendances,610)
  assert.throws(()=>cancel(1),{status:409})
  const {ids:[sessionId]}=act(admin,'training.schedule',{...plan,coachId:teacher,notify:true})
  require('../coach-proof').save(s,{kind:'training',id:sessionId,proof:coachProof,expectedName:coachProof.name})
  assert.throws(()=>cancel(sessionId),/凭证/)
  assert.deepEqual(state().trainingHub.cancelled,[])
})

test('取消排期和通知同一事务提交，升级兼容旧库，重开保留取消及已读记录，重置恢复初始场次',t=>{
  const fs=require('node:fs'),path=require('node:path')
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'yl-cancel-'))
  const file=path.join(dir,'demo.sqlite')
  let s=openStore(file)
  t.after(()=>{if(s.db.isOpen)s.db.close();fs.unlinkSync(file);fs.rmdirSync(dir)})
  const act=(role,action,fields)=>perform(s,{role,action,...fields})
  const {ids:[sessionId]}=act(admin,'training.schedule',{...plan,coachId:teacher,notify:true})
  s.db.exec(`ALTER TABLE training DROP COLUMN cancelledAt;
    ALTER TABLE training_sessions RENAME TO orig;
    CREATE TABLE training_sessions(
      id INTEGER PRIMARY KEY CHECK(id>=2), clubId TEXT NOT NULL, title TEXT NOT NULL,
      date TEXT NOT NULL, slot TEXT NOT NULL, venueId TEXT NOT NULL, location TEXT NOT NULL,
      course TEXT NOT NULL, coachId TEXT, hours REAL NOT NULL, notified TEXT, completed TEXT,
      series INTEGER, UNIQUE(date,slot,venueId), UNIQUE(date,slot,coachId), UNIQUE(date,slot,clubId));
    INSERT INTO training_sessions SELECT id,clubId,title,date,slot,venueId,location,course,coachId,hours,notified,completed,series FROM orig;
    DROP TABLE orig;`)
  s.db.close()
  s=openStore(file)
  s.db.exec("CREATE TRIGGER abort_notice BEFORE INSERT ON training_cancellation_notices BEGIN SELECT RAISE(ABORT,'通知失败'); END")
  assert.throws(()=>act(lead,'training.cancel',{sessionId}),/通知失败/)
  assert.equal(snapshot(s,member).trainingHub.sessions[0].id,sessionId)
  s.db.exec('DROP TRIGGER abort_notice')
  act(lead,'training.cancel',{sessionId})
  const {readAt}=act(member,'training.ackCancellation',{sessionId})
  act(lead,'training.cancel',{sessionId:1})
  s.db.close()
  s=openStore(file)
  assert.equal(snapshot(s,member).trainingHub.cancelled[0].readAt,readAt)
  assert.deepEqual(snapshot(s,lead).trainingHub.sessions,[])
  assert.equal(act(admin,'training.schedule',{...plan,coachId:teacher}).ids[0],sessionId+1)
  s.transaction(s.reset)
  assert.deepEqual(snapshot(s,lead).trainingHub.cancelled,[])
  assert.deepEqual(snapshot(s,lead).trainingHub.sessions.map(t=>t.id),[1])
  assert.equal(s.one('SELECT count(*) AS n FROM training_cancellation_notices').n,0)
})
