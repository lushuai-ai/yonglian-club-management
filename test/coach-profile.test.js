'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const profileStore=require('../coach-profile')

const profile={height:172.4,weight:65.2,age:31,gender:'女'}
const save={role:'M001',action:'coach.profile.save',profile}
const clear={role:'M001',action:'coach.profile.clear'}
function setup(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  profileStore.init(s)
  const act=(input,id='M001')=>s.transaction(()=>profileStore.act(s,input,id))
  const read=(id='M001')=>profileStore.read(s,id)
  return {s,act,read}
}

test('AI教练资料按会员保存、修改和删除，重置演示时清空',t=>{
  const {s,act,read}=setup(t)
  assert.equal(read(),null)
  assert.deepEqual(act(save),{profile})
  const other={...profile,age:45,gender:'不透露'}
  act({...save,demoMember:'M026',profile:other},'M026')
  assert.deepEqual(read('M026'),other)
  assert.deepEqual(read(),profile)
  act({...save,profile:{...profile,weight:67}})
  assert.equal(read().weight,67)
  assert.deepEqual(act(clear),{profile:null})
  assert.equal(read(),null)
  assert.deepEqual(read('M026'),other)
  profileStore.reset(s)
  assert.equal(read('M026'),null)
})

test('AI教练拒绝越权写入和删除，外部传入的人员编号不能改变目标',t=>{
  const {act,read}=setup(t)
  act(save)
  for(const action of [save,clear]){
    for(const role of ['M002','M003','M004'])assert.throws(()=>act({...action,role},role),{status:403})
    assert.throws(()=>act(action,'M026'),{status:403})
    assert.throws(()=>act({...action,personId:'M026'}),{status:403})
  }
  assert.deepEqual(read(),profile)
  assert.equal(read('M026'),null)
})

test('AI教练严格校验四项资料，输入错误时不改变已有记录',t=>{
  const {act,read}=setup(t)
  act(save)
  for(const bad of [{height:0},{weight:'60'},{weight:Infinity},{height:174.55},{weight:-1},
    {age:0},{age:31.5},{age:500},{gender:'未知'},{gender:null},{personId:'M026'}]){
    assert.throws(()=>act({...save,profile:{...profile,...bad}}),{status:400})
  }
  assert.throws(()=>act({...save,profile:null}),{status:400})
  assert.deepEqual(read(),profile)
})
