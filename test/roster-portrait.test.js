'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {seedReviewExamples}=require('../review-examples')
const helpers={count:String,esc:v=>String(v).replaceAll('<','&lt;'),icon:()=>'',names:new Map([['A','合唱俱乐部'],['B','网球俱乐部']])}
function fixture(t){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T12:00:00+08:00'))
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  // 仅在测试中分配虚构的组织关系，覆盖单一组织、文体双栖和其他组织。
  s.seed.organization=[{id:'S',name:'体协'},{id:'A',name:'文联'},{id:'X',name:'其他组织'}]
  for(const c of s.seed.club)c.org_id=['C19','C21','C23'].includes(c.id)?'A':c.id==='C30'?'X':'S'
  seedReviewExamples(s)
  const data=snapshot(s,'M004')
  return {clubs:data.clubs,stats:data.stats,ctx:{data,esc:helpers.esc}}
}

test('会员画像按编号归集，联合活动只计一次，俱乐部筛选同时作用于报名、实际参与和荣誉',async()=>{
  const {portraitRows,portraitContent}=await import('../public/member-portrait.js')
  const people=[{id:'1',name:'同名'},{id:'2',name:'同名'},{id:'3',name:'未参与'}]
  const profiles={
    1:{
      activities:[
        {id:'a',title:'联合赛',clubIds:['A','B'],registered:true,attended:true},
        {id:'b',title:'网球邀请赛',clubIds:['B'],registered:true,attended:false}],
      trainings:[{id:5,title:'分组训练',clubIds:['A'],registered:true,attended:false}],
      honors:[
        {name:'<奖项>',clubIds:['A'],activityName:'联合赛',personal:false,level:'省级',issuer:'协会'},
        {name:'最佳个人',clubIds:['B'],activityName:'联合赛',personal:true}]
    },
    2:{activities:[{id:'a',title:'联合赛',clubIds:['A','B'],registered:false,attended:true}]}
  }
  const totals=p=>[p.activitySignups,p.activityVisits,p.trainingSignups,p.trainingVisits,p.honors.length]
  const rows=portraitRows([...people,people[0]],profiles,'')
  assert.deepEqual(rows.map(totals),[[2,1,1,0,2],[0,1,0,0,0],[0,0,0,0,0]])
  assert.deepEqual(rows.map(p=>p.tier),['核心骨干','常态活跃','沉睡待激活'])
  assert.equal(rows[1].activityRate,null)
  const overview=portraitContent(rows,null,helpers)
  assert.match(overview,/群体画像/)
  assert.match(overview,/不含上半年未到个人的月度汇总台账/)
  assert.match(overview,/data-portrait-tier="沉睡待激活"/)
  assert.match(overview,/data-portrait-pick="1"/)
  const group=portraitRows(people,profiles,'A')
  assert.deepEqual(totals(group[0]),[1,1,1,0,1])
  const detail=portraitContent(group,group[0],{...helpers,club:'A'})
  assert.match(detail,/所参与活动的集体荣誉 · 联合赛/)
  assert.match(detail,/省级 · 协会/)
  assert.match(detail,/&lt;奖项>/)
  assert.doesNotMatch(detail,/<奖项>|最佳个人|网球邀请赛/)
  const tennis=portraitRows(people,profiles,'B')
  const other=portraitContent(tennis,tennis[0],{...helpers,club:'B'})
  assert.match(other,/最佳个人[\s\S]+个人荣誉/)
  assert.doesNotMatch(other,/分组训练|所参与活动的集体荣誉|&lt;奖项>/)
})

test('演示场次展示日期、时段、报名和实际参与，旧数据、空名单和仅台账无个人信息泄露',async t=>{
  const {portraitRows,portraitContent}=await import('../public/member-portrait.js')
  const {rosterRows,clubRoster}=await import('../public/roster.js')
  const vm=fixture(t),{data}=vm.ctx
  const people=clubRoster(rosterRows(vm),'C21').rows
  const rows=portraitRows(people,data.memberProfiles,'C21')
  assert.equal(rows.filter(p=>p.trainingVisits).length,8)
  const person=rows.find(p=>p.trainingVisits&&p.activitySignups&&!p.activityVisits)
  const html=portraitContent(rows,person,{...helpers,club:'C21'})
  assert.match(html,/合唱分声部排练[\s\S]*2026-12-16 · 10:30–12:00[\s\S]*已参与/)
  assert.match(html,/合唱体验公开课[\s\S]*已报名[\s\S]*待参加/)
  assert.deepEqual([person.activityRate,person.trainingRate,person.risk],[0,1,false])
  assert.match(html,/12 月 · 报名 2 场 · 实到 1 场/)
  assert.match(html,/4 月 · 报名 0 场 · 实到 0 场/)
  const legacy=portraitRows(people,undefined,'C21')
  assert.match(portraitContent(legacy,legacy[0],helpers),/暂无报名或参与记录/)
  const ledger=portraitRows(rosterRows({...vm,official:true}),data.memberProfiles,'')
  assert.equal(ledger.length,0)
  assert.doesNotMatch(portraitContent(ledger,null,helpers),/合唱分声部排练|M005/)
})

