'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {openLedgerStore}=require('./fixtures/ledger-demo.cjs')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const screen=import('../public/leader-review.js')
const leader='M002'
const ctx=s=>({role:leader,roles:{M002:{label:'俱乐部负责人'}},data:snapshot(s,leader),esc:v=>String(v??'').replaceAll('<','&lt;'),money:v=>v/100})
const beijing=time=>Date.parse('2026-12-'+time+':00+08:00')

test('负责人首页四个入口按顺序排列，签到和凭证只在场次出现，签到统计直达回顾',async t=>{
  let now=beijing('17T09:00')
  t.mock.method(Date,'now',()=>now)
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  perform(s,{action:'notify',role:leader})
  const {renderMobile}=await import('../public/mobile.js')
  globalThis.window={scrollTo(){}}
  globalThis.location={search:''}
  t.after(()=>{delete globalThis.window;delete globalThis.location})
  function render(panel){
    location.search='?panel='+panel
    const content=new EventTarget()
    const root={querySelector:q=>q==='.yl'&&root.innerHTML?content:null}
    renderMobile(root,{...ctx(s),roleButton:()=>''})
    return root.innerHTML
  }
  const home=render('')
  const shortcuts=home.match(/<div class="yl-staff-actions">([\s\S]*?)<\/div>/)[1]
  assert.deepEqual([...shortcuts.matchAll(/<\/svg>([^<]+)<\/button>/g)].map(m=>m[1]),
    ['活动申请','训练申请','训练排期','场地情况'])
  assert.doesNotMatch(home,/data-do="daily"|data-go="proofs"|data-module="attendanceLog"|全部训练/)
  for(const entry of ['data-module="sessions"','data-do="checkin"','data-do="signActivity"','结束训练并提交凭证']){
    assert.equal(home.split(entry).length-1,1,entry)
  }
  assert.match(render('proofs'),/data-page="home"/)
  const log=render('attendanceLog')
  assert.match(log,/data-page="year"/)
  assert.match(log,/data-module="attendanceLog"/)
  const profile=render('me')
  assert.match(profile,/俱乐部资料/)
  assert.match(profile,/2026 年预算/)
  assert.doesNotMatch(profile,/我的活动|暂时还没有活动申请|yl-orders/)
  assert.match(home,/周四合唱排练/)
  assert.match(home,/合唱体验公开课/)
  assert.doesNotMatch(log,/周四合唱排练|合唱体验公开课/)
  assert.ok(home.includes('data-schedule-change="'+beijing('17T10:30')+'"'))
  now=beijing('17T10:30')
  assert.doesNotMatch(render(''),/周四合唱排练/)
  assert.match(render(''),/进行中 · 1 场/)
  assert.doesNotMatch(render('year'),/周四合唱排练/)
  now=beijing('17T12:00')
  assert.doesNotMatch(render(''),/周四合唱排练|进行中 · 1 场/)
  assert.match(render('year'),/data-module="sessions" data-session="1"[\s\S]*周四合唱排练[\s\S]*待结课/)
  assert.match(render('year'),/历史台账 19 场 · 已结课 0 场 · 1 场待结课未计入/)
  assert.equal(snapshot(s,leader).trainingHub.rows.length,0)
  now=beijing('25T18:30')
  assert.match(render(''),/活动办理 · 1/)
  assert.doesNotMatch(render('')+render('year'),/合唱体验公开课/)
  now=beijing('25T20:00')
  assert.doesNotMatch(render(''),/合唱体验公开课|活动办理/)
  assert.match(render('year'),/合唱体验公开课/)
  const detail=(await screen).leaderRecap(ctx(s),'TRY-12')
  assert.match(detail,/查看体验场名单/)
  assert.doesNotMatch(detail,/查看活动申请单|预算|实付/)
})

