'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openLedgerStore}=require('./fixtures/ledger-demo.cjs')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const {ledgerRows,ledgerModel,ledgerStatus,ledgerPanel,sheetRows}=require('../public/admin-ledger.js')
const {reviewedEvents,yearOf}=require('../public/leader-schedule.js')
const {OUTREACH}=require('../public/activity-types.js')

function fixture(t){
  const s=openLedgerStore()
  t.after(()=>s.db.close())
  let now=Date.parse('2026-12-17T19:59:59+08:00')
  t.mock.method(Date,'now',()=>now)
  const screen=official=>{
    const data=snapshot(s,'M004')
    return {...ledgerModel(data,official),clubs:data.clubs,stats:data.stats}
  }
  return {s,screen,at:time=>{now=Date.parse(time+'+08:00')}}
}
const ids=rows=>rows.map(r=>r.id)

function cards(vm,view={}){
  const esc=value=>String(value??'').replaceAll('<','&lt;').replaceAll('>','&gt;')
  return ledgerPanel({...vm,ctx:{esc,money:String}},view,{facts:()=>'',icon:()=>'',nothing:()=>'',stateTag:String})
}

test('台账按活动列出已核对的奖项和获奖队伍，搜索及导出保持每场一行',t=>{
  const {s,screen}=fixture(t)
  for(const official of [true,false]){
    const vm=screen(official)
    const rows=ledgerRows(vm,{query:'红队代表队'})
    assert.deepEqual(ids(rows),['ACT005'])
    assert.deepEqual(ids(rows[0].honors),['HON007','HON008','HON009','HON010'])
    assert.deepEqual(ids(ledgerRows(vm,{query:'混合公开组亚军'})),['ACT005'])
    assert.equal(ledgerRows(vm,{query:'示例夏季精英赛'}).length,0)
    const html=cards(vm,{query:'示例星河'})
    assert.match(html,/活动荣誉 4 项[\s\S]*蓝队代表队[\s\S]*男子公开组冠军、混合公开组冠军/)
    assert.match(html,/红队代表队[\s\S]*男子公开组亚军、混合公开组亚军/)
    const [header,...sheet]=sheetRows(vm.clubs,rows)
    assert.equal(sheet.length,1)
    for(const h of rows[0].honors)assert.ok(sheet[0][header.indexOf('获奖情况')].includes(h.name))
    assert.deepEqual(ids(ledgerRows(vm,{query:'A 组第一名'})),['ACT002'])
    assert.doesNotMatch(cards(vm,{club:'C07'}),/class="ya-awards"/)
    assert.equal(vm.stats.honors,25)
  }
  // Only supplement the verified blanks, keeping the original import intact.
  const source=s.seed.honor.find(h=>h.id==='HON007')
  assert.equal(source.activity_id,null)
  source.activity_id='ACT-OTHER'
  assert.equal(ledgerRows(screen(),{query:'示例星河'})[0].honors.length,3)
})

test('荣誉补关联须经核验，忽略不同俱乐部、前缀不匹配及有歧义的活动编号',()=>{
  const {importedHonors,archiveAward}=require('../achievements')
  const event={id:'E1',club_ids:['C1'],verified_honor_ids:['A','B','C','D'],honor_prefix:'春季赛'}
  const other={...event,id:'E2',verified_honor_ids:['D']}
  const honor=['A','B','C','D','E'].map(id=>({id,club_ids:['C1'],name:'春季赛优胜奖'}))
  honor[1].club_ids=['C2']
  honor[2].name='秋季赛优胜奖'
  const linked=importedHonors({activity:[event,other],honor})
  assert.deepEqual(linked.map(row=>row.activity_id),['E1',undefined,undefined,undefined,undefined])
  assert.equal(linked[0].shortName,'优胜奖')
  assert.equal(honor[0].activity_id,undefined)
  assert.deepEqual(archiveAward(event),{})
  assert.deepEqual(archiveAward({...event,award_summary:'团体奖',award_source:'示例证书'}),
    {award:'团体奖',awardSource:'示例证书'})
})

