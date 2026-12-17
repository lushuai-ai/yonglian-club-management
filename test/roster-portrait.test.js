'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {seedReviewExamples}=require('../review-examples')
const helpers={count:String,esc:v=>String(v).replaceAll('<','&lt;'),icon:()=>'',names:new Map([['A','合唱俱乐部'],['B','网球俱乐部']])}

test('会员画像按编号归集，联合活动只计一次，俱乐部筛选同时作用于报名、实际参与和荣誉',async()=>{
  const {portraitRows,portraitContent}=await import('../public/member-portrait.js')
  const people=[{id:'1',name:'同名'},{id:'2',name:'同名'},{id:'3',name:'未参与'}]
  const profiles={
    1:{
      activities:[
        {id:'a',title:'联合赛',clubIds:['A','B'],registered:true,attended:true},
        {id:'b',title:'待参加',clubIds:['B'],registered:true,attended:false}],
      trainings:[{id:5,title:'分组训练',clubIds:['A'],registered:true,attended:false}],
      honors:[
        {name:'<奖项>',clubIds:['A'],activityName:'联合赛',personal:false,level:'省级',issuer:'协会'},
        {name:'最佳个人',clubIds:['B'],activityName:'联合赛',personal:true}]
    },
    2:{activities:[{id:'a',title:'联合赛',clubIds:['A','B'],registered:false,attended:true}]}
  }
  const totals=p=>[p.activitySignups,p.activityVisits,p.trainingSignups,p.trainingVisits,p.honors.length]
  const rows=portraitRows(people,profiles,'')
  assert.deepEqual(rows.map(totals),[[2,1,1,0,2],[0,1,0,0,0],[0,0,0,0,0]])
  const overview=portraitContent(rows,null,helpers)
  assert.match(overview,/2 人实际参与/)
  assert.match(overview,/仅活动 <b>2<\/b>/)
  assert.match(overview,/暂无参与 <b>1<\/b>/)
  assert.match(overview,/data-portrait-pick="1"/)
  const group=portraitRows(people,profiles,'A')
  assert.deepEqual(totals(group[0]),[1,1,1,0,1])
  const detail=portraitContent(group,group[0],{...helpers,club:'A'})
  assert.match(detail,/所参与活动的集体荣誉 · 联合赛/)
  assert.match(detail,/省级 · 协会/)
  assert.match(detail,/&lt;奖项>/)
  assert.doesNotMatch(detail,/<奖项>|最佳个人|待参加/)
  const tennis=portraitRows(people,profiles,'B')
  const other=portraitContent(tennis,tennis[0],{...helpers,club:'B'})
  assert.match(other,/最佳个人[\s\S]+个人荣誉/)
  assert.doesNotMatch(other,/分组训练|集体荣誉/)
})

test('演示场次展示日期、时段、报名和实际参与，旧数据、空名单和仅台账无个人信息泄露',async t=>{
  const {portraitRows,portraitContent}=await import('../public/member-portrait.js')
  const {rosterRows,clubRoster}=await import('../public/roster.js')
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  seedReviewExamples(s)
  const data=snapshot(s,'M004')
  const vm={clubs:data.clubs,ctx:{data}}
  const people=clubRoster(rosterRows(vm),'C21').rows
  const rows=portraitRows(people,data.memberProfiles,'C21')
  assert.equal(rows.filter(p=>p.trainingVisits).length,8)
  const person=rows.find(p=>p.trainingVisits&&p.activitySignups&&!p.activityVisits)
  const html=portraitContent(rows,person,helpers)
  assert.match(html,/合唱分声部排练[\s\S]*2026-12-16 · 10:30–12:00[\s\S]*已参与/)
  assert.match(html,/合唱体验公开课[\s\S]*已报名[\s\S]*未签到/)
  const legacy=portraitRows(people,undefined,'C21')
  assert.match(portraitContent(legacy,legacy[0],helpers),/暂无报名或参与记录/)
  const ledger=portraitRows(rosterRows({...vm,official:true}),data.memberProfiles,'')
  assert.equal(ledger.length,0)
  assert.doesNotMatch(portraitContent(ledger,null,helpers),/合唱分声部排练|M005/)
})
