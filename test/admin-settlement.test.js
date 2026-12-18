'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openLedgerStore}=require('./fixtures/ledger-demo.cjs')
const {snapshot}=require('../state')
const {perform}=require('../actions')

test('管理员审核与结算各自计数，已办结的活动保留审批记录并更新所属俱乐部预算',async t=>{
  const {renderAdmin}=await import('../public/admin.js')
  const s=openLedgerStore()
  t.after(()=>s.db.close())
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T18:30:00+08:00'))
  const handlers={}
  const dialog={dataset:{},showModal(){this.open=true},close(){this.open=false},addEventListener(){},
    querySelectorAll:()=>[],querySelector:s=>s==='textarea'?{value:''}:s==='.ys-form'?null:{focus(){}}}
  const shell={querySelector:()=>dialog,addEventListener:(type,fn)=>{handlers[type]=fn}}
  globalThis.document={createElement:()=>shell}
  globalThis.location={href:'http://localhost/?role=M004'}
  t.after(()=>{delete globalThis.document;delete globalThis.location})
  const draw=()=>renderAdmin({replaceChildren(){}},{
    role:'M004',data:snapshot(s,'M004'),esc:String,money:n=>n/100,roleButton:()=>'',
    act:(action,fields)=>perform(s,{role:'M004',action,...fields}),refresh:async()=>{},toast(){}
  })
  const click=dataset=>handlers.click({target:{closest:()=>({dataset})}})
  const {id}=perform(s,{role:'M002',action:'submit',name:'合唱演出',date:'2026-12-28',
    lines:[{category:'保险费',amount:50_000}]})
  draw()
  assert.match(shell.innerHTML,/data-open="settlement"[^>]*>.*结算处理/s)
  assert.match(shell.innerHTML,/data-module="suppliers"[^>]*>.*供应商库<\/button>/s)
  assert.doesNotMatch(shell.innerHTML,/data-module="(coaches|contracts)"|教练库|年度考核|合同/)
  assert.match(shell.innerHTML,/已结算金额/)
  assert.match(shell.innerHTML,/data-open="settlement"[^>]*>.*?结算处理<b>4<\/b>/s)
  await click({open:'settlement'})
  assert.match(dialog.innerHTML,/待结算 4.*已结算 0/s)
  assert.equal(dialog.innerHTML.match(/data-open="settle"/g).length,4)
  assert.match(dialog.innerHTML,/2026年1月-2月/)
  assert.doesNotMatch(dialog.innerHTML,/ACT004|LES00|ACT-DEMO|合唱演出|¥未填/)
  await click({open:'settle',id:'ACT003'})
  assert.match(dialog.innerHTML,/合唱俱乐部.*新春团拜会.*联合活动只登记一次.*实付总额.*确认结算/s)
  assert.doesNotMatch(dialog.innerHTML,/释放预占|按批复金额填入/)
  await click({open:'review'})
  assert.match(dialog.innerHTML,/待审批 1.*已审批 0.*合唱演出/s)
  assert.doesNotMatch(dialog.innerHTML,/结算待审|全部申请/)
  await click({open:'event',id})
  assert.match(dialog.innerHTML,/活动审批.*审核意见.*通过并发布/s)
  assert.doesNotMatch(dialog.innerHTML,/授课|教练|teachingMode|coachId/)
  await click({approve:'true'})
  perform(s,{role:'M002',action:'end',id})
  draw()
  await click({open:'settlement',club:'C21'})
  assert.match(dialog.innerHTML,/待结算 2.*已结算 0.*¥9500.*合唱演出.*办理结算.*ACT003/s)
  await click({filter:'fees'})
  assert.match(dialog.innerHTML,/课时费结算.*data-fee-month.*当前范围暂无已结课/s)
  await click({filter:'0'})
  await click({open:'settle',id})
  assert.match(dialog.innerHTML,/按科目录入实付金额.*添加结算凭证.*确认结算/s)
  assert.doesNotMatch(dialog.innerHTML,/教练|授课|noCoach/)
  perform(s,{role:'M004',action:'settle',id,actual:30_000})
  draw()
  await click({open:'settlement',club:'C21',filter:'1'})
  assert.match(dialog.innerHTML,/待结算 1.*已结算 1.*¥9700.*合唱演出.*已结算 ¥300/s)
  assert.doesNotMatch(dialog.innerHTML,/办理结算/)
  perform(s,{role:'M004',action:'settle',id:'ACT003',actual:90000,note:'整场演出'})
  draw()
  await click({open:'settlement',filter:'1'})
  assert.match(dialog.innerHTML,/待结算 3.*已结算 2.*台账实付 ¥900/s)
  assert.equal(dialog.innerHTML.match(/data-id="ACT003"/g).length,1)
  await click({open:'settlement',club:'C21',filter:'1'})
  assert.match(dialog.innerHTML,/待结算 0.*已结算 2.*¥9700.*ACT003/s)
  await click({open:'settlement',club:'C20',filter:'1'})
  assert.match(dialog.innerHTML,/待结算 0.*已结算 1.*ACT003/s)
  await click({open:'event',id:'ACT003'})
  assert.match(dialog.innerHTML,/已结算.*实付（元）.*900.*整场演出/s)
  await click({open:'review',filter:'1'})
  assert.match(dialog.innerHTML,/待审批 0.*已审批 1.*合唱演出.*已通过/s)
  assert.doesNotMatch(dialog.innerHTML,/办理结算|结算待审|全部申请/)
})