test('负责人关联联合活动的荣誉按所属俱乐部展示，隔年获奖可追溯且不混入仅台账模式',t=>{
  const {s,screen}=fixture(t)
  const add=(id,date,name)=>perform(s,{role:'M002',action:'achievement',kind:'honor',id,date,name,
    issuer:'演出组委会',recipient_org:'合唱一队',participant_ids:['M001']})
  add('ACT003','2026-02-18','合唱<金奖>')
  add('ACT003','2027-01-01','年度表演奖')
  add('ACT-DEMO-001','2025-09-18','交流金奖')
  const vm=screen()
  assert.equal(vm.stats.honors,26)
  assert.deepEqual(ids(ledgerRows(vm,{query:'年度表演奖'})),['ACT003'])
  assert.deepEqual(ids(ledgerRows(vm,{query:'交流金奖',period:'2025'})),['ACT-DEMO-001'])
  const html=cards(vm,{query:'合唱一队'})
  assert.match(html,/活动荣誉 2 项/)
  assert.match(html,/合唱俱乐部 · 合唱一队/)
  assert.match(html,/合唱&lt;金奖&gt;/)
  assert.doesNotMatch(html,/合唱<金奖>|交流金奖/)
  assert.deepEqual(ledgerRows(screen(true),{query:'合唱一队',period:'all'}),[])
  assert.ok(!('otherYearHonors' in snapshot(s,'M001')))
})

test('荣誉级别独立于活动级别，可组合筛选，只有获奖摘要不视为未分级荣誉',t=>{
  const {screen}=fixture(t)
  const vm=screen(true)
  const filter={club:'C02',level:'省级',honorLevel:'市级'}
  const rows=ledgerRows(vm,filter)
  assert.deepEqual(ids(rows),['ACT005'])
  assert.equal(rows[0].honors.length,4)
  assert.deepEqual(ledgerRows(vm,{...filter,honorLevel:'省级'}),[])
  assert.deepEqual(ledgerRows(vm,{honorLevel:'未分级'}),[])
  const html=cards(vm,filter)
  const selector=html.match(/<select name="honorLevel"[^>]*>([\s\S]*?)<\/select>/)[1]
  for(const label of ['全部荣誉级别','国家级','省级','市级','县级','镇级','村级','公司级','其他','未分级']){
    assert.ok(selector.includes('>'+label+'</option>'),label)
  }
  assert.match(selector,/value="市级" selected/)
  assert.match(html,/class="ya-honor-level">市级/)
  const [header,row]=sheetRows(vm.clubs,rows)
  assert.equal(row[header.indexOf('荣誉级别')],'市级')
  assert.equal(row[header.indexOf('活动级别')],'省级')
})

test('联合活动按获奖俱乐部和荣誉级别筛选，同场多项只导出命中的奖项，保留原始详情',t=>{
  const {s,screen}=fixture(t)
  const add=(name,level)=>perform(s,{role:'M002',action:'achievement',kind:'honor',id:'ACT003',
    date:'2026-02-18',name,level,issuer:'演出组委会',participant_ids:['M001']})
  add('演唱金奖','省级')
  add('演唱银奖','省级')
  add('优秀组织奖','镇级')
  add('观众推荐奖',null)
  const vm=screen()
  const filter={club:'C21',honorLevel:'省级'}
  const rows=ledgerRows(vm,filter)
  assert.deepEqual(ids(rows),['ACT003'])
  assert.equal(rows[0].honors.length,2)
  assert.deepEqual(ledgerRows(vm,{...filter,club:'C20'}),[])
  assert.deepEqual(ledgerRows(vm,{...filter,query:'优秀组织奖'}),[])
  assert.deepEqual(ids(ledgerRows(vm,{honorLevel:'未分级'})),['ACT003'])
  assert.deepEqual(ledgerRows(screen(true),filter),[])
  const [header,row]=sheetRows(vm.clubs,rows)
  assert.equal(row[header.indexOf('荣誉级别')],'省级')
  for(const content of [row[header.indexOf('获奖情况')],cards(vm,filter)]){
    assert.match(content,/演唱金奖/)
    assert.match(content,/演唱银奖/)
    assert.doesNotMatch(content,/优秀组织奖|观众推荐奖/)
  }
  assert.equal(ledgerRows(vm,{query:'ACT003'})[0].honors.length,4)
})

