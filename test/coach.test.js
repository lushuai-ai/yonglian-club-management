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

test('旧的个人情况表会被清掉，只有会员和负责人能用',async t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  s.db.exec('CREATE TABLE coach_profile(person TEXT)')
  coach.init(s)
  assert.equal(s.one("SELECT count(*) n FROM sqlite_master WHERE name='coach_profile'").n,0)
  for(const role of ['M001','M002'])assert.equal((await perform(s,{role,action:'coach.home'})).call.on,false)
  for(const role of ['M003','M004'])await assert.rejects(async()=>perform(s,{role,action:'coach.home'}),{status:403})
  for(const action of ['coach.save','coach.forget'])await assert.rejects(async()=>perform(s,{role:'M001',action}),{status:403})
  assert.match(coach.persona(),/不安排练习计划.*不要给数字/)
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
test('通话：转发声音，用工具查活动，不会自己报名，别的站点连不上',async t=>{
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
  use('find_activity',{text:'我想报名唱歌'})
  assert.ok((await result('find_activity')).结果)
  assert.deepEqual(heard[0].session.tools.map(x=>x.name),['find_activity'])
  const state=await (await fetch('http://'+host+'/api/state?role=M001')).json()
  const shown=got.find(m=>m.card==='activity')
  // 记账：第一句带用量，第二句没给用量按两分钱记。超过上限就挂断，当天不再接通。
  cloud.send(JSON.stringify({type:'response.done',response:{usage:{input_tokens_details:{text_tokens:1000,audio_tokens:200},output_tokens_details:{text_tokens:20,audio_tokens:64}}}}))
  const home=()=>fetch('http://'+host+'/api/act',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'M002',action:'coach.home'})}).then(r=>r.json())
  let money
  for(let i=0;i<50&&!(money=(await home()).call).spent;i++);
  assert.deepEqual([money.on,money.limit],[true,3])
  assert.equal(money.spent,Math.round((.02+.003+.006+.0006+.0064)*1000)/1000)
  process.env.YL_CALL_BUDGET='0.05'
  t.after(()=>delete process.env.YL_CALL_BUDGET)
  cloud.send(JSON.stringify({type:'response.done'}))
  assert.match((await until(()=>got.find(m=>m.t==='end'))).reason,/额度用完/)
  assert.equal((await home()).call.on,false)
  const late=new WebSocket('ws://'+host+'/api/coach-call?role=M001',{headers:{Origin:'http://'+host}})
  assert.equal(await new Promise(r=>{late.onopen=()=>r('通了');late.onerror=()=>r('没通')}),'没通')
  if(shown.options.length)assert.ok(state.showcase.every(e=>!e.signups.some(x=>x.id==='M001')))
  page.close()
})
test('报时间用口语，半点和分钟都不丢',()=>{
  const {spoken}=require('../coach-call')
  for(const [a,b] of [['18:30','晚上六点半'],['07:00','上午七点'],['12:05','中午十二点零五分'],['14:45','下午两点四十五分'],['10:20','上午十点二十分'],['21:00','晚上九点']])assert.equal(spoken('周五 '+a+'，开始'),'周五 '+b+'，开始')
})
test('四身衣服各有一个声音，乱写的用默认的',()=>{
  const ids=['tennis','badminton','pingpong','basketball']
  assert.equal(new Set(ids.map(coach.voice)).size,4)
  for(const s of [null,'constructor','<b>'])assert.equal(coach.voice(s),coach.voice('tennis'))
})
