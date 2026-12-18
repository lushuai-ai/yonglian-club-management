'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const image=require('./fixtures/coach-photo.cjs')

const member='M001',leader='M002',admin='M004'
const certificate={clubId:'C21',name:'合唱指挥资格证'}
function scenario(t){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T12:00:00+08:00'))
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const list=(role,demoMember)=>snapshot(s,role,demoMember).certificates
  const save=(role,fields)=>perform(s,{action:'certificate.save',role,...certificate,...fields})
  const view=(role,id,demoMember)=>perform(s,{action:'certificate.view',role,id,demoMember})
  const remove=(role,id,demoMember)=>perform(s,{action:'certificate.delete',role,id,demoMember})
  return {s,list,save,view,remove}
}

test('36 条历史台账保留匿名档案与原始行号，不自动归入会员，也不能按登记记录删除',t=>{
  const {s,list,remove}=scenario(t)
  const records=list(admin)
  assert.equal(records.length,36)
  assert.equal(new Set(records.map(c=>c.id)).size,36)
  for(const c of records){
    const original=s.seed.certificate.find(r=>r.id===c.id)
    assert.ok(original)
    assert.equal(c.row,original.source_row)
    assert.equal(c.source,'台账导入')
    assert.equal(c.personId,null)
    assert.equal(c.profileId,original.person_id)
    assert.deepEqual(c.clubIds,original.club_ids)
    assert.equal(c.name,original.name)
    assert.equal(c.hasImage,false)
  }
  const me=snapshot(s,member)
  assert.deepEqual(me.certificates,[])
  assert.ok(me.trainingHub.coaches.every(c=>!c.certificates?.length))
  assert.deepEqual(list(leader),records.filter(c=>c.clubIds.includes('C21')))
  assert.throws(()=>remove(admin,records[0].id),{status:403})
  assert.deepEqual(list(admin),records)
})

test('切换演示会员后按本人填报，图片按需读取，改删同步到负责人及管理员，填报不新增教练',t=>{
  const {s,list,save,view,remove}=scenario(t)
  const demoMember='M005'
  const coaches=()=>snapshot(s,admin).trainingHub.coaches.map(c=>c.id)
  const before=coaches(),revision=s.revision()
  const {id}=save(member,{demoMember,name:'  合唱指挥资格证  ',issuer:' 市音乐协会 ',issued:'2024-02-29',image})
  assert.equal(typeof id,'string')
  assert.notEqual(s.revision(),revision)
  assert.deepEqual(coaches(),before)
  const record={id,personId:demoMember,personName:s.names[demoMember],profileId:null,clubIds:['C21'],
    name:certificate.name,issuer:'市音乐协会',issued:'2024-02-29',source:'会员填报',row:null,hasImage:true}
  for(const role of [member,leader,admin]){
    const person=role===member?demoMember:undefined
    const state=snapshot(s,role,person)
    assert.deepEqual(state.certificates.find(c=>c.id===id),record)
    assert.ok(!JSON.stringify(state).includes(image))
    assert.equal(view(role,id,person).image,image)
  }
  assert.deepEqual(list(member),[])
  for(const role of [member,leader,'M003',admin]){
    assert.throws(()=>save(role,{id,...(role===admin?{personId:demoMember}:{})}),{status:403})
    assert.throws(()=>remove(role,id),{status:403})
  }
  for(const role of [member,'M003'])assert.throws(()=>view(role,id),{status:403})
  assert.equal(save(member,{id,demoMember,name:'指挥资格证（高级）'}).id,id)
  assert.equal(list(leader).find(c=>c.id===id).name,'指挥资格证（高级）')
  assert.equal(view(admin,id).image,image)
  remove(member,id,demoMember)
  assert.deepEqual(list(member,demoMember),[])
  for(const role of [leader,admin])assert.ok(!list(role).some(c=>c.id===id))
  assert.throws(()=>view(admin,id),{status:403})
})