test('旧活动授课信息不出现在活动详情和结算表单，现场照片与结算凭证仍可查看',async()=>{
  const {eventInfo}=await import('../public/event-extra.js')
  const {settlementForm}=await import('../public/admin-settlement.js')
  const e={id:'legacy',clubId:'C21',lines:[],coachName:'李老师',teachingUnit:'外聘单位',
    coachProof:{name:'李老师',at:'2026-12-01'},attachments:[{id:1,kind:'photo'},{id:2,kind:'voucher'}]}
  const ctx={role:'M004',esc:String,money:n=>n/100}
  for(const role of ['M004','M002']){
    const html=eventInfo({...ctx,role},e)
    assert.match(html,/查看现场照片.*查看结算凭证/s)
    assert.doesNotMatch(html,/教练|授课|李老师|外聘单位|data-coach-photo/)
  }
  const form=settlementForm({ctx,settlement:[e],clubs:[{id:'C21',available:0}]},{id:e.id},{})
  assert.doesNotMatch(form,/教练|授课|李老师|外聘单位|data-coach-photo/)
})

test('管理员按教练和月份核对，筛选部分俱乐部时只显示对应金额且不能确认整月',async()=>{
  const {settlementPanel}=await import('../public/admin-settlement.js')
  const line={sessionId:5,clubId:'C21',eventId:'E',date:'2026-11-01',title:'排练',hours:2,rate:12000,fee:24000}
  const bill={person:'M003',period:'2026-11',lines:[line,{...line,sessionId:6,clubId:'C01',eventId:'',title:'单独训练'}],amount:48000}
  const trainingHub={sessions:[{id:5,coachProof:{}}],coaches:[{id:'M003',name:'陈老师'}],
    statements:[bill,{...bill,period:'2026-12',lines:[{...line,title:'其他月份'}]}]}
  const ctx={esc:String,money:n=>n/100,data:{trainingHub}}
  const event={id:'E',name:'合唱展演',clubId:'C21',status:'待结算'}
  const vm={ctx,events:[event],settlement:[event],settled:[],clubs:[]}
  const helpers={segments:()=>'',nothing:String,table:(_,rows)=>rows.flat().join('')}
  const render=club=>settlementPanel(vm,{filter:'fees',club,period:'2026-11'},helpers)
  assert.match(render(''),/陈老师.*¥480.*查看打卡照片.*单独训练.*data-confirm-hours/s)
  assert.match(render('C21'),/¥240.*合唱展演.*data-open="settle".*请选择全部俱乐部/s)
  assert.doesNotMatch(render('C21'),/¥480|单独训练|其他月份|data-confirm-hours/)
  event.status='已结算'
  bill.confirmedAt='2026-11-30'
  assert.match(render(''),/已核对.*已结算 · 查看活动/s)
  assert.doesNotMatch(render(''),/data-open="settle"|data-confirm-hours/)
  vm.official=true
  assert.doesNotMatch(render(''),/陈老师|合唱展演|data-fee-month/)
})

test('活动实付只可填入同俱乐部同活动跨月签到金额，多科目、外部承担和缺失费率均须手动核实',async()=>{
  const {activityFees}=await import('../public/lesson-fees.js')
  const event={id:'E',clubId:'C21'}
  const item={category:'课时费'}
  const line={eventId:'E',clubId:'C21',sessionId:2,title:'排练',date:'2026-10-01',rate:12000,hours:2,fee:24000}
  const hub={coaches:[],sessions:[],statements:[
    {person:'M003',period:'2026-10',lines:[line,{...line,eventId:'X'},{...line,clubId:'C01'},{...line,eventId:''}]},
    {person:'M003',period:'2026-11',lines:[{...line,sessionId:3,date:'2026-11-01',rate:13000,fee:26000}]}
  ]}
  const render=(...lines)=>activityFees({data:{trainingHub:hub},money:n=>n/100,esc:String},{...event,lines})
  assert.match(render({category:'保险费'},item),/2 场.*¥500.*data-fill-fee="1" data-cents="50000"/s)
  const guidance={category:'教练指导',quote:{guidance:true,coachId:'M003'}}
  assert.match(render(guidance),/data-fill-fee="0" data-cents="50000"/)
  assert.doesNotMatch(render({...guidance,quote:{guidance:true,coachId:'D-001'}}),/data-fill-fee/)
  assert.doesNotMatch(render({...guidance,quote:{guidance:true}}),/data-fill-fee/)
  for(const html of [render(item,item),render({...item,covered:true}),render({category:'人员补贴'})]){
    assert.doesNotMatch(html,/data-fill-fee/)
  }
  hub.sessions.push({...line,coachId:'M003',completed:false})
  assert.doesNotMatch(render(item),/data-fill-fee/)
  hub.sessions=[]
  line.fee=null
  assert.doesNotMatch(render(item),/data-fill-fee/)
})
