'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {understand,days}=require('../voice')
const today='2026-12-17',member='M001'
for(const kind of ['MODEL','VOICE','SPEAK'])for(const k of ['URL','NAME','KEY'])delete process.env['YL_'+kind+'_'+k]

function setup(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  // 固定时钟，体验场过期后用例仍然有效。
  t.mock.timers.enable({apis:['Date'],now:Date.parse(today+'T02:00:00Z')})
  return {s,say:text=>understand(s,text,member),act:(action,data={})=>perform(s,{role:member,action,...data})}
}
const ids=r=>r.options.map(o=>o.id)

test('口语日期换算',()=>{
  for(const [text,expected] of [['今晚',['2026-12-17']],['后天',['2026-12-19']],['大后天',['2026-12-20']],['周六',['2026-12-19']],['星期天',['2026-12-20']],
    ['下周五',['2026-12-25']],['周末',['2026-12-19','2026-12-20']],['十二月二十五号',['2026-12-25']],['12月25日',['2026-12-25']],['22号',['2026-12-22']],['二十二号',['2026-12-22']],['想唱歌',null]])
    assert.deepEqual(days(text,today),expected,text)
})
test('说一句话找到活动，只查不改，确认后走原有报名',async t=>{
  const {s,say,act}=setup(t)
  const before=s.revision()
  const r=await say('我想去唱歌。')
  assert.equal(r.intent,'signup')
  assert.deepEqual(ids(r),['TRY-12'])
  assert.match(r.say,/12月25日周五 18:30，合唱体验公开课.*要报名吗/)
  assert.equal(s.revision(),before)
  assert.equal(act('signup',{id:ids(r)[0]}).status,'已报名')
  assert.match((await say('我想去唱歌')).say,/已经报过/)
  assert.match((await say('我报了什么活动')).say,/1 场.*合唱体验公开课/)
  const off=await say('唱歌那个我去不了了')
  assert.equal(off.intent,'cancel')
  assert.deepEqual(ids(off),['TRY-12'])
})
test('满额提示候补，时间对不上会说明，多场让会员选',async t=>{
  const {say}=setup(t)
  assert.match((await say('周六下午想跳舞')).say,/名额满了，要排候补吗/)
  const wrong=await say('周六想唱歌')
  assert.match(wrong.say,/你说的时间没有这个活动/)
  assert.deepEqual(ids(wrong),['TRY-12'])
  const many=await say('22号晚上有什么活动')
  assert.deepEqual(ids(many),['TRY-ART'])
  const all=await say('最近有什么活动')
  assert.equal(all.options.length,3)
  assert.equal(all.intent,'signup')
})
test('没加入的俱乐部、没报名的取消、听不懂的话都不给确认按钮',async t=>{
  const {say}=setup(t)
  assert.match((await say('我想打篮球')).say,/还没加入篮球俱乐部/)
  assert.equal((await say('取消报名')).intent,'info')
  assert.equal((await say('帮我倒杯水')).intent,'none')
  assert.equal((await say('好的')).intent,'yes')
  assert.equal((await say('算了')).intent,'no')
})
test('模型只能从名单里选，乱给编号或要取消没报的活动都不算',async t=>{
  const {say}=setup(t)
  process.env.YL_MODEL_URL='http://127.0.0.1/mock';process.env.YL_MODEL_NAME='test-double'
  t.after(()=>{delete process.env.YL_MODEL_URL;delete process.env.YL_MODEL_NAME})
  const replies=['{"intent":"signup","ids":["TRY-ART"]}','{"intent":"signup","ids":["TRY-BASKETBALL"]}','{"intent":"cancel","ids":["TRY-ART"]}','不是 JSON']
  t.mock.method(global,'fetch',async(_,opts)=>{
    assert.doesNotMatch(opts.body,/张三|M001|13812345678/)
    return Response.json({choices:[{message:{content:replies.shift()}}]})
  })
  const odd='过年想给家里门上弄点喜庆的，13812345678'
  assert.deepEqual(ids(await say(odd)),['TRY-ART'])
  for(let i=0;i<3;i++)assert.equal((await say(odd)).intent,'none')
})
test('录音走识别接口，未配置、格式不对、接口出错都有说法，其他角色不能用',async t=>{
  const {s,act}=setup(t)
  const audio='data:audio/wav;base64,UklGRg=='
  await assert.rejects(act('voice.hear',{audio}),/可以先打字/)
  process.env.YL_VOICE_URL='http://127.0.0.1/mock';process.env.YL_VOICE_NAME='test-double'
  t.after(()=>{delete process.env.YL_VOICE_URL;delete process.env.YL_VOICE_NAME})
  let ok=true
  t.mock.method(global,'fetch',async(_,opts)=>{
    const body=JSON.parse(opts.body)
    assert.equal(body.audio_data,audio)
    assert.equal(body.metadata.sample_rate,'16000')
    return ok?Response.json({output:{output:{sentence:{text:'我想学游泳。'}}}}):new Response('',{status:500})
  })
  const r=await act('voice.hear',{audio})
  assert.equal(r.text,'我想学游泳。')
  assert.deepEqual(ids(r),['TRY-SWIM'])
  ok=false
  await assert.rejects(act('voice.hear',{audio}),/暂时不可用/)
  await assert.rejects(act('voice.hear',{audio:'data:text/html;base64,AAAA'}),/录音无效/)
  await assert.rejects(perform(s,{role:'M002',action:'voice.read',text:'唱歌'}),{status:403})
})
test('朗读逐段转发，去掉文件头，接口不通时交给页面兜底',async t=>{
  const {act}=setup(t)
  assert.deepEqual(await act('voice.speak',{text:'报好了'}),{audio:null})
  process.env.YL_SPEAK_URL='http://127.0.0.1/mock';process.env.YL_SPEAK_NAME='test-double'
  t.after(()=>{delete process.env.YL_SPEAK_URL;delete process.env.YL_SPEAK_NAME})
  const line=b=>'data:'+JSON.stringify({output:{audio:{data:b.toString('base64')}}})+'\n\n'
  const all=line(Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(40),Buffer.from([1,2])]))+line(Buffer.from([3,4]))+line(Buffer.alloc(0))
  let ok=true
  t.mock.method(global,'fetch',async()=>ok?new Response(new Blob([all.slice(0,70),all.slice(70)]).stream()):new Response('',{status:500}))
  const heard=[]
  for await(const b of (await act('voice.speak',{text:'报好了'})).pcm)heard.push(...b)
  assert.deepEqual(heard,[1,2,3,4])
  ok=false
  assert.deepEqual(await act('voice.speak',{text:'报好了'}),{audio:null})
})
