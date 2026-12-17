'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const today='2026-12-17'
for(const k of ['URL','NAME','KEY'])delete process.env['YL_MODEL_'+k]
// 最小的 16×16 JPEG 头加不同尾部，只用来过格式检查。
const jpeg=n=>'data:image/jpeg;base64,'+Buffer.concat([Buffer.from('ffd8ffc0001108001000100301110002110103110','hex'),Buffer.alloc(120,n),Buffer.from('ffd9','hex')]).toString('base64')
function setup(t){
  const s=openStore(':memory:')
  s.seed.role_assignment.find(r=>r.person_id==='M002').club_id='C06'
  t.after(()=>s.db.close())
  t.mock.timers.enable({apis:['Date'],now:Date.parse(today+'T02:00:00Z')})
  return {s,act:(action,data={},role='M002')=>perform(s,{role,action,...data})}
}
const form={image:jpeg(1),clubId:'C06',name:'羽毛球双打练习',date:today,participants:9,counted:8,location:'室内球场',recap:'八人持拍合影'}

test('确认后总部多一场，不动预算，留下照片和改过的人数',t=>{
  const {s,act}=setup(t)
  const before=snapshot(s,'M004').stats
  const {id}=act('photo.report',form)
  const data=snapshot(s,'M004'),event=data.events.find(e=>e.id===id)
  assert.equal(data.stats.events,before.events+1)
  for(const k of ['reserved','spent','available'])assert.equal(data.stats[k],before[k])
  assert.equal(event.participants,9)
  assert.equal(event.logs[0].note,'照片数出 8 人，负责人改为 9 人')
  assert.equal(act('eventFile',{id,fileId:event.attachments[0].id},'M004').image,form.image)
  const peer=s.memberships.find(m=>m.club_id==='C06'&&!s.roles[m.person_id]).person_id
  const mine=snapshot(s,'M001',peer).events[0]
  assert.equal(mine.recap,form.recap)
  for(const k of ['photoReport','attachments','logs'])assert.ok(!(k in mine),k)
  assert.equal(snapshot(s,'M001').events.length,0)
})
test('同一张照片不能报两次，同俱乐部同一天先提醒',t=>{
  const {s,act}=setup(t)
  const {id}=act('photo.report',form)
  assert.throws(()=>act('photo.report',{...form,another:true}),{status:409})
  const next={...form,image:jpeg(2)}
  assert.equal(act('photo.report',next).same.id,id)
  assert.equal(s.orders().length,1)
  assert.ok(act('photo.report',{...next,another:true}).id)
  assert.equal(s.orders().length,2)
  assert.equal(act('photo.report',{...form,image:jpeg(3),date:'2026-12-16'}).same,undefined)
})
test('未来日期、缺人数、坏图片和其他角色都拒绝，失败不留半条记录',t=>{
  const {s,act}=setup(t)
  for(const bad of [{date:'2026-12-18'},{date:'2026-02-30'},{date:'2025-12-17'},{participants:0},{participants:null},{clubId:'C99'},{name:' '},{image:'data:image/png;base64,AAAA'}])
    assert.throws(()=>act('photo.report',{...form,...bad}),undefined,JSON.stringify(bad))
  for(const role of ['M001','M003','M004'])assert.throws(()=>act('photo.report',form,role),{status:403})
  assert.equal(s.orders().length,0)
  assert.equal(s.one('SELECT count(*) n FROM event_files').n,0)
})
test('识别只给建议，俱乐部必须在名单内，模型出错时让人直接填',async t=>{
  const {s,act}=setup(t)
  await assert.rejects(act('photo.read',{image:form.image}),/直接填写/)
  process.env.YL_MODEL_URL='http://127.0.0.1/mock';process.env.YL_MODEL_NAME='test-double'
  t.after(()=>{delete process.env.YL_MODEL_URL;delete process.env.YL_MODEL_NAME})
  const replies=[{是活动:true,俱乐部:'羽毛球俱乐部',名称:'羽毛球合影',人数:8,人数看得清:true,地点:'室内球场',器材:['球拍'],记录:'八人合影'},{俱乐部:'不存在俱乐部',人数:'很多',器材:'x'},'坏']
  t.mock.method(global,'fetch',async(_,opts)=>{
    assert.doesNotMatch(opts.body,/张三|M001|林晓/)
    const r=replies.shift()
    return Response.json({choices:[{message:{content:typeof r==='string'?r:'```json\n'+JSON.stringify(r)+'\n```'}}]})
  })
  const good=await act('photo.read',{image:form.image})
  assert.deepEqual([good.clubId,good.people,good.clear],['C06',8,true])
  const odd=await act('photo.read',{image:form.image})
  assert.deepEqual([odd.clubId,odd.people,odd.clear,odd.tools],['',null,false,[]])
  await assert.rejects(act('photo.read',{image:form.image}),/没认出来/)
  assert.equal(s.orders().length,0)
})
