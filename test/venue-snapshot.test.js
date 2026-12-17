'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore,dateCN}=require('../store')
const {init,read,update,reset}=require('../venue-snapshot')

const date='2028-02-29'
const first='2020-02-27 12:00:00'
const later='2020-02-27 12:01:00'
const slot={court:'示例一号场',start:'10:00',end:'11:00',status:'可约',remaining:2,price:'测试价格'}
function fixture(t){
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  init(s)
  const save=(fields={})=>update(s,{role:'M004',date,sport:'羽毛球',rows:[slot],checkedAt:first,...fields})
  return {s,save}
}

test('核对前无可售场次，允许同一时段不同场地，未知余量不填零',t=>{
  const {s,save}=fixture(t)
  assert.deepEqual(read(s,date).records,[])
  const other={court:'示例二号场',start:'10:00',end:'11:00',status:'未开放'}
  const before=dateCN()
  const data=save({rows:[other,slot],checkedAt:undefined})
  assert.equal(data.date,date)
  assert.equal(data.records.length,2)
  assert.ok(data.now>=before&&data.now<=dateCN())
  const court=name=>data.records.find(r=>r.court===name)
  const checkedAt=court(slot.court).checkedAt
  assert.ok(checkedAt>=before&&checkedAt<=data.now)
  assert.deepEqual(court(slot.court),{...slot,sport:'羽毛球',checkedAt})
  assert.deepEqual(court(other.court),{...other,remaining:null,price:'',sport:'羽毛球',checkedAt})
  init(s)
  assert.deepEqual(read(s,date).records,data.records)
  reset(s)
  assert.deepEqual(read(s,date).records,[])
})

test('按日期和项目整批替换，陈旧更新、空批次、重复或错误行不会破坏已有数据',t=>{
  const {s,save}=fixture(t)
  const next='2028-03-01'
  save({date:next})
  save({sport:'篮球'})
  save({rows:[slot,{...slot,court:'示例二号场'}]})
  const replacement={...slot,status:'已满',remaining:0}
  const {records}=s.transaction(()=>save({checkedAt:'2020-02-27T12:01',rows:[replacement]}))
  assert.equal(records.length,2)
  assert.deepEqual(records.find(r=>r.sport==='羽毛球'),{...replacement,sport:'羽毛球',checkedAt:later})
  assert.deepEqual(records.find(r=>r.sport==='篮球'),{...slot,sport:'篮球',checkedAt:first})
  assert.deepEqual(read(s,next).records,[{...slot,sport:'羽毛球',checkedAt:first}])
  assert.throws(()=>save(),{status:409})
  for(const rows of [[],[slot,{...slot,court:' '+slot.court}],[slot,null],[slot,{...slot,end:'10:00'}]]){
    assert.throws(()=>save({rows,checkedAt:later}),{status:400})
  }
  assert.deepEqual(read(s,date).records,records)
})

test('仅管理员可核对，拒绝无效日期、时间、状态和矛盾的余量',t=>{
  const {s,save}=fixture(t)
  for(const role of [null,'M001','M002','M003'])assert.throws(()=>save({role}),{status:403})
  for(const bad of ['2027-02-29','2028-13-01','2028-2-9','0000-01-01',null]){
    assert.throws(()=>read(s,bad),{status:400})
    assert.throws(()=>save({date:bad}),{status:400})
  }
  for(const checkedAt of ['2021-02-29 12:30','2020-01-01 25:05','9999-12-31 23:59:59','2020-01-01 10:20:60']){
    assert.throws(()=>save({checkedAt}),{status:400})
  }
  assert.throws(()=>save({sport:'无效项目'}),{status:400})
  for(const diff of [{court:' '},{start:'9:00'},{start:'12:00'},{end:'24:05'},{status:'已付款'},{status:'已满'},
    {remaining:0},{remaining:-1},{remaining:1.2},{remaining:'1'},{price:88},{price:'abc'.repeat(20)}]){
    assert.throws(()=>save({rows:[{...slot,...diff}]}),{status:400})
  }
  assert.deepEqual(read(s,date).records,[])
})
