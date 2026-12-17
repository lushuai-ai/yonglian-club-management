'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {mkdtempSync,unlinkSync,rmdirSync}=require('node:fs')
const {createApp}=require('../server')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const member='M001',leader='M002',coach='M003',admin='M004'

test('负责人申请经审批才对会员可见，结算复核后公开回顾，变更令牌随成功提交更新',async t=>{
  const server=createApp({dbPath:':memory:'})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const base='http://127.0.0.1:'+server.address().port
  async function request(route,body,status=200){
    const response=await fetch(base+route,body?{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    }:{})
    const data=await response.json()
    assert.equal(response.status,status,data.error)
    return data
  }
  const state=role=>request('/api/state?role='+role)
  const revision=async()=>(await request('/api/revision')).revision
  let previous=await revision()
  assert.ok(previous)
  assert.equal((await state(member)).revision,previous)
  await request('/api/state?role=guest',null,403)
  async function act(role,action,args,status=200,changed=status===200){
    const result=await request('/api/act',{role,action,...args},status)
    const next=await revision()
    assert.equal(previous!==next,changed,action)
    previous=next
    return result
  }

  const slot={venueId:'V01',date:'2026-12-23',slot:'10:30–12:00'}
  const form={...slot,name:'社团期末排练',location:'文体馆',purpose:'排练新歌',startTime:'10:30',
    plan:'内部方案',handler:'内部经办',attendees:'内部名单',lines:[{category:'保险费',amount:50000}]}
  const {id}=await act(leader,'submit',form)
  for(const role of [member,coach]){
    const data=await state(role)
    assert.equal(data.events.length,0)
    assert.equal(JSON.stringify(data).includes(form.name),false)
    const busy=data.leisure.occupied.find(r=>r.kind==='event'&&r.date===slot.date)
    assert.ok(busy&&!busy.id)
  }
  assert.equal((await request('/api/state')).events[0].status,'待审批')
  assert.equal((await state(admin)).events[0].handler,form.handler)
  const conflict=await act(member,'leisure.book',slot,403)
  assert.ok(!conflict.error.includes(form.name))
  await act(member,'signup',{id},409)
  await act(member,'poster',{id},404)
  await act(admin,'review',{id,approve:false,note:'内部退回'})
  assert.equal((await state(member)).events.length,0)
  assert.equal((await state(leader)).events[0].status,'已驳回')
  await act(leader,'submit',{id,...form})
  await act(admin,'review',{id,approve:true})
  const published=await state(member)
  assert.equal(published.revision,previous)
  const event=published.events[0]
  assert.equal(event.publisher,published.roles[leader].name)
  assert.ok(event.publishedAt)
  for(const key of ['name','purpose','location','startTime','slot'])assert.equal(event[key],form[key])
  await act(member,'signup',{id})
  await act(member,'signup',{id},200,false)
  assert.equal((await state(leader)).events[0].signups[0].id,member)
  assert.deepEqual((await state(coach)).events[0].signups,[{status:'已报名'}])
  await act(leader,'end',{id})
  const bill={id,actual:30000,participants:21,performers:9,award:'最佳合唱',recap:'合唱九首',note:'内部报销',attachments:[]}
  await act(leader,'settle',bill)
  assert.equal((await state(member)).events[0].recap,undefined)
  await act(admin,'audit',{id,approve:false,note:'补充说明'})
  assert.equal((await state(member)).events[0].participants,undefined)
  await act(leader,'settle',bill)
  await act(admin,'audit',{id,approve:true})
  await act(leader,'achievement',{id,kind:'publicity',date:form.date,title:'社团风采',media:'社刊'})
  for(const role of [member,coach]){
    const data=await state(role)
    const recap=data.events[0]
    for(const key of ['participants','performers','award','recap'])assert.equal(recap[key],bill[key])
    for(const key of ['budget','lines','actual','handler','plan','attendees','note','logs','attachments'])assert.ok(!(key in recap),key)
    assert.equal(JSON.stringify(data).includes('内部报销'),false)
    assert.ok(data.publicity.some(r=>r.activity_id===id&&r.title==='社团风采'))
    await act(role,'eventFile',{id,fileId:1},403)
  }
  await act(admin,'reset',{confirm:'RESET'})
  assert.equal((await state(member)).events.length,0)
})

test('体验场按会员所属俱乐部展示，报名和候补持久化，不占预算或年度场次',t=>{
  const dir=mkdtempSync(join(tmpdir(),'yl-showcase-'))
  const dbPath=join(dir,'test.sqlite')
  let s=openStore(dbPath)
  t.after(()=>{s.db.close();unlinkSync(dbPath);rmdirSync(dir)})
  const data=snapshot(s,member)
  const act=(role,action,id)=>perform(s,{role,action,id})
  const clubs=new Set(s.memberships.filter(m=>m.person_id===member).map(m=>m.club_id))
  assert.deepEqual(new Set(data.showcase.map(e=>e.clubId)),clubs)
  assert.equal(data.showcase.length,5)
  assert.throws(()=>act(member,'signup','TRY-BASKETBALL'),{status:403})
  assert.ok(data.showcase.every(e=>e.isSample&&e.clubName&&e.plan&&e.location&&e.signups.length>0))
  assert.equal(data.sample.id,'TRY-12')
  assert.equal(data.sample.signups.length,11)
  const full=data.showcase.find(e=>e.signups.length===e.capacity)
  assert.equal(act(member,'signup',full.id).status,'候补')
  act(member,'cancel',full.id)
  assert.equal(act(member,'signup',data.sample.id).status,'已报名')
  assert.equal(act(coach,'signup',data.sample.id).status,'候补')
  act(member,'cancel',data.sample.id)
  const extra=data.showcase.find(e=>e.id!==data.sample.id&&e.signups.length<e.capacity)
  assert.equal(act(member,'signup',extra.id).status,'已报名')
  assert.throws(()=>act(leader,'end',extra.id),{status:404})
  assert.throws(()=>act(admin,'review',extra.id),{status:404})
  const revision=s.revision()
  s.db.close()
  s=openStore(dbPath)
  assert.notEqual(s.revision(),revision)
  const reloaded=snapshot(s,leader)
  assert.equal(reloaded.sample.signups.length,12)
  assert.equal(reloaded.sample.signups.find(r=>r.id===coach).status,'已报名')
  assert.equal(reloaded.showcase.find(e=>e.id===extra.id).signups.length,extra.signups.length+1)
  assert.equal(reloaded.events.length,0)
  assert.equal(reloaded.stats.events,reloaded.archives.length)
  assert.equal(reloaded.stats.reserved,0)
  s.transaction(s.reset)
  assert.deepEqual(snapshot(s,member).showcase,data.showcase)
})

