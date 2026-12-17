'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const view=import('../public/leader-nominations.js')
const esc=v=>String(v??'').replaceAll('<','&lt;')

test('负责人「我的」按本队会员列出参与情况，提报后在原处显示状态及余量',async t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const {leaderNominations}=await view
  const role='M002'
  const render=()=>leaderNominations({role,esc,data:snapshot(s,role)})
  const data=snapshot(s,role)
  const clubId=data.managedClubId
  const roster=new Set(data.memberships.filter(r=>r.club_id===clubId).map(r=>r.person_id))
  const html=render()
  assert.deepEqual(new Set([...html.matchAll(/name="nominee" value="([^"]+)"/g)].map(m=>m[1])),roster)
  assert.match(html,/俱乐部会员清单[\s\S]*活动到场[\s\S]*训练签到[\s\S]*10%[\s\S]*提报年度优秀会员/)
  assert.equal(leaderNominations({data,role:'M001',esc}),'')
  perform(s,{role,action:'merit.nominate',clubId,people:['M001'],reason:'<积极参与>'})
  const pending=render()
  assert.match(pending,/剩余 0 人[\s\S]*data-person="M001"[\s\S]*待审核[\s\S]*&lt;积极参与>/)
  assert.doesNotMatch(pending,/name="nominee"|type="submit"|<积极参与>/)
})

test('名单只计算实际参与场次，退回后可以再次提报，同一会员只显示本人意见',async()=>{
  const {leaderNominations}=await view
  const row={id:'M001',name:'张三',activities:[{registered:true},{attended:true}],
    trainings:[{attended:true},{registered:true},{attended:true}],honors:[{name:'交流奖'}],
    nomination:{status:'已退回',reason:'积极',note:'请补充<说明>'}}
  const board={year:2026,clubId:'C21',limit:2,used:1,rows:[
    row,{...row,name:'李四',id:'M005',nomination:{status:'已通过'}},
    {...row,name:'王五',id:'M006',nomination:null,blocked:true}]}
  const html=leaderNominations({role:'M002',esc,data:{nominations:board}})
  assert.match(html,/value="M001"[\s\S]*<td>1<\/td><td>2<\/td><td>1<\/td>/)
  assert.doesNotMatch(html,/value="M005"|value="M006"/)
  assert.match(html,/王五[\s\S]*已提报或已评优/)
  assert.match(html,/已退回[\s\S]*请补充&lt;说明>[\s\S]*data-person="M005"[\s\S]*已通过/)
})

test('多人提报限制可选数量，保留失败时的选择，成功后刷新名单',async()=>{
  const {bindLeaderNominations}=await view
  const rows=['M001','M002','M003'].map(id=>({id,name:id,activities:[],trainings:[],
    honors:[{name:'演出奖',activityName:'迎新演出',level:'市级'}]}))
  const boxes=rows.map(({id})=>({value:id,checked:false}))
  const fields={'input[type=search]':{},'.ln-preview':{},'.ln-reason':{replaceChildren(){}},
    '[type=submit]':{disabled:true},'[role=alert]':{}}
  const form={elements:{reason:{value:'  推荐  '}},querySelector:s=>fields[s],
    querySelectorAll:s=>s==='[name=nominee]'?boxes:[]}
  const calls=[]
  const ctx={role:'M002',esc,data:{nominations:{clubId:'C21',rows,limit:2,used:0}},
    act:async(action,payload)=>{calls.push({action,payload});if(calls.length===1)throw Error('请重试')},
    refresh:async()=>calls.push('刷新'),toast:()=>{}}
  bindLeaderNominations({querySelector:()=>form},ctx)
  for(const box of boxes.slice(0,2)){box.checked=true;box.onchange()}
  assert.ok(boxes[2].disabled)
  assert.match(fields['.ln-preview'].innerHTML,/活动荣誉 · 市级 · 演出奖 · 迎新演出/)
  const submit=()=>form.onsubmit({preventDefault(){}})
  await submit()
  assert.equal(fields['[role=alert]'].textContent,'请重试')
  assert.ok(!boxes[0].disabled&&boxes[0].checked&&boxes[1].checked)
  await Promise.all([submit(),submit()])
  assert.deepEqual(calls[1],{action:'merit.nominate',payload:{people:['M001','M002'],clubId:'C21',reason:'推荐'}})
  assert.deepEqual(calls.slice(2),['刷新'])
})
