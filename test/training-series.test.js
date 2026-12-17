'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')

test('周期由原始排期确定，跨队只返回开放场次和独立分组标识',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const lead=(action,fields)=>perform(s,{role:'M002',action,...fields})
  const sessions=person=>snapshot(s,'M001',person).trainingHub.sessions
  const guest=()=>sessions('M026')
  const trial=(sessionId,allowTrial)=>lead('training.trial',{sessionId,allowTrial})
  const plan={title:'合唱排练',clubId:'C21',hours:2,venueId:'V01',slot:'18:00–19:30'}
  const {requestId}=lead('training.apply',{...plan,date:'2026-12-10',weeks:3})
  const {ids:[first,second,last]}=perform(s,{role:'M004',action:'training.review',requestId,approve:true})
  const {ids:[single]}=perform(s,{role:'M004',action:'training.schedule',...plan,date:'2026-12-31',weeks:1,notify:true})
  lead('notify')
  assert.deepEqual(sessions('M001').map(r=>[r.id,r.recurring,r.series]),[
    [1,false,null],[first,true,first],[second,true,first],[last,true,first],[single,false,single]])
  assert.deepEqual(guest().map(r=>r.id),[1,first,second,last,single])
  for(const sessionId of [1,first,second,single])trial(sessionId,false)
  const [visible]=guest()
  assert.equal(typeof visible.series,'string')
  assert.notEqual(visible.series,String(first))
  const fields=r=>[r.id,r.recurring,r.series]
  assert.deepEqual(guest().map(fields),[[last,true,visible.series]])
  for(const k of ['requestId','applicant','days','weeks','ids','cost'])assert.ok(!(k in visible))
  trial(second,true)
  assert.deepEqual(guest().map(fields),[[second,true,visible.series],[last,true,visible.series]])
  for(const sessionId of [first,second])lead('training.cancel',{sessionId})
  trial(single,true)
  assert.deepEqual(guest().map(fields),[[last,true,visible.series],[single,false,null]])
  assert.equal(sessions('M001').find(r=>r.id===last).recurring,true)
  // Upgrade a database that already had a partially cancelled trial series.
  s.db.exec('DROP TABLE training_series_keys')
  require('../training').init(s)
  const upgraded=guest()[0].series
  assert.equal(typeof upgraded,'string')
  require('../training').init(s)
  assert.equal(guest()[0].series,upgraded)
  s.transaction(s.reset)
  assert.equal(s.one('SELECT count(*) n FROM training_series_keys').n,0)
})
