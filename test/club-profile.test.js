'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {unlinkSync}=require('node:fs')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')

const view=(s,id='C01',role='M001')=>snapshot(s,role).clubs.find(c=>c.id===id).profile
const save=(s,fields,role='M002')=>perform(s,{role,action:'clubProfile.save',clubId:'C01',version:0,...fields})

function sampleProfiles(s){
  s.seed.organization.push({id:'ORG-TEST',name:'示例体协'})
  Object.assign(s.seed.club.find(c=>c.id==='C01'),{
    org_id:'ORG-TEST',founding_raw:'2022-05-09',training_time:'每周六 09:00-10:00'
  })
  s.seed.club.find(c=>c.id==='C14').founding_raw='2022年'
}

test('俱乐部资料默认使用台账，负责人和管理员可修改展示内容，组织、成立时间和排课不变',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  sampleProfiles(s)
  const swimming=view(s),choir=view(s,'C21'),ledger=structuredClone(s.seed.club),training=s.training()
  assert.deepEqual(swimming,{intro:'',trainingTime:ledger[0].training_time,location:ledger[0].training_location,
    contact:'',requirements:'',updatedAt:'',updatedBy:'',version:0,organization:'示例体协',founded:'2022-05-09'})
  assert.equal(view(s,'C14').founded,'2022年')
  assert.equal(view(s,'C23').trainingTime,'')
  assert.equal(choir.founded,'')
  const revision=s.revision()
  const {profile}=save(s,{intro:'  游泳\n换气练习  ',contact:'俱乐部群',requirements:'自带泳镜',location:'',trainingTime:'',
    organization:'改名',founded:'2001年',updatedBy:'M004',updatedAt:'2000-01-01'})
  assert.notEqual(s.revision(),revision)
  assert.match(profile.updatedAt,/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  assert.deepEqual(profile,{...swimming,intro:'游泳\n换气练习',trainingTime:'',location:'',contact:'俱乐部群',
    requirements:'自带泳镜',updatedAt:profile.updatedAt,updatedBy:'M002',version:1})
  assert.deepEqual(view(s),profile)
  assert.deepEqual(view(s,'C21'),choir)
  const result=save(s,{clubId:'C21',location:'会议室'},'M004')
  assert.equal(result.profile.updatedBy,'M004')
  assert.equal(view(s,'C21').location,'会议室')
  assert.equal(view(s,'C21').trainingTime,choir.trainingTime)
  assert.deepEqual(s.training(),training)
  assert.deepEqual(s.seed.club,ledger)
  assert.equal(Object.hasOwn(snapshot(s,'M004').official.choir,'profile'),false)
})

test('俱乐部资料拒绝非管理身份、无效俱乐部、错误类型、超长字段和过期版本',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const revision=s.revision()
  for(const role of ['M001','M003'])assert.throws(()=>save(s,{intro:'不允许'},role),{status:403})
  for(const item of [{},{clubId:'C99',intro:'错误'},{intro:null},{contact:1},{version:'0',location:'场馆'},
    {version:-1,location:'地点'},{organization:'改名'}]){
    assert.throws(()=>save(s,item),{status:400})
  }
  for(const [field,max] of Object.entries({intro:600,trainingTime:120,location:120,contact:80,requirements:240})){
    assert.throws(()=>save(s,{[field]:'超'.repeat(max+1)}),{status:400})
  }
  assert.equal(s.revision(),revision)
  const {profile}=save(s,{intro:'保留此版'})
  const before=s.revision()
  assert.throws(()=>save(s,{intro:'过期编辑'},'M004'),{status:409})
  assert.equal(s.revision(),before)
  assert.deepEqual(view(s,'C01','M004'),profile)
  assert.equal(save(s,{version:1,intro:''},'M004').profile.version,2)
  assert.equal(view(s).intro,'')
})

test('俱乐部资料跨重启保留，恢复演示样本后回到台账初值',t=>{
  const path=join(tmpdir(),'club-profile-'+randomUUID()+'.sqlite')
  let s=openStore(path)
  t.after(()=>{s.db.close();unlinkSync(path)})
  const before=view(s)
  const {profile}=save(s,{intro:'周末交流',location:''})
  s.db.close()
  s=openStore(path)
  assert.deepEqual(view(s),profile)
  s.transaction(s.reset)
  assert.deepEqual(view(s),before)
  assert.throws(()=>save(s,{version:1,intro:'重置前的内容'}),{status:409})
})

test('已加入的队伍展示最新资料，申请预览共享内容但不标记为已加入，文字仅以纯文本呈现',async t=>{
  const {clubCard}=await import('../public/club-profile.js')
  const {memberProfile}=await import('../public/member.js')
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  sampleProfiles(s)
  save(s,{intro:'分组练习 <b>自由泳</b>',trainingTime:'每周四 18:00-20:00',
    location:'游泳馆',contact:'群内联系教练',requirements:'请带泳帽'})
  const data=snapshot(s,'M001')
  const ctx={data,role:'M001',esc:value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;')}
  const swim=data.clubs.find(c=>c.id==='C01')
  const team=memberProfile(ctx,[swim])
  const preview=clubCard(ctx,swim,{joined:false})
  for(const page of [team,preview]){
    for(const line of ['游泳俱乐部','示例体协','2022年5月9日','分组练习 &lt;b&gt;自由泳&lt;/b&gt;','18:00-20:00','游泳馆','群内联系教练','请带泳帽']){
      assert.ok(page.includes(line),line)
    }
    assert.doesNotMatch(page,/<b>自由泳<\/b>|data-module="clubProfile"/)
  }
  assert.match(team,/已加入/)
  assert.doesNotMatch(preview,/已加入/)
})