test('北京结束时刻自动归档，未通过、进行中和取消的场次不进入台账，结算仅更新原行',t=>{
  const {s,at,screen}=fixture(t)
  const submit=name=>perform(s,{role:'M002',action:'submit',name,date:'2026-12-16',endDate:'2026-12-17',
    startTime:'18:00',endTime:'20:00',lines:[{category:'保险费',amount:12000}]}).id
  const id=submit('活动甲')
  submit('待审活动')
  perform(s,{role:'M004',action:'review',id:submit('驳回活动'),approve:false,note:'调整日期'})
  perform(s,{role:'M004',action:'review',id,approve:true})
  s.showcase.push({...s.sample,id:'cancelled',date:'2026-12-01',cancelledAt:'2026-12-01'})
  assert.equal(screen().annual.length,4)
  at('2026-12-17T20:00:00')
  const ended=screen()
  assert.deepEqual(ids(ended.annual),[id,'ACT005','ACT003','ACT002','ACT001'])
  assert.equal(ended.stats.events,5)
  assert.equal(ledgerStatus(ended.annual[0]),'待结算')
  assert.equal(s.getOrder(id).status,'待结算')
  assert.throws(()=>perform(s,{role:'M002',action:'end',id}),{status:409})
  assert.throws(()=>perform(s,{role:'M002',action:'attendance.sign',kind:'activity',id}),{status:409})
  assert.throws(()=>perform(s,{role:'M001',action:'signup',id}),{status:409})
  perform(s,{role:'M004',action:'settle',id,actual:10000,coachAttended:false})
  const settled=screen()
  assert.deepEqual(ids(settled.annual),ids(ended.annual))
  assert.equal(ledgerStatus(settled.annual[0]),'已结算')
  assert.equal(screen(true).annual.length,4)
  assert.deepEqual(sheetRows(settled.clubs,settled.annual)[1].slice(10,13),[120,100,'已结算'])
})

test('跨年、体验场和联合活动可按俱乐部逐一核对负责人回顾，搜索和导出共用筛选范围',t=>{
  const {s,screen,at}=fixture(t)
  const {id}=perform(s,{role:'M004',action:'ledger.add',name:'金秋联合演出',clubIds:['C21','C20'],
    date:'2026-10-08',endDate:'2026-10-09',participants:120,performers:12,recap:'合唱与腰鼓'})
  at('2026-12-25T20:00:00')
  const vm=screen()
  assert.equal(vm.ledger.filter(e=>e.id===id).length,1)
  assert.ok(ids(vm.annual).includes('TRY-12'))
  assert.ok(!ids(vm.annual).includes('ACT-DEMO-001'))
  const assignment=s.seed.role_assignment.find(r=>r.person_id==='M002')
  for(const {id:club} of vm.clubs){
    assignment.club_id=club
    const review=reviewedEvents(snapshot(s,'M002'))
    for(const period of ['2025','2026','all']){
      const expected=review.filter(e=>period==='all'||yearOf(e)===period)
      assert.deepEqual(ids(ledgerRows(vm,{club,period})),ids(expected),club+' '+period)
    }
  }
  const rows=ledgerRows(vm,{club:'C20',query:'金秋'})
  assert.deepEqual(ids(rows),[id])
  const sheet=sheetRows(vm.clubs,rows)
  assert.equal(sheet.length,2)
  assert.deepEqual(sheet[1].slice(0,4),[id,'金秋联合演出','2026-10-08 至 2026-10-09','合唱俱乐部、腰鼓俱乐部'])
  assert.deepEqual(sheet[1].slice(8,14),[120,12,null,null,'待结算','合唱与腰鼓'])
  assert.deepEqual(ids(ledgerRows(screen(true),{query:id.toLowerCase()})),[id])
  assert.deepEqual(ledgerRows(vm,{club:'C07',query:'金秋'}),[])
})