test('管理员可以代登、更正和删除，持证会员只读，其他俱乐部负责人无权查看图片',t=>{
  const {list,save,view,remove}=scenario(t)
  const fields={personId:'M017',clubId:'C06',name:'羽毛球裁判证'}
  const {id}=save(admin,{...fields,image})
  const [mine]=list(member,fields.personId)
  assert.equal(mine.id,id)
  assert.equal(mine.source,'管理员登记')
  assert.deepEqual(mine.clubIds,['C06'])
  assert.equal(view(member,id,fields.personId).image,image)
  assert.deepEqual(list(member),[])
  assert.ok(!list(leader).some(c=>c.id===id))
  assert.throws(()=>view(leader,id),{status:403})
  assert.throws(()=>save(member,{id,demoMember:fields.personId,clubId:'C06'}),{status:403})
  assert.throws(()=>remove(member,id,fields.personId),{status:403})
  save(admin,{...fields,id,issuer:'市羽毛球协会'})
  assert.equal(list(member,fields.personId)[0].issuer,'市羽毛球协会')
  remove(admin,id)
  assert.deepEqual(list(member,fields.personId),[])
})

test('禁止冒名、越权或借用他人会籍，校验名称、发证单位、日历日期和图片后才写入',t=>{
  const {s,list,save,view}=scenario(t)
  const revision=s.revision()
  for(const role of [leader,'M003'])assert.throws(()=>save(role),{status:403})
  assert.throws(()=>save(member,{personId:'M005'}),{status:403})
  for(const role of [member,admin]){
    const fields=role===admin?{personId:member}:{}
    assert.throws(()=>save(role,{...fields,clubId:'C06'}),{status:400})
  }
  for(const fields of [
    {name:'   '},{name:'证'.repeat(61)},{issuer:'社'.repeat(81)},
    {issued:'2025-02-29'},{issued:'2026-4-01'},{issued:'2026-04-31'},
    {image:'data:image/jpeg;base64,ZmFrZQ=='},{image:image.replace('image/jpeg','image/png')}
  ])assert.throws(()=>save(member,fields),{status:400})
  assert.equal(s.revision(),revision)
  const {id}=save(member,{name:'证'.repeat(60),issuer:'社'.repeat(80)})
  assert.equal(list(member).length,1)
  assert.equal(list(member)[0].hasImage,false)
  assert.throws(()=>view(member,id),{status:404})
})

test('同一名导入会员只能为填报当天有效的会籍登记证书',t=>{
  const {s,list,save}=scenario(t)
  const code='CERT01'
  const rows=[
    [code,'测试会员','C21','2026-01-01','2026-12-16'],
    [code,'测试会员','C06','2026-12-18'],
    [code,'测试会员','C07','2026-12-17']
  ].map(values=>({values}))
  assert.equal(perform(s,{role:admin,action:'importMembers',rows,commit:true}).count,3)
  for(const clubId of ['C21','C06']){
    assert.throws(()=>save(member,{demoMember:code,clubId}),{status:400})
    assert.throws(()=>save(admin,{personId:code,clubId}),{status:400})
  }
  save(member,{demoMember:code,clubId:'C07',name:'网球裁判员证'})
  const [record]=list(member,code)
  assert.equal(record.personName,'测试会员')
  assert.deepEqual(record.clubIds,['C07'])
})

test('重置清除会员填报、管理员登记和照片，原有匿名台账不变',t=>{
  const {s,list,save,view}=scenario(t)
  const original=list(admin)
  const a=save(member,{image}),b=save(admin,{personId:'M003',image})
  assert.equal(view(member,b.id,'M003').image,image)
  assert.equal(list(admin).length,original.length+2)
  s.transaction(s.reset)
  assert.deepEqual(list(admin),original)
  assert.deepEqual(list(member),[])
  for(const {id} of [a,b])assert.throws(()=>view(admin,id),{status:403})
})

