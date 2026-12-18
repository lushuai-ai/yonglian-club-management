'use strict'

const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {jointActivity}=require('./fixtures/people-demo.cjs')
const {snapshot}=require('../state')
const image=require('./fixtures/coach-photo.cjs')

const award={kind:'honor',name:'合唱展演金奖',issuer:'演出组委会',level:'市级',image}
const archived={...award,id:'ACT-DEMO-001',date:'2025-09-18',participant_ids:['M001']}
function scenario(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(role,action,fields)=>perform(s,{role,action,...fields})
  const add=fields=>act('M002','achievement',fields).record
  const view=(id,demoMember)=>act('M001','honor.view',{id,demoMember})
  const member=person=>snapshot(s,'M001',person)
  return {s,act,add,view,member}
}

test('跨年归档活动由负责人补录荣誉，只有确认参与的会员可查看关联活动和证书',t=>{
  const {s,act,add,view,member}=scenario(t)
  const record=add(archived)
  assert.equal(record.activity_id,archived.id)
  assert.equal(record.hasImage,true)
  assert.throws(()=>add(archived),{status:409})
  const leader=snapshot(s,'M002'),me=member('M001')
  assert.equal(snapshot(s,'M004').stats.honors,25)
  assert.ok(!('participant_ids' in me.honors.find(h=>h.id===record.id)))
  for(const state of [leader,me]){
    assert.ok(state.honors.some(h=>h.id===record.id&&h.name===award.name))
    assert.ok(state.archives.some(e=>e.id===archived.id))
    assert.ok(!JSON.stringify(state).includes(image))
  }
  assert.ok(!Object.hasOwn(me.honors.find(h=>h.id===record.id),'participant_ids'))
  assert.equal(act('M002','honor.view',{id:record.id}).image,image)
  assert.equal(view(record.id,'M001').image,image)
  assert.ok(!JSON.stringify(member('M005')).includes(award.name))
  assert.throws(()=>view(record.id,'M005'),{status:403})
  s.transaction(s.reset)
  assert.ok(!snapshot(s,'M002').honors.some(h=>h.id===record.id))
  assert.throws(()=>act('M002','honor.view',{id:record.id}),{status:404})
})

test('荣誉需关联本俱乐部活动，归档参与名单和证书在保存前校验',t=>{
  const {s,act,add}=scenario(t)
  assert.throws(()=>act('M001','achievement',archived),{status:403})
  assert.throws(()=>add({...archived,id:''}),{status:404})
  assert.throws(()=>add({...archived,id:'ACT001',date:'2026-12-20'}),{status:403})
  for(const changes of [
    {participant_ids:[]},{participant_ids:['M006']},{participant_ids:['M001','M001']},{recipient_ids:['M005']},
    {image:'data:image/jpeg;base64,ZmFrZQ=='}
  ])assert.throws(()=>add({...archived,...changes}),{status:400})
  assert.ok(!snapshot(s,'M002').honors.some(h=>h.name===award.name))
})

test('联合活动可关联共办俱乐部的参与会员，未上传证书时只展示荣誉',t=>{
  const {s,add,member,view}=scenario(t)
  jointActivity(s)
  const record=add({...award,id:'ACT003',date:'2026-02-17',participant_ids:['M006'],image:undefined})
  assert.equal(record.hasImage,false)
  assert.ok(member('M006').honors.some(h=>h.id===record.id))
  assert.ok(!member('M001').honors.some(h=>h.id===record.id))
  assert.throws(()=>view(record.id,'M006'),{status:404})
})

test('已结束活动按有效到场记录展示集体荣誉，支持跨俱乐部体验和负责人更正名单',t=>{
  const {act,add,view,member}=scenario(t)
  const date='2026-12-20'
  const {id}=act('M002','submit',{date,name:'合唱比赛',capacity:3,allowTrial:true,lines:[{category:'保险费',amount:4000}]})
  act('M004','review',{id,approve:true})
  for(const demoMember of ['M001','M005','M006','M016']){
    const {status}=act('M001','signup',{id,demoMember,trial:demoMember==='M006'})
    assert.equal(status,demoMember==='M016'?'候补':'已报名')
  }
  for(const demoMember of ['M001','M006'])act('M001','attendance.sign',{id,demoMember,kind:'activity'})
  act('M002','end',{id})
  assert.throws(()=>add({...award,id,date,participant_ids:['M005']}),{status:400})
  const record=add({...award,id,date})
  function check(person,visible){
    const state=member(person)
    assert.equal(state.honors.some(h=>h.id===record.id),visible,person)
    assert.ok(!state.merit.honors.some(h=>h.name===award.name))
    if(visible)assert.equal(view(record.id,person).image,image)
    else assert.throws(()=>view(record.id,person),{status:403})
  }
  check('M001',true)
  check('M006',true)
  check('M016',false)
  check('M005',false)
  act('M002','merit.attendance',{id,person:'M005',selected:true})
  check('M005',true)
  act('M002','merit.attendance',{id,person:'M005',selected:false})
  check('M005',false)
})

test('体验场按北京时间结束后开放录入，会员可从回顾查看证书，不计入个人奖项或积分',async t=>{
  let now=Date.parse('2026-12-25T19:59:59+08:00')
  t.mock.method(Date,'now',()=>now)
  const {act,add,view,member}=scenario(t)
  const {yearReview,recap}=await import('../public/member.js')
  const id='TRY-12',entry={...award,id,date:'2026-12-25'}
  act('M001','signup',{id})
  act('M001','attendance.sign',{id,kind:'activity'})
  assert.throws(()=>add(entry),/已结束/)
  now+=1000
  const record=add(entry)
  add({...entry,name:'优秀组织奖',image:undefined})
  const data=member('M001')
  const ctx={role:'M001',data,esc:String}
  assert.equal(data.merit.points,0)
  assert.deepEqual(data.merit.honors,[])
  assert.equal(view(record.id,'M001').image,image)
  assert.ok(!member('M005').honors.some(h=>h.id===record.id))
  const html=yearReview(ctx,{})
  assert.match(html,/1<\/b> 场参与/)
  assert.match(html,/参与活动的荣誉[\s\S]*合唱展演金奖[\s\S]*查看证书/)
  assert.doesNotMatch(html,/填写荣誉/)
  assert.match(recap(ctx,id),/合唱体验公开课[\s\S]*合唱展演金奖/)
})

test('升级前的个人奖和宣传保留编号、所属俱乐部、明细和去重规则',t=>{
  const {s,act,add}=scenario(t)
  const date='2026-12-24'
  const {id}=act('M002','submit',{date,name:'旧版活动',lines:[{category:'保险费',amount:1000}]})
  act('M004','review',{id,approve:true})
  act('M002','end',{id})
  act('M004','settle',{id,actual:1000,coachAttended:false})
  const entry={...award,id,date,recipient_ids:['M001'],image:undefined}
  add(entry)
  add({kind:'publicity',id,date,title:'合唱比赛',media:'日报',platform:'公众号',reads:12})
  const before=snapshot(s,'M002')
  s.db.exec(`CREATE TABLE old_entries AS SELECT seq,activity_id,kind,date,title,organization,level,url,scope,details FROM achievements;
    DROP TABLE achievements; ALTER TABLE old_entries RENAME TO achievements`)
  require('../achievements').init(s)
  const after=snapshot(s,'M002')
  assert.deepEqual(after.honors,before.honors)
  assert.deepEqual(after.publicity,before.publicity)
  assert.throws(()=>add(entry),{status:409})
})