test('历史授课并入活动台账，按原始记录过滤及汇总，多人、跨月均不拆分或重复计数',t=>{
  const {s,screen}=fixture(t)
  assert.deepEqual(snapshot(s,'M001').outreach,[])
  for(const official of [false,true]){
    const vm=screen(official)
    const rows=ledgerRows(vm,{activityType:OUTREACH})
    assert.equal(ledgerRows(vm).length,16)
    assert.equal(vm.annual.length,4)
    assert.equal(rows.length,12)
    assert.equal(new Set(ids(rows)).size,12)
    assert.equal(rows.reduce((n,e)=>n+e.teachingHours,0),105)
    const april={club:'C07',from:'2026-04-01',to:'2026-04-30'}
    const may={club:'C07',from:'2026-05-03',to:'2026-05-12'}
    for(const filter of [april,may]){
      const range=ledgerRows(vm,{...filter,serviceUnit:'网球夜校',lecturers:'p023',teachingHours:20})
      assert.deepEqual(ids(range),['LES008'])
      assert.equal(range[0].date_raw,'2026年4-5月')
    }
    assert.deepEqual(ids(ledgerRows(vm,{...may,to:'2026-04-01'})),[])
    assert.deepEqual(ids(ledgerRows(vm,{from:'2026-02-01',to:'2026-02-28',activityType:OUTREACH})),['LES005'])
    assert.deepEqual(ids(ledgerRows(vm,{from:'2026-04-05',to:'2026-04-05',club:'C02'})),['ACT005'])
    const matches=ledgerRows(vm,{club:'C02',activityType:OUTREACH,serviceUnit:'培训中心',query:'p021',location:'拔河馆'})
    assert.deepEqual(ids(matches),['LES003','LES001'])
    const [header,...sheet]=sheetRows(vm.clubs,matches)
    assert.deepEqual(sheet.map(row=>row[0]),ids(matches))
    assert.equal(sheet[1][header.indexOf('授课课时')],2)
    assert.equal(sheet[1][header.indexOf('原表行号')],3)
    assert.equal(sheet[1][header.indexOf('授课或交流人员')],'匿名档案 P002、匿名档案 P021')
    assert.ok(sheet.every(row=>row.length===header.length&&row[10]===null&&row[11]===null))
  }
})

test('对外活动走正常审批和结束流程，台账组合条件与导出内容同步，负责人可回顾',t=>{
  const {s,screen}=fixture(t)
  const fields={activityType:OUTREACH,level:'公司级',handler:'甲',implementer:'合唱团',attendees:'一声部',
    organizer:'合唱协会',serviceUnit:'测试单位',lecturers:'甲、乙',teachingHours:1.5,location:'报告厅',purpose:'艺术普及'}
  const {id}=perform(s,{...fields,role:'M002',action:'submit',date:'2026-12-22',name:'合唱示范',allowTrial:false,
    plannedParticipants:30,plannedPerformers:8,lines:[{category:'物料费',amount:2500}]})
  const filter={...fields,club:'C21',scope:'限本俱乐部'}
  assert.deepEqual(ledgerRows(screen(),filter),[])
  perform(s,{role:'M004',action:'review',id,approve:true})
  assert.deepEqual(ledgerRows(screen(),filter),[])
  perform(s,{role:'M002',action:'end',id})
  const vm=screen()
  const rows=ledgerRows(vm,{...filter,status:'待结算'})
  assert.deepEqual(ids(rows),[id])
  assert.equal(vm.annual.length,5)
  assert.deepEqual(ledgerRows(screen(true),filter),[])
  for(const key of Object.keys(filter))assert.deepEqual(ledgerRows(vm,{...filter,[key]:'无匹配'}),[],key)
  const [header,row]=sheetRows(vm.clubs,rows)
  for(const [label,v] of [['授课课时',1.5],['开展单位','合唱团'],['经办人','甲'],['参加人员','一声部'],['计划演员人数',8],['申请预算（元）',25]]){
    assert.equal(row[header.indexOf(label)],v)
  }
  const review=reviewedEvents(snapshot(s,'M002')).find(e=>e.id===id)
  assert.equal(review.serviceUnit,fields.serviceUnit)
  assert.equal(review.teachingHours,1.5)
})

test('管理员可补录仅交流、无课时的活动，不影响原有授课台账或预算',t=>{
  const {s,screen}=fixture(t)
  const data={action:'ledger.add',role:'M004',activityType:OUTREACH,clubIds:['C21'],name:'声乐交流',date:'2026-05-02',
    serviceUnit:'文化馆',lecturers:'合唱团',handler:'本队经办人'}
  const before=screen().stats
  assert.throws(()=>perform(s,{...data,teachingHours:-1}),{status:400})
  const {id}=perform(s,data)
  const vm=screen()
  const rows=ledgerRows(vm,{activityType:OUTREACH,club:'C21',handler:'经办人'})
  assert.deepEqual(ids(rows),[id])
  assert.equal(rows[0].teachingHours,null)
  assert.deepEqual(ledgerRows(vm,{teachingHours:0}),[])
  assert.equal(rows[0].lecturers,'合唱团')
  for(const k of ['available','spent','reserved','sessions','hours'])assert.equal(vm.stats[k],before[k])
  assert.throws(()=>perform(s,{...data,name:'示例培训中心',clubIds:['C02'],date:'2026-01-05'}),{status:409})
})