test('四份台账回顾保留原始日期精度、主办方和人数，会员不返回经办人、金额',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const rows=snapshot(s,member).archives
  assert.deepEqual(rows.map(r=>r.id),['ACT001','ACT003'])
  assert.deepEqual(snapshot(s,coach).archives.map(r=>r.id),['ACT003'])
  const full=snapshot(s,admin).archives
  assert.equal(full.length,4)
  for(const row of full){
    const original=s.seed.activity.find(r=>r.id===row.id)
    for(const key of ['organizer','participant_count','performer_count','start_date','end_date','status','review_note'])assert.equal(row[key],original[key])
    for(const key of ['handler','applicant_ids','awardee_ids'])assert.ok(!(key in row),key)
  }
  assert.ok(rows.every(row=>!('budget' in row)))
  assert.equal(rows.find(r=>r.id==='ACT001').date_raw,'2026年1月-2月')
  assert.equal(full.find(r=>r.id==='ACT005').end_date,'2026-04-05')
})

test('同一会员模式按选定会员报名、签到并计分，保留试导入姓名且不切换权限角色',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const demoMember='TEMP_31',name='李同学',clubId='C03'
  const as=(role,action,fields)=>perform(s,{role,action,...fields})
  const act=(action,fields)=>as(member,action,{demoMember,...fields})
  assert.throws(()=>snapshot(s,member,demoMember),{status:403})
  as(admin,'importMembers',{commit:true,rows:[{values:[demoMember,name,clubId,'2026-01-01']}]})
  const self=()=>snapshot(s,member,demoMember)
  assert.equal(self().personId,demoMember)
  for(const role of [admin,leader,coach]){
    assert.throws(()=>snapshot(s,member,role),{status:403})
    assert.throws(()=>as(role,'daily',{demoMember}),{status:403})
  }
  assert.throws(()=>act('training.apply',{}),{status:403})
  const {id}=as(leader,'submit',{clubId,name:'三人篮球挑战赛',date:'2026-12-19',startTime:'10:30',
    location:'篮球馆',lines:[{category:'保险',amount:30000}]})
  const {requestId}=as(leader,'training.apply',{clubId,title:'团队训练',course:'合唱排练',coachId:coach,
    date:'2026-12-20',slot:'18:00–19:30',hours:2,weeks:1,venueId:'V01'})
  assert.deepEqual(self().events,[])
  assert.deepEqual(self().trainingHub.sessions,[])
  as(admin,'review',{id,approve:true})
  const {ids:[session]}=as(admin,'training.review',{requestId,approve:true})
  assert.deepEqual(self().trainingHub.sessions.map(t=>t.id),[session])
  assert.deepEqual(self().events.map(e=>e.id),[id])
  assert.deepEqual(snapshot(s,member).events,[])
  assert.deepEqual(snapshot(s,member).trainingHub.sessions,[])
  assert.equal(act('signup',{id}).status,'已报名')
  act('attendance.sign',{kind:'activity',id})
  act('attendance.sign',{kind:'training',id:session})
  assert.throws(()=>act('attendance.sign',{kind:'daily'}),/活动或训练/)
  assert.equal(self().events[0].checkedIn,true)
  assert.equal(self().trainingHub.sessions[0].member,true)
  assert.equal(self().daily,false)
  assert.equal(snapshot(s,member).daily,false)
  assert.deepEqual(snapshot(s,member).attendance.records,[])
  as(leader,'end',{id})
  const staff=snapshot(s,admin)
  assert.equal(staff.events[0].signups[0].name,name)
  assert.equal(staff.events[0].signups[0].attended,true)
  assert.equal(staff.attendance.records.length,2)
  assert.ok(staff.attendance.records.every(r=>r.name===name&&r.person===demoMember))
  assert.equal(self().merit.points,12)
  assert.equal(snapshot(s,member).merit.points,0)
})

test('切换会员取消体验活动后，重启不补回已取消的名额',t=>{
  const dir=mkdtempSync(join(tmpdir(),'yl-member-'))
  const dbPath=join(dir,'demo.sqlite')
  let s=openStore(dbPath)
  t.after(()=>{s.db.close();unlinkSync(dbPath);rmdirSync(dir)})
  const demoMember='M005',id='TRY-12'
  const mine=()=>s.signups(id).some(p=>p.id===demoMember)
  assert.equal(mine(),true)
  perform(s,{role:member,demoMember,action:'cancel',id})
  assert.equal(mine(),false)
  s.db.close()
  s=openStore(dbPath)
  assert.equal(mine(),false)
  s.transaction(s.reset)
  assert.equal(mine(),true)
})
