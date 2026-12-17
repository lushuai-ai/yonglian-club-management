'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {plan,summary}=require('../drafts')

const form={name:'群众合唱大赛',purpose:'检验排练成果',people:25,trips:1}
const local='本地模板示例，未调用模型'
const generated={prep:'请领队确认节目单和伴奏版本。',site:'赛前组织合唱团员热声。',follow:'赛后收集反馈并复盘。'}
function setup(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  return snapshot(s)
}
// Only simulate replies. The tests cannot reach a configured model provider.
test('本地汇报中每个数值均有出处，缺少正式记录时标为未填',async t=>{
  const data=setup(t)
  delete process.env.YL_MODEL_URL
  const report=await summary(data,true)
  assert.equal(report.label,local)
  assert.match(report.text,/未填〔会员〕/)
  assert.match(report.text,/未填〔实付〕/)
  assert.ok(report.sources.every(s=>report.text.includes(s.value+'〔'+s.title+'〕')))
  assert.doesNotMatch(report.sources.reduce((r,s)=>r.replace(s.value+'〔'+s.title+'〕',''),report.text),/\d/)
})

test('接口超时、错误格式和含错误金额的回答都回退至本地模板',async t=>{
  const data=setup(t)
  process.env.YL_MODEL_URL='http://127.0.0.1/mock'
  process.env.YL_MODEL_NAME='test-double'
  const responses=[new Error('timeout'),'not-json',JSON.stringify({...generated,prep:'预算金额为12345元'})]
  t.mock.method(global,'fetch',async()=>{
    const reply=responses.shift()
    if(reply instanceof Error)throw reply
    return Response.json({choices:[{message:{content:reply}}]})
  })
  for(let i=0;i<3;i++){
    const result=await plan(data,form)
    assert.equal(result.label,'模型未返回合格结果，已使用本地模板')
    assert.equal(result.total,170000)
    assert.ok(!result.text.includes('12345'))
  }
  assert.equal(responses.length,0)
})
test('模拟接口只返回文案，不会覆盖模拟报价、账目或来源数字',async t=>{
  const data=setup(t)
  const orig=structuredClone(data.stats)
  process.env.YL_MODEL_URL='http://127.0.0.1/mock'
  process.env.YL_MODEL_NAME='test-double'
  const replies=[{...generated,total:1},{intro:'本期汇总文体中心运行情况。',next:'完善活动记录与费率核验。',spent:777}]
  t.mock.method(global,'fetch',async(_,opts)=>{
    assert.doesNotMatch(opts.body,/张三|M001|13812345678|test@example.org/)
    return Response.json({choices:[{message:{content:JSON.stringify(replies.shift())}}]})
  })
  const result=await plan(data,{...form,purpose:'展示排练成果，13812345678 test@example.org'})
  assert.ok(result.text.includes(generated.site))
  assert.equal(result.total,170000)
  const report=await summary(data,false)
  assert.ok(report.text.includes('完善活动记录与费率核验'))
  assert.ok(report.text.includes('0 元〔实付〕'))
  assert.deepEqual(data.stats,orig)
})
