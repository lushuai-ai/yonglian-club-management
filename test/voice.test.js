'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {understand,days}=require('../voice')
const today='2026-12-17',member='M001'
for(const k of ['URL','NAME','KEY'])delete process.env['YL_MODEL_'+k]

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
  assert.deepEqual(many.options.map(o=>[o.id,!!o.trial]),[['TRY-ART',false],['TRY-TABLE',true]])
  const all=await say('最近有什么活动')
  assert.equal(all.options.length,3)
  assert.equal(all.intent,'signup')
})
test('其他俱乐部的开放活动能找到，说明是体验，按体验报名后可以取消',async t=>{
  const {say,act}=setup(t)
  const r=await say('我想打篮球')
  assert.match(r.say,/你还没加入篮球俱乐部，可以先体验/)
  assert.equal(r.intent,'signup')
  assert.deepEqual(r.options.map(o=>[o.id,o.trial]),[['TRY-BASKETBALL',true]])
  assert.throws(()=>act('signup',{id:'TRY-BASKETBALL'}),{status:403})
  act('signup',{id:'TRY-BASKETBALL',trial:true})
  assert.match((await say('我报了什么活动')).say,/1 场.*周末三人篮球赛/)
  const off=await say('篮球不去了')
  assert.deepEqual([off.intent,ids(off)[0]],['cancel','TRY-BASKETBALL'])
  act('cancel',{id:'TRY-BASKETBALL'})
  assert.equal((await say('取消报名')).intent,'info')
})
test('没报名的取消、听不懂的话都不给确认按钮',async t=>{
  const {say}=setup(t)
  assert.equal((await say('取消报名')).intent,'info')
  assert.equal((await say('帮我倒杯水')).intent,'none')
  assert.equal((await say('好的')).intent,'yes')
  assert.equal((await say('算了')).intent,'no')
})
test('模型只能从名单里选，乱给编号或要取消没报的活动都不算',async t=>{
  const {say}=setup(t)
  process.env.YL_MODEL_URL='http://127.0.0.1/mock';process.env.YL_MODEL_NAME='test-double'
  t.after(()=>{delete process.env.YL_MODEL_URL;delete process.env.YL_MODEL_NAME})
  const replies=['{"intent":"signup","ids":["TRY-ART"]}','{"intent":"signup","ids":["TRY-NONE"]}','{"intent":"cancel","ids":["TRY-ART"]}','不是 JSON']
  t.mock.method(global,'fetch',async(_,opts)=>{
    assert.doesNotMatch(opts.body,/张三|M001|00000000000/)
    return Response.json({choices:[{message:{content:replies.shift()}}]})
  })
  const odd='过年想给家里门上弄点喜庆的，00000000000'
  assert.deepEqual(ids(await say(odd)),['TRY-ART'])
  for(let i=0;i<3;i++)assert.equal((await say(odd)).intent,'none')
})
test('只有会员能用，空话和太长的话不收',async t=>{
  const {s,act}=setup(t)
  await assert.rejects(async()=>perform(s,{role:'M002',action:'voice.read',text:'唱歌'}),{status:403})
  for(const text of ['',' ','长'.repeat(201),null])await assert.rejects(async()=>act('voice.read',{text}),{status:400})
})
