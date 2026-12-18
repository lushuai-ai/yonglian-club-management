'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {enrollLeader}=require('./fixtures/people-demo.cjs')
const {snapshot}=require('../state')
const {roster}=require('../directory')
const {evidence}=require('../member-evidence')
const image=require('./fixtures/coach-photo.cjs')

const admin='M004',lead='M002',member='M001'
function fixture(t){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T12:00:00+08:00'))
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  enrollLeader(s)
  // 匿名档案来自证书库，授课汇总不得计为本人上课。
  s.seed.certificate.find(c=>c.person_id==='A001').club_ids=['C02']
  const act=(role,action,fields)=>perform(s,{role,action,...fields})
  function read(){
    const {people,memberships}=roster(s)
    const {coaches,sessions}=require('../training').info(s).trainingHub
    const certificates=require('../certificates').list(s,{role:admin,coaches,people})
    return evidence(s,{people,memberships,coaches,sessions,certificates})
  }
  return {s,act,read}
}

test('证书与教练只认明确的人员绑定，匿名档案和对外授课汇总不分摊',t=>{
  const {act,read}=fixture(t)
  const before=read()
  assert.deepEqual(before.get(lead).roleLinks,[{name:'俱乐部负责人',clubIds:['C21']}])
  assert.deepEqual(before.get('M003').roleLinks,[{name:'内部教练',clubIds:['C21']}])
  assert.ok([...before.values()].every(p=>!p.certificates.length))
  act(member,'certificate.save',{clubId:'C21',name:'合唱指挥证',issuer:'文体协会',issued:'2024-05-02',image})
  const person=read().get(member)
  assert.equal(person.roleLinks.length,0)
  assert.deepEqual(person.certificates,[{id:'member-1',name:'合唱指挥证',issuer:'文体协会',issued:'2024-05-02',clubIds:['C21']}])
  const bind=memberId=>act(admin,'training.profile',{id:'A001',kind:'外聘',memberId,rate:10000,courses:['拔河']})
  bind(member)
  const linked=read().get(member)
  assert.deepEqual(linked.roleLinks,[{name:'外聘教练',clubIds:['C02','C21']}])
  assert.ok(linked.certificates.some(c=>c.clubIds.includes('C02')))
  assert.deepEqual(linked.teaching,[])
  bind('')
  assert.deepEqual(read().get(member),person)
})

test('仅实名会员候选标记可用于未任教的候选人，正式教练不重复列候选身份',t=>{
  const {s,read}=fixture(t)
  s.seed.person.find(p=>p.id===member).coach_candidate=true
  const rows=read()
  assert.deepEqual(rows.get(member).roleLinks,[{name:'教练候选',clubIds:[]}])
  assert.deepEqual(rows.get('M003').roleLinks.map(r=>r.name),['内部教练'])
  assert.equal(rows.has('A001'),false)
})

test('本年已结课按教练签到关联授课场次和课时，未结课或仅有会员签到不计',t=>{
  const {act,read}=fixture(t)
  const {id:coachId}=act(admin,'training.profile',{name:'测试教练',kind:'外聘',memberId:'M005',courses:['合唱'],rate:12000})
  const {requestId}=act(lead,'training.apply',{title:'周二训练',course:'合唱',clubId:'C21',coachId,date:'2026-11-03',
    slot:'18:00–19:30',weeks:2,hours:2,venueId:'V01',notify:true})
  const {ids:[sessionId]}=act(admin,'training.review',{requestId,approve:true})
  act(member,'roster.signup',{kind:'training',id:sessionId})
  act(member,'attendance.sign',{kind:'training',id:sessionId})
  assert.deepEqual(read().get('M005').teaching,[])
  act(lead,'training.complete',{sessionId,coachProof:{name:'测试教练',image}})
  const after=read()
  assert.deepEqual(after.get(member).teaching,[])
  assert.deepEqual(after.get('M005').roleLinks,[{name:'外聘教练',clubIds:['C21']}])
  assert.deepEqual(after.get('M005').teaching,[{id:sessionId,title:'周二训练',date:'2026-11-03',hours:2,clubIds:['C21']}])
})

test('社区活跃归本人和原帖标签，点赞不借用发帖日期，往年或已删除动态不计',t=>{
  const {s,act,read}=fixture(t)
  const {id}=act(lead,'leisure.post',{clubId:'C06',text:'一起练球'})
  act(member,'leisure.comment',{id,text:'收到'})
  act(member,'leisure.like',{id,liked:true})
  act(member,'leisure.view',{ids:[id]})
  const actions=()=>read().get(member).community.filter(c=>c.clubIds.includes('C06'))
  assert.deepEqual(actions().sort((a,b)=>a.kind.localeCompare(b.kind)),[
    {kind:'comment',date:'2026-12-17',clubIds:['C06']},
    {kind:'like',date:null,clubIds:['C06']}
  ])
  assert.deepEqual(read().get(lead).community.filter(c=>c.clubIds.includes('C06')),
    [{kind:'post',date:'2026-12-17',clubIds:['C06']}])
  s.run("UPDATE leisure_posts SET at='2025-12-30 10:00:00' WHERE id=?",id)
  assert.deepEqual(actions().map(c=>c.kind),['comment'])
  act(admin,'leisure.deletePost',{id,confirm:true})
  assert.deepEqual(actions(),[])
})

