'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {createApp}=require('../server')

const member='M001',leader='M002',coach='M003',admin='M004'

// 与首次启动相同的演示单据，但每个用例都使用独立内存库和本机随机端口。
async function demo(t){
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-18T09:00:00+08:00')})
  const modelURL=process.env.YL_MODEL_URL
  delete process.env.YL_MODEL_URL
  t.after(()=>{if(modelURL!==undefined)process.env.YL_MODEL_URL=modelURL})
  const app=createApp({dbPath:':memory:',reviewExamples:true})
  app.listen(0,'127.0.0.1')
  await once(app,'listening')
  t.after(()=>new Promise(resolve=>app.close(resolve)))
  const base='http://127.0.0.1:'+app.address().port
  async function request(path,status=200,body){
    const response=await fetch(base+path,{
      method:body?'POST':'GET',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json',Connection:'close'},
      body:body&&JSON.stringify(body)
    })
    assert.equal(response.status,status,body?.action||path)
    return response
  }
  return {
    request,
    state:async(role=admin,status)=>(await request('/api/state?role='+role,status)).json(),
    act:async(role,action,data,status)=>(await request('/api/act',status,{role,action,...data})).json()
  }
}

test('公开版的会员模板可直接下载，首表仅有导入所需的五个表头',async t=>{
  const {request}=await demo(t)
  const response=await request('/member-template.xlsx')
  assert.equal(response.headers.get('content-type'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  assert.match(decodeURIComponent(response.headers.get('content-disposition')),/会员导入模板\.xlsx/)
  // 生成器采用不压缩的 ZIP，校验工作表内容和空白范围。各分区及 CRC 由 ledger-xlsx.test.js 校验。
  const xlsx=Buffer.from(await response.arrayBuffer())
  assert.equal(xlsx.readUInt32LE(0),0x04034b50)
  assert.equal(xlsx.readUInt32LE(xlsx.length-22),0x06054b50)
  const xml=xlsx.toString('utf8')
  assert.match(xml,/<sheet name="会员导入"/)
  assert.match(xml,/<dimension ref="A1:E1"/)
  assert.equal(xml.match(/<row /g)?.length,1)
  const headers=[...xml.matchAll(/<c r="([A-E]1)"[^>]*><is><t[^>]*>([^<]+)<\/t>/g)]
  assert.deepEqual(headers.map(m=>[m[1],m[2].split('（')[0]]),[
    ['A1','人员编号'],['B1','姓名'],['C1','俱乐部名称'],['D1','入会日期'],['E1','退会日期']
  ])
})

test('公开版仅开放三种登录身份，教练档案独立保留，年度看板与演示数据一致',async t=>{
  const {state}=await demo(t)
  const {roles,stats,trainingHub,clubs}=await state()
  assert.deepEqual(Object.keys(roles).sort(),[member,leader,admin])
  assert.deepEqual([member,leader,admin].map(id=>roles[id].label),['会员','俱乐部负责人','管理员'])
  await state(member)
  await state(leader)
  assert.ok(trainingHub.coaches.some(c=>c.id===coach))
  assert.match((await state(coach,403)).error,/演示身份/)
  assert.deepEqual([stats.clubs,stats.members,stats.honors,stats.publicity],[33,200,25,50])
  assert.equal(stats.limit,26_600_000)
  assert.equal(clubs.reduce((sum,c)=>sum+c.limit,0),stats.limit)
})

test('评委五步体验可离线完成，超额拦截、预占、实付回补和总结来源对应同一张单',async t=>{
  const {state,act}=await demo(t)
  const form={clubId:'C21',name:'合唱交流展演',purpose:'展示合唱训练成果',capacity:25,
    date:'2026-12-24',startTime:'18:30',endTime:'20:00'}
  async function balance(reserved,spent,available){
    const {stats}=await state()
    const c=stats.choir
    assert.deepEqual([c.limit,c.reserved,c.spent,c.available],[1_000_000,reserved,spent,available])
  }
  await balance(72_000,0,928_000)
  const draft=await act(leader,'plan',{...form,people:25,trips:1})
  assert.match(draft.label,/未调用模型/)
  assert.equal(draft.total,170_000)
  const [insurance,bus]=draft.lines.map(({category,unit,quantity,price,amount})=>
    ({category,unit,quantity,unitPrice:price,amount}))
  assert.deepEqual([insurance.amount,bus.amount],[50_000,120_000])
  const high={...insurance,unitPrice:35_300,amount:882_500}
  const blocked=await act(leader,'submit',{...form,lines:[high,bus]},409)
  assert.match(blocked.error,/预算超额.*745/)
  await balance(72_000,0,928_000)
  const {id}=await act(leader,'submit',{...form,plan:draft.text,lines:[insurance]})
  await balance(122_000,0,878_000)
  assert.equal((await act(admin,'review',{id,approve:true})).status,'报名中')
  await balance(122_000,0,878_000)
  assert.equal((await act(member,'signup',{id})).status,'已报名')
  const signed=await act(member,'attendance.sign',{kind:'activity',id})
  assert.equal(signed.record.id,id)
  assert.equal(signed.duplicate,false)
  assert.equal((await act(leader,'end',{id})).status,'待结算')
  assert.equal((await act(admin,'settle',{id,actual:30_000,coachAttended:false})).status,'已结算')
  await balance(72_000,30_000,898_000)
  const summary=await act(admin,'summary',{official:false})
  assert.match(summary.label,/未调用模型/)
  assert.equal(summary.sources.find(s=>s.title==='年度额度').value,'266,000 元')
  const paid=summary.sources.find(s=>s.title==='实付')
  assert.equal(paid.value,'300 元')
  assert.ok(paid.source.includes(id))
})