test('持证列与证书库按会员、俱乐部联动',async t=>{
  const {list,save}=scenario(t)
  const {rosterCertificates}=await import('../public/roster.js')
  const a=save(member,{image}),b=save(member,{clubId:'C07',name:'网球裁判证'})
  save(member,{demoMember:'M005'})
  const mine=()=>rosterCertificates(list(admin),{personId:member})
  assert.equal(mine().length,2)
  assert.deepEqual(rosterCertificates(mine(),{club:'C21'}).map(r=>r.id),[a.id])
  save(member,{id:a.id,clubId:'C07'})
  assert.equal(rosterCertificates(mine(),{club:'C21'}).length,0)
  assert.deepEqual(new Set(rosterCertificates(mine(),{club:'C07'}).map(r=>r.id)),new Set([a.id,b.id]))
  assert.equal(rosterCertificates(list(admin),{official:true}).length,36)
  assert.equal(rosterCertificates(mine(),{official:true}).length,0)
})

function profileScreen(t){
  const {s}=scenario(t)
  const fresh=async()=>snapshot(s,admin)
  const ctx={role:admin,data:snapshot(s,admin),roles:s.roles,esc:String,money:n=>String(n/100),fresh,
    act:async(action,fields)=>perform(s,{role:admin,action,...fields}),
    refresh:t.mock.fn(async()=>{ctx.data=await fresh()})}
  let panel
  function createElement(){
    const listeners={}
    return panel={
      classList:{toggle(){}},setAttribute(){},removeAttribute(){},showModal(){},remove(){},
      querySelector:key=>key==='.tr-body'?{scrollTop:0}:null,
      addEventListener(type,fn){(listeners[type]??=[]).push(fn)},
      close(){for(const fn of listeners.close)fn()},
      async click(tr,fields={}){
        const button={dataset:{tr,...fields}}
        for(const fn of listeners.click)await fn({target:{closest:key=>key==='[data-tr]'?button:null}})
      },
      async submit(fields){
        const target={dataset:{form:'profile'},elements:{},matches:()=>false,fields}
        for(const fn of listeners.submit)fn({target,preventDefault(){}})
        await new Promise(setImmediate)
      }
    }
  }
  t.mock.method(globalThis,'FormData',function(form){return Object.entries(form.fields)})
  globalThis.document={createElement,body:{append(){}},removeEventListener(){}}
  t.after(()=>{delete globalThis.document})
  return {ctx,dialog:()=>panel}
}

test('两种模式均取消独立教练名录，管理员从训练场次查看教练、授课统计和排课入口',async t=>{
  const {openTraining,trainingMenu}=await import('../public/training.js')
  const {ctx,dialog}=profileScreen(t)
  for(const official of [false,true]){
    assert.equal(trainingMenu({...ctx,official},'coaches'),null)
    openTraining({...ctx,official},'coaches')
    assert.equal(dialog(),undefined)
  }
  openTraining(ctx,'sessions')
  const d=dialog()
  await d.click('detail',{id:1})
  assert.match(d.innerHTML,/data-tr="person"[^>]*data-person="M003"/)
  await d.click('person',{person:'M003'})
  assert.match(d.innerHTML,/选用排课[\s\S]*完成场次[\s\S]*授课课时[\s\S]*结算处理/)
  await d.click('editing',{person:'M003'})
  assert.match(d.innerHTML,/name="rate"/)
  assert.doesNotMatch(d.innerHTML,/目标|考核|targetSessions|targetHours/)
  await d.submit({name:'陈老师',kind:'内部培养',rate:'128.56',courses:'合唱排练'})
  assert.match(d.innerHTML,/教练档案已保存[\s\S]*¥128\.56 \/ 课时/)
  await d.click('back')
  assert.match(d.innerHTML,/签到明细/)
  assert.doesNotMatch(d.innerHTML,/教练库|教练名录/)
})

