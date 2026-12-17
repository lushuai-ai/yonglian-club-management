'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {randomUUID,createHash}=require('node:crypto')
const {once}=require('node:events')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {unlinkSync}=require('node:fs')
const {createSandbox}=require('../tools/venue-sandbox')
const {openStore}=require('../store')
const {perform}=require('../actions')
const date='2096-02-29'
const token='local-test-only'
const auth={Authorization:'Bearer '+token}
const orderInput=({slotId,quote})=>({date,requestId:randomUUID(),slotId,quote})
function setup(t,db=':memory:'){
  for(const key of ['YL_VENUE_URL','YL_VENUE_TOKEN']){
    const before=process.env[key]
    delete process.env[key]
    t.after(()=>{if(before==null)delete process.env[key];else process.env[key]=before})
  }
  const s=openStore(db)
  t.after(()=>{if(s.db.isOpen)s.db.close()})
  // 已移除的身份在进入异步场馆接口前同步拒绝，统一用 rejects 验证两条路径。
  const act=async(op,input={},principal)=>perform(s,{role:'M002',action:'venue.'+op,...input},principal)
  const read=(input={},principal)=>act('read',{date,...input},principal)
  return {s,act,read}
}
async function sandbox(t){
  const server=createSandbox()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.close();server.closeAllConnections();await once(server,'close')})
  const root='http://127.0.0.1:'+server.address().port
  process.env.YL_VENUE_URL=root
  process.env.YL_VENUE_TOKEN=token
  return root
}
test('手工核对不发外部请求，仅本机 HTTP 或 HTTPS 可用，失联与异常数据均禁订',async t=>{
  const {act,read}=setup(t)
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')})
  await act('update',{role:'M004',date,sport:'篮球',rows:[
    {court:'旧记录',start:'10:00',end:'11:00',status:'可约',remaining:1}
  ]})
  const manual=await read()
  assert.equal(manual.source,'manual')
  assert.equal(manual.canBook,false)
  assert.equal(manual.records.length,1)
  assert.deepEqual((await read({role:'M004'})).records,manual.records)
  for(const role of ['M001','M003'])await assert.rejects(read({role}),{status:403})
  await assert.rejects(act('book',orderInput(manual.records[0])),{status:403})
  await assert.rejects(read({date:'2096-02-31'}),{status:400})
  process.env.YL_VENUE_TOKEN=token
  for(const base of ['','http://venue.invalid','https://a:b@venue.invalid','https://venue.invalid/?key=z']){
    process.env.YL_VENUE_URL=base
    assert.equal((await read()).source,'offline')
  }
  assert.equal(mock.mock.callCount(),0)
  process.env.YL_VENUE_URL='https://venue.invalid'
  for(const result of [null,{date,slots:[],asOf:'2000-01-01T00:00:00Z'},
    {date,asOf:new Date().toISOString(),slots:[{court:'<invalid>'}]}]){
    if(result)mock.mock.mockImplementation(async()=>Response.json(result))
    const fallback=await read()
    assert.equal(fallback.source,'offline')
    assert.equal(fallback.canBook,false)
    assert.deepEqual(fallback.records,manual.records)
    assert.ok(!JSON.stringify(fallback).includes(token))
  }
})
test('其他渠道先订最后一个名额，本端只能重新选场，取消释放后旧报价仍作废',async t=>{
  const {act,read}=setup(t)
  const base=await sandbox(t)
  const data=await read()
  assert.equal(data.source,'sandbox')
  assert.equal(data.canBook,true)
  const attempt=orderInput(data.records[0])
  const outside={requestId:randomUUID(),memberRef:'other-channel',date,
    slotId:attempt.slotId,priceFen:2000,quantity:1,version:'v1'}
  const res=await fetch(base+'/orders',{method:'POST',body:JSON.stringify(outside),
    headers:{...auth,'Content-Type':'application/json','Idempotency-Key':outside.requestId}})
  assert.equal((await res.json()).status,'已确认')
  assert.equal((await read()).records[0].remaining,0)
  await assert.rejects(act('book',attempt),{status:409})
  for(let i=0;i<2;i++){
    const cancelled=await fetch(base+'/orders/'+outside.requestId,{method:'DELETE',headers:auth})
    assert.equal((await cancelled.json()).status,'已取消')
  }
  assert.equal((await read()).records[0].remaining,1)
  await assert.rejects(act('book',attempt),{status:409})
  assert.deepEqual(await act('orders'),{orders:[]})
})
test('双窗口下单仅成功一次，查单、订单隔离、场馆端取消和重新预约',async t=>{
  const {s,act,read}=setup(t)
  const base=await sandbox(t)
  const slots=(await read()).records
  const first=orderInput(slots[0])
  await assert.rejects(act('check',{requestId:randomUUID()}),{status:404})
  const data=await read({role:'M004'})
  assert.equal(data.canBook,false)
  assert.ok(data.records.every(r=>!r.quote))
  for(const role of ['M001','M003','M004']){
    if(role!=='M004')await assert.rejects(read({role}),{status:403})
    for(const op of ['book','orders','check'])await assert.rejects(act(op,{role,...first}),{status:403})
  }
  await assert.rejects(act('book',{...first,slotId:slots[1].slotId}),{status:409})
  const race=await Promise.allSettled([act('book',first),act('book',orderInput(slots[0]))])
  assert.equal(race.filter(r=>r.status==='rejected'&&r.reason.status===409).length,1)
  const {order}=race.find(r=>r.status==='fulfilled').value
  assert.equal(order.status,'已确认')
  assert.ok(order.reference)
  assert.deepEqual(await act('book',{...first,requestId:order.requestId}),{order})
  await assert.rejects(act('book',{...orderInput(slots[1]),requestId:order.requestId}),{status:409})
  const visible=await act('orders')
  assert.deepEqual(visible,{orders:[order]})
  assert.doesNotMatch(JSON.stringify(visible),/local-test-only|sandbox-M00[12]|owner|memberRef/)
  s.transaction(s.reset)
  assert.deepEqual(await act('orders'),visible)
  const record=await fetch(base+'/orders/'+order.requestId,{headers:auth})
  const saved=await record.json()
  assert.equal(saved.reference,order.reference)
  assert.equal(saved.memberRef,'sandbox-M002')
  assert.equal((await read()).records[0].remaining,0)
  await fetch(base+'/orders/'+order.requestId,{method:'DELETE',headers:auth})
  assert.equal((await act('check',{requestId:order.requestId})).order.status,'已取消')
  const released=(await read()).records[0]
  assert.equal(released.remaining,1)
  assert.equal((await act('book',orderInput(released))).order.status,'已确认')
})
test('负责人沙箱不能读取、查单或接管旧会员回执',async t=>{
  const {act,read,s}=setup(t)
  const base=await sandbox(t)
  const slot=(await read()).records[0]
  const order=orderInput(slot)
  const owner=createHash('sha256').update(JSON.stringify([base,'sandbox-M001'])).digest('hex')
  s.run(`INSERT INTO venue_orders(requestId,owner,source,slotId,date,sport,court,start,end,priceFen,reference,status,updatedAt)
    VALUES(?,?,'sandbox',?,?,?,?,?,?,2000,'legacy','已确认','2026-12-01 00:00:00')`,
    order.requestId,owner,slot.slotId,date,slot.sport,slot.court,slot.start,slot.end)
  const remote=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected request')})
  assert.deepEqual(await act('orders'),{orders:[]})
  await assert.rejects(act('check',order),{status:404})
  await assert.rejects(act('book',order),{status:409})
  for(const role of ['M001','M003']){
    await assert.rejects(read({role}),{status:403})
    await assert.rejects(act('book',{role,...order}),{status:403})
  }
  assert.equal(remote.mock.callCount(),0)
  assert.equal(s.one('SELECT status FROM venue_orders WHERE owner=? AND requestId=?',owner,order.requestId).status,'已确认')
})
test('本端核价后另一渠道先占位，场馆的原子拒单显示未成功且可查',async t=>{
  const {act,read}=setup(t)
  const base=await sandbox(t)
  const attempt=orderInput((await read()).records[0])
  const fetchOriginal=globalThis.fetch
  let other
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(opts.method==='POST'){
      const outside={...JSON.parse(opts.body),requestId:randomUUID(),memberRef:'other-channel'}
      other=await fetchOriginal(base+'/orders',{method:'POST',body:JSON.stringify(outside),
        headers:{...auth,'Content-Type':'application/json','Idempotency-Key':outside.requestId}})
      other=await other.json()
    }
    return fetchOriginal(url,opts)
  })
  const {order}=await act('book',attempt)
  assert.equal(other.status,'已确认')
  assert.equal(order.status,'未成功')
  assert.equal(order.reference,'')
  assert.equal((await act('check',attempt)).order.status,'未成功')
  assert.equal((await read()).records[0].remaining,0)
})
test('场馆完成占位后响应丢失，重启保留待确认订单，按原编号查单且不会重发',async t=>{
  const file=join(tmpdir(),randomUUID()+'.sqlite')
  const {s,act,read}=setup(t,file)
  let reopened
  t.after(()=>{
    if(reopened?.db.isOpen)reopened.db.close()
    if(s.db.isOpen)s.db.close()
    unlinkSync(file)
  })
  await sandbox(t)
  const fetchOriginal=globalThis.fetch
  let posts=0
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    const response=await fetchOriginal(url,opts)
    if(opts.method==='POST'){
      posts++
      await response.json()
      throw Error('connection closed')
    }
    return response
  })
  const attempt=orderInput((await read()).records[1])
  const pending=await act('book',attempt)
  assert.equal(pending.order.status,'待确认')
  assert.equal(pending.order.reference,'')
  s.db.close()
  reopened=openStore(file)
  const req={role:'M002',action:'venue.book',...attempt}
  assert.deepEqual(await perform(reopened,req),pending)
  await assert.rejects(perform(reopened,{...req,requestId:randomUUID()}),{status:409})
  const receipt=await perform(reopened,{role:'M002',action:'venue.check',requestId:attempt.requestId})
  assert.equal(receipt.order.status,'已确认')
  assert.equal(posts,1)
})
test('HTTPS 下演示角色或伪造身份不能下单，按受信任身份隔离，错误回执不确认',async t=>{
  const {act,read}=setup(t)
  process.env.YL_VENUE_URL='https://venue.invalid/api/'
  process.env.YL_VENUE_TOKEN=token
  const slot={id:'court:1',sport:'篮球',court:'主场',start:'09:00',end:'10:00',
    remaining:1,priceFen:4500,status:'可约',version:'1'}
  let result,posted
  // Never call a live service. All HTTPS responses are constructed here.
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.endsWith('/slots?date='+date))return Response.json({date,asOf:new Date().toISOString(),slots:[slot]})
    if(opts.method==='POST'){
      posted=JSON.parse(opts.body)
      return Response.json({...posted,memberRef:'wrong',status:'已确认',reference:'INVALID'})
    }
    return Response.json(result)
  })
  const trusted={authorizedVenueMember:'venue-member-a'}
  const other={authorizedVenueMember:'venue-member-b'}
  const anon=await read(trusted)
  assert.equal(anon.source,'live')
  assert.equal(anon.canBook,false)
  const attempt=orderInput((await read({},trusted)).records[0])
  for(const role of ['M001','M003','M004']){
    await assert.rejects(act('book',{role,...attempt},trusted),{status:403})
    await assert.rejects(act('orders',{role},trusted),{status:403})
  }
  await assert.rejects(act('book',{...attempt,...trusted}),{status:403})
  await assert.rejects(act('book',attempt,other),{status:409})
  assert.equal(posted,undefined)
  const pending=await act('book',{...attempt,memberRef:'spoof',quantity:5,priceFen:0},trusted)
  assert.equal(pending.order.status,'待确认')
  assert.equal(posted.memberRef,trusted.authorizedVenueMember)
  assert.equal(posted.quantity,1)
  assert.equal(posted.priceFen,slot.priceFen)
  assert.deepEqual(await act('orders',{},other),{orders:[]})
  await assert.rejects(act('check',attempt,other),{status:404})
  result={...posted,status:'已确认',reference:''}
  await assert.rejects(act('check',attempt,trusted),{status:502})
  result={...posted,status:'待支付',reference:'VENUE-001'}
  assert.equal((await act('check',attempt,trusted)).order.status,'待支付')
  result.status='已确认'
  assert.equal((await act('check',attempt,trusted)).order.status,'已确认')
  result.status='待确认'
  assert.equal((await act('check',attempt,trusted)).order.status,'已确认')
})
