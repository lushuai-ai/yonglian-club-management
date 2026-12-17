'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

const member='M001',lead='M002',admin='M004'
const place={venueId:'V01',slot:'10:30–12:00',date:'2026-12-23'}
const form={clubId:'C21',name:'冬日合唱会',date:place.date,lines:[{category:'保险费',amount:1000}]}
function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  return {
    act:(role,action,fields)=>perform(s,{role,action,...fields}),
    state:(role=lead)=>snapshot(s,role),
    busy:(role=lead,person)=>snapshot(s,role,person).leisure.occupied.filter(r=>r.date>=place.date)
  }
}

test('负责人只能用本队预算，活动不预约场地，审批与重提均不改变已有场地占用',t=>{
  const {act,state,busy}=fixture(t)
  for(const action of ['submit','plan','notice.parse','training.apply']){
    assert.throws(()=>act(lead,action,{...form,clubId:'C03'}),{status:403})
  }
  assert.throws(()=>act(member,'notice.parse',{text:'通知'}),{status:403})
  const hold=act(admin,'leisure.hold',place)
  const before=busy()
  const args={...form,clubId:undefined,location:'南门集合',startTime:'10:30',endTime:'12:00'}
  const {id}=act(lead,'submit',args)
  const event=state().events.find(e=>e.id===id)
  assert.equal(event.clubId,'C21')
  assert.equal(event.location,args.location)
  assert.equal(event.startTime,args.startTime)
  assert.equal(event.venueName,undefined)
  assert.deepEqual(busy(),before)
  act(admin,'review',{id,approve:false,note:'补充方案'})
  assert.deepEqual(busy(),before)
  assert.throws(()=>act(lead,'submit',{...args,id,clubId:'C03'}),{status:403})
  assert.equal(act(lead,'submit',{...args,id,plan:'调整方案'}).id,id)
  act(admin,'review',{id,approve:true})
  assert.deepEqual(busy(),before)
  act(lead,'end',{id})
  assert.deepEqual(busy(),before)
  act(admin,'leisure.cancel',hold)
  assert.deepEqual(busy(),[])
})

test('活动方案拒绝预约参数，允许跨日，保留时间及报名截止校验',t=>{
  const {act,state,busy}=fixture(t)
  const submit=fields=>act(lead,'submit',{...form,startTime:'10:30',...fields})
  for(const fields of [place,{slot:place.slot},{venueId:place.venueId},{endTime:'09:00'},
    {deadline:'2026-12-23T10:31'},{endDate:'2026-12-20'}]){
    assert.throws(()=>submit(fields),{status:400})
  }
  assert.deepEqual(busy(),[])
  assert.equal(state().stats.choir.reserved,0)
  const {id}=submit({deadline:'2026-12-23T10:30',endDate:place.date})
  act(admin,'review',{id,approve:false,note:'转场'})
  submit({id,location:'外部剧场',startTime:'20:00',endDate:'2026-12-24',endTime:'00:30'})
  assert.deepEqual(busy(),[])
  const event=state().events.find(e=>e.id===id)
  assert.equal(event.venueId,undefined)
  assert.equal(event.venueName,undefined)
  assert.equal(event.location,'外部剧场')
  assert.equal(event.endTime,'00:30')
})

test('周训练逐场检查场地占用，审批时遇冲突整批不落单，成功后关联每场训练',t=>{
  const {act,state,busy}=fixture(t)
  const training={...place,clubId:'C21',title:'周排练',eventId:'',weeks:2,hours:2}
  const {requestId}=act(lead,'training.apply',training)
  assert.deepEqual(busy(),[])
  const second={...place,date:'2026-12-30'}
  const hold=act(admin,'leisure.hold',second)
  const review=()=>act(admin,'training.review',{requestId,approve:true})
  assert.throws(review,{status:409})
  assert.equal(state().trainingHub.requests[0].status,'待审批')
  assert.equal(busy().some(r=>r.kind==='training'),false)
  assert.throws(()=>act(lead,'training.apply',{...training,title:'另一次训练'}),{status:409})
  act(admin,'leisure.cancel',hold)
  const {ids}=review()
  const slots=[place,second].map((p,i)=>({...p,id:ids[i],kind:'training',clubId:training.clubId,
    name:training.title,status:'已排期'}))
  assert.deepEqual(busy().sort((a,b)=>a.id-b.id),slots)
  assert.deepEqual(busy(member,'M006').find(r=>r.date===second.date),{...second,kind:'training',name:'时段已占用'})
  for(const p of [place,second])assert.throws(()=>act(admin,'leisure.hold',p),{status:409})
})