test('供应商库可新增教练和编辑报价，保存后刷新，编辑不改变会员绑定和课程',async t=>{
  const {openCoachProfile}=await import('../public/training.js')
  const {ctx,dialog}=profileScreen(t)
  openCoachProfile(ctx)
  assert.match(dialog().innerHTML,/新增教练[\s\S]*姓名[\s\S]*预估报价（元\/课时）/)
  assert.match(dialog().innerHTML,/name="courses"[^>]*value="教练指导"/)
  assert.doesNotMatch(dialog().innerHTML,/教练库|名录|合同|data-tab=|data-tr="back"/)
  const fields={name:'周教练',memberId:'M005',kind:'外聘',rate:'120.36',courses:'合唱、声乐'}
  await dialog().submit(fields)
  assert.equal(ctx.refresh.mock.callCount(),1)
  const find=()=>ctx.data.trainingHub.coaches.find(c=>c.name===fields.name)
  const {id}=find()
  assert.equal(find().rate,12036)
  openCoachProfile(ctx,id)
  assert.match(dialog().innerHTML,/name="name" value="周教练"[^>]*readonly/)
  assert.match(dialog().innerHTML,/name="rate"[^>]*value="120\.36"/)
  assert.match(dialog().innerHTML,/name="memberId"[^>]*value="M005"/)
  assert.match(dialog().innerHTML,/name="courses"[^>]*value="合唱、声乐"/)
  await dialog().submit({...fields,rate:'0'})
  assert.equal(ctx.refresh.mock.callCount(),2)
  assert.equal(find().id,id)
  assert.equal(find().rate,0)
  assert.equal(find().memberId,'M005')
  assert.deepEqual(find().courses,['合唱','声乐'])
})

test('仅管理员可维护教练，取消不刷新，台账模式不能编辑或看到演示教练',async t=>{
  const {openCoachProfile}=await import('../public/training.js')
  const {ctx,dialog}=profileScreen(t)
  for(const role of [member,leader])assert.throws(()=>openCoachProfile({...ctx,role},'M003'),/管理员/)
  openCoachProfile(ctx,'M003')
  assert.match(dialog().innerHTML,/已绑定会员 M003/)
  dialog().close()
  assert.equal(ctx.refresh.mock.callCount(),0)
  const ledger={...ctx,official:true}
  assert.throws(()=>openCoachProfile(ledger),/含演示数据/)
  assert.throws(()=>openCoachProfile(ledger,'M003'),/未找到/)
  openCoachProfile(ledger,'A001')
  assert.match(dialog().innerHTML,/匿名档案 A001/)
  assert.doesNotMatch(dialog().innerHTML,/编辑|保存|data-form="profile"/)
})

test('旧照片可从证书库查看，未绑定档案不能按编号后缀认领，管理员补录不覆盖台账',t=>{
  const {s,list,save,view}=scenario(t)
  const legacy=perform(s,{role:admin,action:'training.certificate',id:'A001',name:'原档案照片',image})
  const old=list(admin).find(r=>r.id==='legacy-'+legacy.id)
  assert.equal(old.profileId,'A001')
  assert.equal(old.personId,null)
  assert.equal(view(admin,old.id).image,image)
  assert.throws(()=>view(member,old.id),{status:403})
  const {id}=save(admin,{profileId:'A001',name:'补充登记',image})
  assert.equal(list(leader).find(r=>r.id===id).personId,null)
  assert.deepEqual(list(member),[])
  assert.equal(list(admin).length,38)
  save(admin,{id,profileId:'A001',name:'更正名称',image:null})
  assert.throws(()=>view(admin,id),{status:404})
  assert.equal(view(admin,old.id).image,image)
})

test('绑定和解绑只改变演示中的档案归属，仅台账始终显示匿名档案',async t=>{
  const {s,list}=scenario(t)
  const {rosterCertificates}=await import('../public/roster.js')
  const assign=memberId=>perform(s,{role:admin,action:'training.profile',id:'A001',
    memberId,kind:'外聘',rate:10000,courses:['拔河']})
  const ledger=()=>rosterCertificates(list(admin),{official:true})
  const original=ledger()
  assign('M001')
  assert.equal(list(member).length,original.filter(r=>r.profileId==='A001').length)
  assert.ok(list(member).every(r=>r.personId==='M001'&&r.profileId==='A001'))
  assert.deepEqual(ledger(),original)
  assign('')
  assert.deepEqual(list(member),[])
})