test('训练回顾保留场次详情，仅已结课且有教练凭证的场次可直接查看照片',async t=>{
  t.mock.method(Date,'now',()=>beijing('17T12:00'))
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const {leaderReview}=await screen
  perform(s,{action:'notify',role:leader})
  assert.doesNotMatch(leaderReview(ctx(s)),/viewTrainingProof/)
  const coachProof={name:'陈老师',image:require('./fixtures/coach-photo.cjs')}
  perform(s,{action:'training.complete',sessionId:1,role:leader,coachProof})
  const page=ctx(s), html=leaderReview(page)
  const row=html.match(/<article [^>]*data-session-id="1"[^>]*>([\s\S]*?)<\/article>/)[1]
  assert.match(row,/data-module="sessions" data-session="1"[\s\S]*已结课[\s\S]*<\/button>\s*<button [^>]*data-do="viewTrainingProof"[^>]*>查看打卡照片<\/button>/)
  assert.doesNotMatch(html,/base64,/)
  delete page.data.trainingHub.sessions.find(t=>t.id===1).coachProof
  assert.doesNotMatch(leaderReview(page),/viewTrainingProof/)
})

test('仅演示照片标注 AI 生成，普通上传保留原凭证信息',async t=>{
  const {viewCoachProof}=await import('../public/coach-proof.js')
  const img={},dialog={setAttribute(){},querySelector:q=>q==='img'?img:{},showModal(){}}
  globalThis.document={createElement:()=>dialog,body:{append(){}}}
  t.after(()=>{delete globalThis.document})
  const proof={name:'陈老师',by:leader,at:'2026-12-17 12:00',image:require('./fixtures/coach-photo.cjs')}
  const api={esc:String,roles:{M002:{name:'林晓'}},act:async()=>proof,toast:assert.fail}
  const show=()=>viewCoachProof(api,{kind:'training',id:1,title:'周四合唱排练'})
  await show()
  assert.equal(img.src,proof.image)
  assert.match(dialog.innerHTML,/周四合唱排练[\s\S]*陈老师[\s\S]*林晓/)
  assert.doesNotMatch(dialog.innerHTML,/演示图片/)
  proof.demoImage=true
  await show()
  assert.match(dialog.innerHTML,/AI 生成 · 演示图片/)
})

test('跨日活动、全天活动和训练在北京时间开始、结束时切换，申请和取消场次不混入',async()=>{
  const {leaderSchedule,eventStatus}=await import('../public/leader-schedule.js')
  const event={date:'2026-12-17',status:'报名中',startTime:'19:00',endDate:'2026-12-18',endTime:'10:00'}
  const allDay={date:'2026-12-18',status:'报名中'}
  const requests=['待审批','已驳回'].map(status=>({...event,status}))
  const done={date:'2026-12-19',slot:'15:00–16:00',completed:true}
  const session={date:'2026-12-18',slot:'10:00–11:00'}
  const state={events:[allDay,...requests,event],trainingHub:{sessions:[done,session,{...session,cancelledAt:'2026-12-17'}]}}
  const schedule=time=>leaderSchedule(state,beijing(time))
  const before=schedule('17T18:59')
  assert.deepEqual(before.events.upcoming,[event,allDay])
  assert.deepEqual(before.requests,requests)
  assert.deepEqual(before.training.past,[done])
  assert.deepEqual(before.training.upcoming,[session])
  assert.equal(before.nextChange,beijing('17T19:00'))
  assert.deepEqual(schedule('17T19:00').events.ongoing,[event])
  assert.equal(eventStatus(event,beijing('17T19:00')),'进行中')
  assert.deepEqual(schedule('18T00:00').events.ongoing,[event,allDay])
  const after=schedule('18T10:00')
  assert.deepEqual(after.events.past,[event])
  assert.deepEqual(after.unfinished,[event])
  assert.equal(eventStatus(event,beijing('18T10:00')),'待管理员结算')
  assert.equal(event.status,'报名中')
  assert.deepEqual(after.training.ongoing,[session])
  assert.deepEqual(schedule('18T11:00').training.past,[done,session])
  assert.deepEqual(schedule('19T00:00').events.past,[allDay,event])
})

