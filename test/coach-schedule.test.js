'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const {candidates,localPlan,participation}=require('../coach-schedule')

function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,args={})=>perform(s,{role,action,...args})
  const member=()=>snapshot(s,'M001')
  const list=(now='2026-12-17 08:00')=>candidates(member(),now)
  return {s,act,list,member}
}
test('教练候选仅含已发布的本队和开放体验场次，不含人员、照片、经费或内部方案',t=>{
  const {s,act,list,member}=fixture(t)
  s.seed.role_assignment.find(r=>r.person_id==='M002').club_id='C06'
  const submit=allowTrial=>act('M002','submit',{name:'羽球分享',clubId:'C06',date:'2026-12-21',
    startTime:'10:00',lines:[{category:'保险费',amount:1000}],allowTrial,
    purpose:'学习发球',attendees:'人员名单',plan:'内部方案',handler:'负责人'}).id
  const id=submit(true),privateId=submit(false)
  assert(!list().some(x=>x.id===id))
  for(const oid of [id,privateId])act('M004','review',{id:oid,approve:true})
  act('M001','signup',{id,trial:true})
  const data=member()
  data.otherActivities.push(...data.otherActivities)
  const rows=candidates(data,'2026-12-17 08:00')
  assert.equal(rows.length,new Set(rows.map(x=>x.key)).size)
  assert(!rows.some(x=>x.id===privateId))
  assert.deepEqual(rows.find(x=>x.id===id),{
    key:'event:'+id,kind:'event',id,clubId:'C06',clubName:'羽毛球俱乐部',
    title:'羽球分享',description:'学习发球',location:'',scope:'trial',date:'2026-12-21',time:'10:00',status:'已报名'
  })
  assert.equal(rows.find(x=>x.id==='TRY-TENNIS').scope,'joined')
  assert.equal(rows.find(x=>x.id==='TRY-DANCE').status,'可候补')
  act('M001','attendance.sign',{kind:'activity',id})
  assert(!list().some(x=>x.id===id))
})
test('报名截止按北京时间判断，保留已报名安排至开场，不推荐已开始或已结束的场次',t=>{
  const {member}=fixture(t)
  const data=member()
  const e=data.showcase.find(x=>x.id==='TRY-TENNIS')
  e.deadline='2026-12-17T10:00'
  const has=time=>candidates(data,time).some(x=>x.id===e.id)
  assert(has('2026-12-17 10:00:11'))
  assert(!has('2026-12-17 10:01'))
  e.signups.push({id:data.personId,status:'已报名'})
  assert(has('2026-12-18 18:29'))
  assert(!has('2026-12-18 18:30'))
  e.status='待结算'
  assert(!has('2026-12-17 10:00'))
  assert.equal(candidates(data,'2027-01-01 00:00').length,0)
})
test('训练仅推荐有资格、已通知且本人尚未签到的场次',t=>{
  const {act,list}=fixture(t)
  const first=()=>list().find(x=>x.kind==='training')
  assert(!first())
  act('M002','notify')
  assert.equal(first().key,'training:1')
  assert.equal(first().time,'10:30–12:00')
  assert.equal(first().status,'已排课')
  act('M001','roster.signup',{kind:'training',id:1})
  assert.equal(first().status,'已报名')
  assert.equal(localPlan(list(),'训练').picks.length,0)
  assert(!list('2026-12-17 12:30').some(x=>x.kind==='training'))
  act('M001','checkin',{sessionId:1})
  assert(!first())
})
test('本地排期按个人偏好筛选，同一天只推荐一场，候补不表述为已报名',t=>{
  const {list,act}=fixture(t)
  const plan=q=>localPlan(list(),q,'2026-12-17 08:00').picks
  assert.deepEqual(plan('下周末上午体验').map(x=>x.key),['event:TRY-GATEBALL'])
  assert.deepEqual(plan('明晚本队活动').map(x=>x.key),['event:TRY-TENNIS'])
  assert.deepEqual(plan('周末上午，想体验其他俱乐部的入门活动').map(x=>x.key),['event:TRY-GATEBALL'])
  assert.deepEqual(plan('下班后打羽毛球').map(x=>x.key),['event:TRY-BADMINTON'])
  assert.match(plan('参加篮球活动')[0].reason,/候补/)
  assert.equal(plan('本队的训练').length,0)
  act('M001','signup',{id:'TRY-BADMINTON',trial:true})
  const picks=plan('帮我安排活动')
  assert(!picks.some(x=>x.key==='event:TRY-BADMINTON'))
  assert.match(localPlan(list(),'帮我安排活动').reply,/已报名.*羽毛球双打交流夜/)
  assert.equal(new Set(picks.map(x=>x.scope)).size,2)
  assert(!picks.some(x=>x.key==='event:TRY-TENNIS'))
  assert.deepEqual(plan('本队周五晚上的网球'),[])
  assert.deepEqual(plan('本队周五晚上').map(x=>x.key),['event:TRY-12'])
  assert.deepEqual(localPlan([],'推荐活动').picks,[])
})

test('参加依据剔除已撤销、他人、普通和提前签到，不返回个人定位',()=>{
  const valid={person:'M001',kind:'activity',clubId:'C07',date:'2026-12-15',title:'网球周练',valid:true,location:{latitude:1}}
  const data={personId:'M001',attendance:{records:[valid,{...valid,person:'M002'},{...valid,valid:false},
    {...valid,kind:'daily'},{...valid,date:'2026-12-19'}]}}
  assert.deepEqual(participation(data,'2026-12-17 09:00'),[{title:valid.title,clubId:valid.clubId,date:valid.date}])
})

test('仅有两个同时间选择时明确提示二选一，已候补的场次不再推荐',t=>{
  const {list,act}=fixture(t)
  const now='2026-12-17 08:00'
  const result=localPlan(list(),'明晚推荐活动',now)
  assert.match(result.reply,/二选一/)
  assert.equal(new Set(result.picks.map(x=>x.scope)).size,2)
  act('M001','signup',{id:'TRY-BASKETBALL',trial:true})
  assert.equal(localPlan(list(),'参加篮球活动',now).picks.length,0)
})