test('管理员画像与年度评优共享实名资质、社区、积分和提名结果',t=>{
  const {s,act}=fixture(t)
  const profile=()=>snapshot(s,admin).memberProfiles[member]
  const candidate=board=>board.rows.find(row=>row.id===member)
  act(admin,'training.profile',{id:'A001',memberId:member,kind:'外聘',rate:10000,courses:['拔河']})
  const {id}=act(lead,'leisure.post',{clubId:'C21',text:'欢迎参与'})
  act(member,'leisure.like',{id,liked:true})
  act(member,'leisure.comment',{id,text:'已收到'})
  s.run("INSERT INTO daily VALUES('M001','2026-12-10')")
  act(lead,'notify')
  act(member,'roster.signup',{kind:'training',id:1})
  act(member,'attendance.sign',{kind:'training',id:1})
  act(lead,'merit.nominate',{clubId:'C21',people:[member]})
  const row=candidate(act(admin,'merit.board'))
  const p=profile()
  assert.deepEqual(p,row.profile)
  assert.deepEqual(p.roles,['外聘教练'])
  assert.equal(p.certificateCount,s.seed.certificate.filter(c=>c.person_id==='A001').length)
  assert.ok(p.tags.includes('持证教练'))
  assert.deepEqual([p.postCount,p.interactionCount,p.lastActiveAt],[1,2,'2026-12-17'])
  assert.deepEqual([p.dailyCount,p.trainingVisits,p.points,p.meritStatus],[1,1,3,'已提名'])
  assert.equal(p.points,row.points)
  const accepted=candidate(act(admin,'merit.review',{id:row.nomination.id,approve:true}))
  assert.deepEqual(accepted.profile,profile())
  assert.equal(accepted.profile.meritStatus,'年度优秀会员')
  assert.ok(accepted.profile.tags.includes('年度优秀会员'))
  assert.equal(accepted.profile.points,p.points)
})

test('提前结束的体验活动同步更新履约状态，单队画像保留跨会关系并排除其他俱乐部的动态和每日签到',t=>{
  const {s,act}=fixture(t)
  const {profiles}=require('../member-profiles')
  const id='TRY-12'
  act(member,'signup',{id})
  s.run("INSERT INTO daily VALUES('M001','2026-12-10')")
  const latest=()=>snapshot(s,admin).memberProfiles[member]
  const before=latest()
  assert.equal(before.activities.find(r=>r.id===id).ended,false)
  assert.equal(before.risk,false)
  assert.equal(before.dailyCount,1)
  assert.equal(before.postCount,1)
  act(lead,'end',{id})
  const after=latest()
  assert.equal(after.activities.find(r=>r.id===id).ended,true)
  assert.equal(after.risk,true)
  const club=profiles(s,{memberships:s.memberships,clubId:'C21'})[member]
  assert.equal(club.risk,true)
  assert.equal(club.clubCount,5)
  assert.deepEqual([club.dailyCount,club.postCount,club.points,club.merit.points],[null,0,0,0])
  assert.deepEqual(club.community,[])
})

test('跨队体验仅计实际到场，取消报名、取消训练或撤销到场后同步收回',t=>{
  const {s,act}=fixture(t)
  const guest=(action,fields)=>act(member,action,{demoMember:'M026',...fields})
  const profile=()=>snapshot(s,admin).memberProfiles.M026
  const {id}=act(lead,'submit',{name:'合唱交流会',date:'2026-12-20',allowTrial:true,lines:[{category:'保险费',amount:500}]})
  act(admin,'review',{id,approve:true})
  act(lead,'notify')
  const training={kind:'training',id:1}
  const join=()=>{
    guest('signup',{id,trial:true})
    guest('roster.signup',{...training,trial:true})
  }
  join()
  const registered=profile()
  assert.equal(registered.trialCount,0)
  assert.ok(registered.activities.some(a=>a.id===id&&a.trial&&a.registered))
  assert.ok(registered.trainings.some(t=>t.id===1&&t.trial&&t.registered))
  guest('cancel',{id})
  guest('roster.cancel',training)
  assert.equal(profile().trialCount,0)
  assert.ok(!profile().activities.some(a=>a.id===id)&&!profile().trainings.length)
  join()
  guest('attendance.sign',{kind:'activity',id})
  guest('attendance.sign',training)
  act(lead,'end',{id})
  assert.equal(profile().trialCount,2)
  assert.ok(profile().tags.includes('跨队体验'))
  act(lead,'training.cancel',{sessionId:1})
  assert.equal(profile().trialCount,1)
  act(lead,'merit.attendance',{id,person:'M026',selected:false})
  assert.equal(profile().trialCount,0)
  assert.ok(!profile().tags.includes('跨队体验'))
})