test('全会与单会以实名会籍去重，保留组织及跨会结构，单会只看本会行为',async t=>{
  const {portraitRows,portraitContent}=await import('../public/member-portrait.js')
  const {rosterRows}=await import('../public/roster.js')
  const vm=fixture(t),{data}=vm.ctx
  const people=rosterRows(vm)
  const group=club=>portraitRows(people,data.memberProfiles,club)
  const all=group(''),choir=group('C21'),tennis=group('C07')
  const tally=(rows,key)=>Object.fromEntries(Object.entries(Object.groupBy(rows,p=>p[key])).map(([k,v])=>[k,v.length]))
  assert.deepEqual(tally(all,'interest'),{仅体协:168,仅文联:23,文体双栖:1,其他:8})
  assert.deepEqual(tally(all,'clubCount'),{1:159,2:34,3:6,5:1})
  assert.deepEqual(tally(choir,'crossClub'),{true:1,false:12})
  assert.deepEqual(tally(tennis,'crossClub'),{true:1,false:7})
  const member=rows=>rows.find(p=>p.id==='M001')
  assert.equal(member(choir).interest,'文体双栖')
  assert.equal(member(choir).clubCount,5)
  assert.deepEqual([all,choir,tennis].map(rows=>member(rows).postCount),[1,0,1])
  assert.deepEqual([all,choir,tennis].map(rows=>member(rows).tier),['轻度参与','沉睡待激活','轻度参与'])
  assert.deepEqual([all,choir,tennis].map(rows=>rows.reduce((n,p)=>n+p.trainingVisits,0)),[8,8,0])
  const names=new Map(data.clubs.map(c=>[c.id,c.name]))
  const html=portraitContent(choir,null,{...helpers,names,club:'C21'})
  assert.match(html,/合唱俱乐部 · 2026 年/)
  assert.match(html,/本会专一/)
  assert.match(html,/关联俱乐部/)
})

test('梯队按实际贡献优先分层，标签和履约率区分待参加、已缺席与无报名',async()=>{
  const {portraitMetrics:metrics}=await import('../public/portrait-metrics.js')
  const {portraitContent,portraitRows}=await import('../public/member-portrait.js')
  const visit={registered:true,attended:true,ended:true}
  const future={registered:true,attended:false,ended:false}
  const missed={...future,ended:true,title:'已结束排练'}
  const cases=[
    [{activities:[visit],trainings:[visit]},'核心骨干','高履约'],
    [{trainings:[visit,visit,visit]},'核心骨干','参与训练'],
    [{honors:[{personal:true}]},'核心骨干','荣誉主力'],
    [{teaching:[{hours:2}]},'核心骨干','授课贡献'],
    [{activities:[visit,visit]},'常态活跃','高履约'],
    [{trainings:[{...visit,trial:true}]},'常态活跃','跨队体验'],
    [{activities:[future]},'轻度参与','已报名'],
    [{merit:{daily:1}},'轻度参与','日常签到'],
    [{community:[{kind:'like'}]},'轻度参与','社区活跃'],
    [{},'沉睡待激活','待激活']
  ]
  for(const [input,tier,tag] of cases){
    const p=metrics(input)
    assert.equal(p.tier,tier,tag)
    assert.ok(p.tags.includes(tag),tag)
    assert.ok(p.tags.length>=2&&p.tags.length<=4)
  }
  const low=metrics({activities:[visit,missed],trainings:[visit,missed,missed]})
  assert.deepEqual([low.activityRate,low.trainingRate,low.risk],[.5,1/3,true])
  assert.ok(low.tags.includes('待跟进履约'))
  assert.equal(metrics({activities:[visit,missed]}).risk,false)
  assert.equal(metrics({trainings:[future]}).risk,false)
  const [row]=portraitRows([{id:'1',name:'会员'}],{1:{trainings:[missed]}})
  assert.deepEqual([row.activityRate,row.trainingRate],[null,0])
  const detail=portraitContent([row],row,helpers).replace(/<[^>]+>/g,'')
  assert.match(detail,/履约率\s*—/)
  assert.match(detail,/履约率\s*0%/)
  assert.match(detail,/已结束排练[\s\S]*未签到/)
})

