'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {once}=require('node:events')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

const profile={height:170,weight:60,age:25,gender:'女'}
const tennis={key:'event:TRY-TENNIS',reason:'你想练习配合，双打轮换可以认识不同搭档。'}
const answer={reply:'建议先参加一场双打交流。',picks:[tennis]}

async function fixture(t){
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-17T09:00:00+08:00')})
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,fields={})=>perform(s,{role,action,...fields})
  // Never use a provider configured in the environment of the test runner.
  await act('M004','model.clear',{type:'text'})
  const save=()=>act('M001','coach.profile.save',{profile})
  const ask=async fields=>act('M001','coach.ask',{question:'想练习双打配合',history:[],external:true,...fields})
  return {s,act,save,ask}
}

async function mockProvider(t,act,replies){
  const requests=[]
  const server=http.createServer(async(req,res)=>{
    let raw=''
    req.setEncoding('utf8')
    for await(const chunk of req)raw+=chunk
    requests.push({body:JSON.parse(raw),authorization:req.headers.authorization})
    const reply=replies.shift()
    res.writeHead(200,{'Content-Type':'application/json'})
    const content=typeof reply==='string'?reply:JSON.stringify(reply)
    res.end(JSON.stringify({choices:[{message:{role:'assistant',content}}]}))
  })
  server.listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await once(server,'listening')
  await act('M004','model.configure',{type:'text',url:'http://127.0.0.1:'+server.address().port+'/v1/chat/completions',
    name:'coach-test',key:'mock-private-key'})
  return requests
}

test('AI 教练按当前会员读取个人资料，无资料或非会员不能发送咨询',async t=>{
  const {s,act,ask,save}=await fixture(t)
  const requests=await mockProvider(t,act,[])
  await assert.rejects(ask(),/资料|身高|个人信息/)
  await save()
  assert.deepEqual(snapshot(s,'M001').coachProfile,profile)
  assert.ok(!snapshot(s,'M001','M026').coachProfile)
  await assert.rejects(ask({demoMember:'M026'}),/资料|身高|个人信息/)
  for(const role of ['M002','M004']){
    assert.ok(!snapshot(s,role).coachProfile)
    await assert.rejects(ask({role}),{status:403})
  }
  assert.equal(requests.length,0)
})

test('未配置模型或本次未明确同意外发时，仅返回本地排期',async t=>{
  const {act,ask,save}=await fixture(t)
  await save()
  const plan=await ask()
  assert.equal(plan.source,'local')
  assert.ok(plan.picks.some(item=>item.key===tennis.key))
  const requests=await mockProvider(t,act,[])
  for(const external of [false,undefined]){
    assert.equal((await ask({external})).source,'local')
  }
  assert.equal(requests.length,0)
})

test('模型仅收到必要资料、对话与可见排期，推荐理由关联真实场次并排除虚构或重复项',async t=>{
  const {s,act,ask,save}=await fixture(t)
  await save()
  const requests=await mockProvider(t,act,[{...answer,picks:[
    {...tennis,title:'虚构的比赛',date:'2099-01-01'},tennis,
    {key:'event:UNKNOWN',reason:'不存在的课程'},
    {key:'event:TRY-TABLE',reason:'发球小课堂开放给其他俱乐部会员体验。'}
  ]}])
  const history=[{role:'user',content:'我想试试球类运动'},{role:'assistant',content:'希望练习哪方面？'}]
  const plan=await ask({history})
  assert.equal(requests.length,1)
  const {body,authorization}=requests[0]
  assert.equal(authorization,'Bearer mock-private-key')
  assert.equal(body.model,'coach-test')
  const raw=JSON.stringify(body.messages)
  for(const field of ['170','60','25','女','想练习双打配合','试试球类运动',tennis.key,'event:TRY-TABLE']){
    assert.ok(raw.includes(field),'模型缺少 '+field)
  }
  assert.doesNotMatch(raw,/张三|林晓|陈老师|周宁|M00\d|mock-private-key|base64,|data:image/)
  assert.equal(plan.source,'model')
  assert.equal(plan.reply,answer.reply)
  assert.deepEqual(plan.picks.map(item=>item.key).sort(),['event:TRY-TABLE',tennis.key])
  const pick=plan.picks.find(item=>item.key===tennis.key)
  assert.equal(pick.reason,tennis.reason)
  assert.equal(pick.title,'网球双打交流夜')
  assert.equal(pick.date,'2026-12-18')
  assert.equal(s.signups('TRY-TENNIS').some(r=>r.id==='M001'),false)
})

test('外部模型返回非 JSON 或全部场次均无效时回退本地，不展示错误数据',async t=>{
  const {act,ask,save}=await fixture(t)
  await save()
  const requests=await mockProvider(t,act,['not-json',{reply:'不可使用',picks:[{key:'training:9999',reason:'不存在'}]}])
  for(let i=0;i<2;i++){
    const plan=await ask()
    assert.equal(plan.source,'local')
    assert.ok(plan.picks.length)
    assert.doesNotMatch(JSON.stringify(plan),/training:9999|不可使用|not-json|mock-private-key/)
  }
  assert.equal(requests.length,2)
})

test('外部服务更换需再次确认，排除与本人已报名活动冲突的推荐',async t=>{
  const {s,act,ask,save}=await fixture(t)
  await save()
  const before=s.revision()
  const requests=await mockProvider(t,act,[{reply:'已为你保留报名时段。',picks:[
    tennis,{key:'event:TRY-BADMINTON',reason:'已经报名，留出这段时间。'}
  ]}])
  assert.notEqual(s.revision(),before)
  const provider=snapshot(s,'M001').coachProvider
  assert.match(provider,/^127\.0\.0\.1:/)
  assert.equal((await ask({provider:'previous.invalid'})).source,'local')
  await assert.rejects(ask({question:' '}),{status:400})
  assert.equal(requests.length,0)
  await act('M001','signup',{id:'TRY-BADMINTON',trial:true})
  const result=await ask({provider})
  // The model only suggested a duplicate and a clash, so use new local options.
  assert.equal(result.source,'local')
  assert.match(result.reply,/已报名.*羽毛球双打交流夜/)
  assert.equal(new Set(result.picks.map(p=>p.scope)).size,2)
  assert(!result.picks.some(p=>[tennis.key,'event:TRY-BADMINTON'].includes(p.key)))
  assert(!JSON.stringify(requests[0].body.messages).includes(tennis.key))
})

test('模型漏掉一类时按可见排期补足，个性化签到依据只在本机生成',async t=>{
  const {act,ask,save}=await fixture(t)
  await save()
  await act('M002','notify')
  t.mock.timers.setTime(Date.parse('2026-12-17T14:00:00+08:00'))
  await act('M001','roster.signup',{kind:'training',id:1})
  await act('M001','checkin',{sessionId:1})
  const requests=await mockProvider(t,act,[answer])
  const result=await ask({question:'推荐本队和跨队的活动'})
  assert.equal(result.source,'model')
  assert.match(result.reply,/参加过.*周四合唱排练/)
  assert.equal(new Set(result.picks.map(p=>p.scope)).size,2)
  assert.ok(result.picks.some(p=>p.key===tennis.key&&p.reason.includes(tennis.reason)))
  assert.ok(result.picks.some(p=>p.scope==='trial'&&p.reason.includes('周四合唱排练')))
  assert.doesNotMatch(JSON.stringify(requests[0].body),/周四合唱排练|M001|latitude|longitude/)
})
