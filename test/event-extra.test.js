'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const entries=require('../achievements')
const form={
  name:'泳队交流赛',clubId:'C01',activityType:'参与',level:'市级',organizer:'演示体育中心',
  date:'2026-12-24',startTime:'10:00',endTime:'13:00',deadline:'2026-12-23T16:00',
  location:'游泳馆',attendees:'甲队与乙队',plannedParticipants:25,plannedPerformers:20,capacity:18,
  lines:[{category:'保险费',amount:50000},{category:'场地费',amount:20000}]
}

function arrange(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const act=(action,fields={},role='M002')=>perform(s,{action,role,...fields})
  const admin=(action,id,approve=true)=>act(action,{id,approve,note:approve?'':'复核金额'},'M004')
  function bill(){
    const {id}=act('submit',form)
    admin('review',id)
    act('end',{id})
    return id
  }
  return {s,act,admin,bill}
}

test('活动按单一俱乐部预占；字段、人员、截止时间与分项金额校验',t=>{
  const {s,act,admin,bill}=arrange(t)
  const available=id=>snapshot(s).clubs.find(c=>c.id===id).available
  const before=available('C01')
  const choir=available('C21')
  for(const invalid of [
    {clubId:'C99'},{startTime:'27:00'},{endTime:'09:20'},{endDate:'2026-12-22'},
    {deadline:'2026-12-24T10:01'},{plannedPerformers:26},{plannedParticipants:-1},
    {lines:[{category:'保险费',amount:before+1}]}
  ]) assert.throws(()=>act('submit',{...form,...invalid}))
  assert.equal(s.orders().length,0)
  const id=bill()
  assert.equal(s.getOrder(id).attendees,form.attendees)
  assert.equal(available('C01'),before-70000)
  assert.equal(available('C21'),choir)
  for(const invalid of [
    {actual:60000},{actuals:[60000]},{actuals:[10.5,20]},{actuals:[20000,-1]},
    {actuals:[30000,20000],actual:49000},{actuals:[50000,20001]},
    {actuals:[1,2],participants:2,performers:3}
  ]) assert.throws(()=>act('settle',{id,...invalid}),{status:400})
  assert.equal(s.getOrder(id).status,'待结算')
  act('settle',{id,actuals:[40000,0],participants:25,performers:18,recap:'按泳道分组。'})
  assert.equal(s.getOrder(id).actual,40000)
  assert.deepEqual(s.getOrder(id).lines.map(l=>l.actual),[40000,0])
  admin('audit',id)
  assert.equal(available('C01'),before-40000)
  assert.equal(available('C21'),choir)
  const ref=snapshot(s).histories.find(h=>h.id===id)
  assert.equal(ref.review,'按泳道分组。')
  assert.ok(ref.lines.every(l=>!Object.hasOwn(l,'actual')))
})

// Synthetic 8 × 8 JPEG cropped from the blank margin of the local page.
const image='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAA//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKjACV//2Q=='

test('凭证和照片独立保存；附件权限、事务回滚、退回保留、替换、恢复',t=>{
  const {s,act,admin,bill}=arrange(t)
  const id=bill()
  const voucher={kind:'voucher',image},photo={kind:'photo',image}
  const submit=attachments=>act('settle',{id,actuals:[50000,10000],attachments})
  assert.throws(()=>submit([voucher,{kind:'photo',image:'invalid'}]),{status:400})
  assert.equal(s.one('SELECT count(*) n FROM event_files').n,0)
  submit([voucher,photo])
  assert.ok(!JSON.stringify(snapshot(s)).includes('data:image/'))
  const [a,b]=s.getOrder(id).attachments
  const file={id,fileId:a.id}
  assert.equal(act('eventFile',file,'M004').image,image)
  assert.equal(act('eventFile',file).image,image)
  assert.throws(()=>act('eventFile',file,'M001'),{status:403})
  assert.throws(()=>act('eventFile',{...file,id:'TRY-12'}),{status:404})
  admin('audit',id,false)
  submit(undefined)
  assert.deepEqual(s.getOrder(id).attachments,[a,b])
  admin('audit',id,false)
  submit([b])
  assert.throws(()=>act('eventFile',file),{status:404})
  s.transaction(s.reset)
  assert.equal(s.one('SELECT count(*) n FROM event_files').n,0)
})

test('同奖不同人、集体奖与多平台报道，缺失值和零分开，保留所属俱乐部',t=>{
  const {s,act,admin,bill}=arrange(t)
  const id=bill()
  act('settle',{id,actuals:[20000,0]})
  admin('audit',id)
  const add=fields=>act('achievement',{id,date:form.date,...fields}).record
  const honor={kind:'honor',issuer:'演示组委会',name:'优秀运动员'}
  const report={kind:'publicity',media:'文体专栏',title:'交流赛纪实',reads:100,likes:0,evaluation:'欢迎再次举办'}
  assert.throws(()=>add({...honor,recipient_ids:['M9999']}),{status:400})
  assert.throws(()=>add({...report,shares:-1}),{status:400})
  assert.equal(add({...honor,recipient_ids:['M001']}).recipient_name,'张三')
  assert.equal(add({...honor,recipient_ids:['M002']}).recipient_name,'林晓')
  const group=add({...honor,recipient_org:'甲队'})
  assert.equal(group.recipient_org,'甲队')
  assert.deepEqual(group.club_ids,['C01'])
  assert.throws(()=>add({...honor,recipient_ids:['M001']}),{status:409})
  const news=add({...report,platform:'小红书'})
  assert.equal(news.likes,0)
  assert.equal(news.shares,null)
  assert.equal(news.evaluation,report.evaluation)
  add({...report,platform:'公众号'})
  assert.equal(snapshot(s).publicity.filter(r=>r.activity_id===id).length,2)
})

test('旧版荣誉表迁移保留旧记录和原编号，重复启动不重复迁移',t=>{
  const {s,bill}=arrange(t)
  const id=bill()
  s.db.exec(`DROP TABLE achievements;
    CREATE TABLE achievements(seq INTEGER PRIMARY KEY,activity_id TEXT,kind TEXT,date TEXT,title TEXT,organization TEXT,level TEXT,url TEXT)`)
  s.run("INSERT INTO achievements VALUES(42,?,'honor','2026-12-24','团体奖','组委会',NULL,NULL)",id)
  entries.init(s)
  entries.init(s)
  const migrated=entries.list(s)
  assert.equal(migrated.honors.length,1)
  assert.equal(migrated.honors[0].id,'HON-DEMO-42')
  assert.equal(migrated.honors[0].name,'团体奖')
})