test('按会缩小积分、提名、资质、最近活跃范围，跨队体验访客只计实际来访人数',async()=>{
  const {portraitRows,visitors}=await import('../public/member-portrait.js')
  const a={clubIds:['A']},b={clubIds:['B']}
  const trial={...a,trial:true,registered:true,attended:true}
  const profiles={
    1:{asOf:'2026-12-17',affiliations:[{id:'A',joinedAt:'2026-01-02'},{id:'B',joinedAt:'2026-02-01'}],
      activities:[{...a,attended:true,points:10,attendedAt:'2026-04-03'}],
      trainings:[{...b,attended:true,points:2,attendedAt:'2026-11-07'}],
      certificates:[a],roleLinks:[{...a,name:'内部教练'}],teaching:[{...a,hours:2,date:'2026-10-07'}],
      merit:{clubId:'A',points:13,daily:1,lastDaily:'2026-12-16',status:'待审核'}},
    2:{activities:[trial],trainings:[trial]},
    3:{activities:[{...trial,attended:false}]}
  }
  assert.equal(visitors(profiles,'A'),1)
  assert.equal(visitors(profiles,'B'),0)
  const [all,first,second]=['','A','B'].map(club=>portraitRows([{id:'1',name:'会员'}],profiles,club)[0])
  assert.deepEqual([all,first,second].map(p=>[p.points,p.dailyCount,p.lastActiveAt,p.meritStatus]),[
    [13,1,'2026-12-16','已提名'],[10,null,'2026-10-07','已提名'],[2,null,'2026-11-07','未提名']
  ])
  assert.equal(second.joinedAt,'2026-02-01')
  assert.equal(first.joinedAt,all.joinedAt)
  assert.ok(first.tags.includes('持证教练'))
  assert.deepEqual([second.certificateCount,second.teachingHours,second.roles],[0,0,['普通会员']])
})

// Use renderRoster's actual delegated click/change handlers, keeping the fixture
// limited to the browser elements touched by the roster in this interaction.
async function screen(vm){
  const {renderRoster}=await import('../public/roster.js')
  const nodes=new Map()
  const root={
    addEventListener(type,fn){this[type]=fn},
    querySelectorAll(){return []},
    querySelector(key){
      if(key==='.yr-line[aria-pressed=true]')return null
      if(!nodes.has(key))nodes.set(key,{dataset:{},focus(){},querySelector(){return null}})
      return nodes.get(key)
    }
  }
  renderRoster(root,vm,{scope:'all',query:'',clubQuery:'',page:1},{...helpers,segments:()=>''})
  const panel=root.querySelector('.yr-portrait-content')
  return {
    root,panel,
    members:()=>[...panel.innerHTML.matchAll(/data-portrait-pick="([^"]+)"/g)].map(m=>m[1]),
    click(dataset){
      const kind=dataset.portraitSlice?'[data-portrait-slice]':'button'
      root.click({target:{closest:selector=>selector===kind?{dataset,matches:()=>false}:null}})
    }
  }
}

test('群体图表筛选联动会员明细，查看单人后保留筛选，重复点击取消，台账模式不提供画像',async t=>{
  const vm=fixture(t)
  const {root,panel,click,members}=await screen(vm)
  assert.match(root.innerHTML,/data-portrait-open/)
  click({portraitOpen:''})
  assert.equal(members().length,200)
  assert.match(panel.innerHTML,/data-portrait-slice="常态活跃"/)
  click({portraitSlice:'常态活跃'})
  assert.equal(members().length,8)
  click({portraitTier:'常态活跃'})
  assert.equal(members().length,200)
  click({portraitTalent:'coaches'})
  assert.deepEqual(members(),['M003'])
  click({portraitPick:'M003'})
  assert.match(panel.innerHTML,/单人画像[\s\S]*陈老师[\s\S]*内部教练/)
  assert.match(panel.innerHTML,/授课 1 场 · 2 课时/)
  click({portraitPick:''})
  assert.deepEqual(members(),['M003'])
  click({portraitTier:'常态活跃'})
  assert.deepEqual(members(),[])
  click({portraitClear:''})
  panel.onchange({target:{value:'跨会会员',matches:key=>key==='[data-portrait-tag]'}})
  assert.equal(members().length,41)
  click({portraitClear:''})
  click({portraitRecorded:'recorded'})
  assert.equal(members().length,90)
  click({portraitRecorded:'all'})
  assert.equal(members().length,200)
  const ledger=await screen({...vm,official:true})
  assert.doesNotMatch(ledger.root.innerHTML,/data-portrait-open|会员画像/)
  ledger.click({portraitPerson:'M003'})
  assert.equal(ledger.panel.innerHTML,undefined)
})
