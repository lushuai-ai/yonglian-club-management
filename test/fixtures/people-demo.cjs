'use strict'
const assert=require('node:assert/strict')
const {perform}=require('../../actions')

// 公开样例的负责人默认没有会籍。仅在需要考察负责人同时是会员时加入本队。
function enrollLeader(s){
  const rows=[{values:['M002',s.names.M002,'C21','2026-01-01']}]
  assert.equal(perform(s,{role:'M004',action:'importMembers',rows,commit:true}).count,1)
}

// 在当前测试的内存库中构造合唱队和另一支队伍合办的活动。
function jointActivity(s){
  s.seed.activity.find(a=>a.id==='ACT003').club_ids=['C21','C02']
}

module.exports={enrollLeader,jointActivity}