test('负责人回顾按明确的俱乐部归属汇集跨年荣誉和联合活动，年度台账与会员范围不变',async t=>{
  t.mock.method(Date,'now',()=>beijing('17T09:00'))
  const s=openLedgerStore()
  t.after(()=>s.db.close())
  const {leaderReview,leaderRecap}=await screen
  const source=s.seed.honor.find(h=>h.id==='HON012')
  s.seed.honor.push({...source,id:'unknown',name:'合唱俱乐部待确认荣誉',club_ids:[]})
  s.seed.activity.push({...s.seed.activity.find(e=>e.id==='ACT003'),id:'unchecked',status:'待核实'})

  const page=ctx(s)
  assert.deepEqual(page.data.honors.map(h=>h.id),['HON012','HON013'])
  assert.deepEqual(page.data.archives.map(e=>e.id),['ACT003','ACT-DEMO-001'])
  const admin=snapshot(s,'M004'), member=snapshot(s,'M001')
  assert.equal(admin.honors.length,25)
  assert.equal(admin.official.honors,25)
  assert.equal(admin.archives.some(e=>e.id==='ACT-DEMO-001'),false)
  assert.equal(member.archives.some(e=>e.id==='ACT-DEMO-001'),false)
  assert.ok(member.archives.every(e=>!('budget' in e)&&!('actual' in e)))

  const all=leaderReview(page)
  assert.equal(all.match(/data-module="attendanceLog"/g)?.length,1)
  assert.match(all,/data-year="all"/)
  assert.match(all,/俱乐部荣誉/)
  assert.match(all,/俱乐部活动回顾/)
  assert.match(all,/联合活动 · 5 家俱乐部参与/)
  assert.match(all,/全场 600 人/)
  assert.match(all,/2025年9月18日/)
  assert.doesNotMatch(all,/复刻|复制|待确认荣誉/)
  const prior=leaderReview(page,{mode:'2025'}), current=leaderReview(page,{mode:'2026'})
  assert.match(prior,/data-module="attendanceLog" data-year="2025"/)
  assert.match(current,/data-module="attendanceLog" data-year="2026"/)
  assert.match(prior,/合唱交流展演/)
  assert.match(prior,/导师结对团队/)
  assert.doesNotMatch(prior,/新春团拜会/)
  assert.match(current,/新春团拜会/)
  assert.doesNotMatch(current,/合唱交流展演|导师结对团队/)
  const historical=leaderRecap(page,'ACT-DEMO-001')
  assert.match(historical,/演示数据/)
  assert.match(historical,/分声部集合/)
  assert.match(historical,/¥1500/)
  assert.doesNotMatch(historical,/年度台账|查看活动申请单/)
  assert.doesNotMatch(leaderRecap(page,'ACT001'),/技能提升培训/)
})

test('当前负责人结束活动后可回顾，结算后关联荣誉和复盘，每个场次仅出现一次',async t=>{
  t.mock.method(Date,'now',()=>beijing('17T09:00'))
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const {leaderReview,leaderRecap}=await screen
  const date='2026-12-24'
  const {id}=perform(s,{role:leader,action:'submit',name:'合唱友谊赛',date,lines:[{category:'保险费',amount:5000}]})
  const run=(role,action,fields)=>perform(s,{role,action,id,...fields})
  const list=()=>leaderReview(ctx(s),{mode:'2026'})
  assert.doesNotMatch(list(),/合唱友谊赛/)
  run('M004','review',{approve:true})
  assert.doesNotMatch(list(),/合唱友谊赛/)
  run(leader,'end')
  assert.match(list(),/合唱友谊赛/)
  run('M004','settle',{actual:5000,coachAttended:false,recap:'演出前需试音'})
  run(leader,'achievement',{kind:'honor',date,name:'团队一等奖',issuer:'赛委会'})
  assert.equal(list().match(/合唱友谊赛/g).length,1)
  assert.match(list(),/查看关联活动/)
  const detail=leaderRecap(ctx(s),id)
  assert.match(detail,/团队一等奖/)
  assert.match(detail,/演出前需试音/)
  assert.match(detail,/查看活动申请单/)
  s.seed.role_assignment.find(r=>r.person_id===leader).club_id='C04'
  assert.doesNotMatch(list(),/合唱友谊赛|团队一等奖/)
  assert.doesNotMatch(leaderRecap(ctx(s),id),/合唱友谊赛|演出前需试音/)
})
