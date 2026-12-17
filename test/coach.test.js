'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {once}=require('node:events')
const {openStore}=require('../store')
const {perform}=require('../actions')
const coach=require('../coach')
const {accept}=require('../ws')
for(const k of ['MODEL','CALL'])for(const x of ['URL','NAME','KEY'])delete process.env['YL_'+k+'_'+x]
const base={age:52,level:'刚学',times:2,discomfort:[]}

test('时长由规则定：基础、年龄、不适都会减量，缺项不给计划',()=>{
  const p=x=>coach.plan({...base,...x})
  assert.equal(coach.plan({age:52}),null)
  assert.deepEqual([p().minutes,p().times,p().weekly],[40,2,80])
  assert.deepEqual(p().extra,{sport:'游泳',minutes:70})
  assert.equal(p({level:'能对拉'}).minutes,60)
  assert.equal(p({level:'常打比赛',age:72}).minutes,40)
  assert.equal(p({level:'常打比赛',age:65}).minutes,60)
  assert.equal(p({level:'能对拉',discomfort:['膝盖']}).minutes,30)
  assert.equal(p({times:6}).times,3)
  assert.equal(p({discomfort:['肩膀']}).extra.sport,'快走')
  const heart=p({level:'常打比赛',discomfort:['心脏或血压','膝盖']})
  assert.ok(heart.consult&&heart.sport==='散步'&&heart.minutes===20)
  for(const age of [10,30,60,80])for(const level of coach.levels)for(const discomfort of [[],['膝盖'],['心脏或血压']]){
    const r=p({age,level,discomfort})
    assert.equal(r.parts.reduce((n,[,m])=>n+m,0),r.minutes)
    assert.ok(r.parts.every(([,m])=>m>0))
  }
})
test('档案只收认得的内容，分次补齐，本人可删，恢复样本时清空',async t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(action,x={},role='M001')=>perform(s,{role,action,...x})
  let r=await act('coach.save',{profile:{age:52,level:'高手',times:99,note:'<b>',discomfort:['膝盖有点疼','没有']}})
  assert.deepEqual(r.profile,{age:52,discomfort:['膝盖']})
  assert.deepEqual(r.missing,['打过没有','一周能练几次'])
  r=await act('coach.save',{profile:{level:'刚学',times:2}})
  assert.equal(r.plan.minutes,30)
  assert.deepEqual((await act('coach.home',{},'M002')).profile,{})
  await assert.rejects(async()=>act('coach.home',{},'M004'),{status:403})
  await act('coach.forget')
  assert.deepEqual((await act('coach.home')).profile,{})
  await act('coach.save',{profile:base})
  s.transaction(s.reset)
  assert.deepEqual((await act('coach.home')).profile,{})
})
test('看动作：四项固定，看不清就不给结论',async t=>{
  const s=openStore(':memory:')
  process.env.YL_MODEL_URL='http://127.0.0.1/mock';process.env.YL_MODEL_NAME='test-double'
  t.after(()=>{s.db.close();delete process.env.YL_MODEL_URL;delete process.env.YL_MODEL_NAME})
  const image='data:image/jpeg;base64,'+Buffer.concat([Buffer.from('ffd8ffc00011080010001003011100021101031100','hex'),Buffer.alloc(120,1),Buffer.from('ffd9','hex')]).toString('base64')
  const replies=[{网球:true,动作:'正手',触球时球在:'躯干后方',检查:[{项:'击球点',状态:'改',说明:'球到身后才打'},{项:'乱写',状态:'好'}],先改:'早点转身',练法:'对墙练'},{网球:true,检查:[{项:'击球点',状态:'好'}],先改:'编的建议',练法:'编的'}]
  t.mock.method(global,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify(replies.shift())}}]}))
  const a=await perform(s,{role:'M001',action:'coach.swing',image})
  assert.equal(a.rows.length,4)
  assert.deepEqual(a.rows[2],{name:'击球点',state:'改',note:'球到身后才打'})
  assert.equal(a.fix,'早点转身')
  const b=await perform(s,{role:'M001',action:'coach.swing',image})
  assert.equal(b.fix,'')
})
// 用同一套 ws 代码假扮云端，走完整通话。
test('通话：转发声音，工具存档案和查活动，不会自己报名，别的站点连不上',async t=>{
  const heard=[];let cloud
  const fake=http.createServer()
  fake.on('upgrade',(req,socket)=>{
    assert.equal(req.headers.authorization,'Bearer k')
    const ws=cloud=accept(req,socket)
    ws.on('message',x=>{const m=JSON.parse(x);heard.push(m);if(m.type==='session.update')ws.send(JSON.stringify({type:'session.updated'}))})
  })
  fake.listen(0,'127.0.0.1');await once(fake,'listening')
  Object.assign(process.env,{YL_CALL_URL:'ws://127.0.0.1:'+fake.address().port,YL_CALL_NAME:'x',YL_CALL_KEY:'k'})
  const server=require('../server').createApp({dbPath:':memory:'})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const host='127.0.0.1:'+server.address().port
  t.after(async()=>{for(const k of ['URL','NAME','KEY'])delete process.env['YL_CALL_'+k];server.close();fake.close()})
  const bad=new WebSocket('ws://'+host+'/api/coach-call?role=M001',{headers:{Origin:'http://evil.test'}})
  await new Promise(r=>{bad.onerror=r;bad.onclose=r})
  assert.equal(cloud,undefined)
  const page=new WebSocket('ws://'+host+'/api/coach-call?role=M001',{headers:{Origin:'http://'+host}}),got=[]
  page.binaryType='arraybuffer'
  page.onmessage=e=>got.push(typeof e.data==='string'?JSON.parse(e.data):Buffer.from(e.data))
  const until=async f=>{for(let i=0;i<200;i++){const x=f();if(x)return x;await new Promise(r=>setTimeout(r,10))}assert.fail('等不到：'+f)}
  await until(()=>got.find(m=>m.t==='ready'))
  assert.doesNotMatch(JSON.stringify(heard[0]),/张三|M001/)
  page.send(new Int16Array([1,2,3]).buffer)
  assert.equal((await until(()=>heard.find(m=>m.type==='input_audio_buffer.append'))).audio,Buffer.from(new Int16Array([1,2,3]).buffer).toString('base64'))
  const big=Buffer.alloc(70000,7)
  cloud.send(JSON.stringify({type:'response.audio.delta',delta:big.toString('base64')}))
  assert.ok((await until(()=>got.find(Buffer.isBuffer))).equals(big))
  const use=(name,args)=>{cloud.send(JSON.stringify({type:'response.function_call_arguments.done',call_id:name,name,arguments:JSON.stringify(args)}));cloud.send(JSON.stringify({type:'response.done'}))}
  const result=async name=>JSON.parse((await until(()=>heard.find(m=>m.item?.call_id===name))).item.output)
  use('save_profile',{age:52,level:'刚学',times:2,discomfort:['膝盖']})
  assert.match((await result('save_profile')).计划,/网球，每次 30 分钟，一周 2 次/)
  assert.ok(got.find(m=>m.card==='plan').plan)
  use('find_activity',{text:'我想报名唱歌'})
  await result('find_activity')
  const state=await (await fetch('http://'+host+'/api/state?role=M001')).json()
  const shown=got.find(m=>m.card==='activity')
  // 记账：第一句带用量，第二句没给用量按两分钱记。超过上限就挂断，当天不再接通。
  cloud.send(JSON.stringify({type:'response.done',response:{usage:{input_tokens_details:{text_tokens:1000,audio_tokens:200},output_tokens_details:{text_tokens:20,audio_tokens:64}}}}))
  const home=()=>fetch('http://'+host+'/api/act',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'M002',action:'coach.home'})}).then(r=>r.json())
  let money
  for(let i=0;i<50&&!(money=(await home()).call).spent;i++);
  assert.deepEqual([money.on,money.limit],[true,3])
  assert.equal(money.spent,Math.round((.04+.003+.006+.0006+.0064)*1000)/1000)
  process.env.YL_CALL_BUDGET='0.06'
  t.after(()=>delete process.env.YL_CALL_BUDGET)
  cloud.send(JSON.stringify({type:'response.done'}))
  assert.match((await until(()=>got.find(m=>m.t==='end'))).reason,/额度用完/)
  assert.equal((await home()).call.on,false)
  const late=new WebSocket('ws://'+host+'/api/coach-call?role=M001',{headers:{Origin:'http://'+host}})
  assert.equal(await new Promise(r=>{late.onopen=()=>r('通了');late.onerror=()=>r('没通')}),'没通')
  if(shown.options.length)assert.ok(state.showcase.every(e=>!e.signups.some(x=>x.id==='M001')))
  page.close()
})
