'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')

async function fixture(t){
  const {trainingRecords,totals}=await import('../public/training-totals.js')
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  // 虚构月报刻意保留三月两队、四月单队的组合，便于检测筛选条件是否丢失。
  s.seed.club.find(c=>c.id==='C02').name='示例拔河俱乐部'
  s.seed.training_month=[
    ['C02',1,4,6,40],
    ['C02',3,3,6,36],
    ['C21',1,2,4,24],
    ['C21',3,1,2,15],
    ['C21',4,5,10,65]
  ].map(([club_id,month,sessions,hours,attendances],i)=>({
    id:club_id+'-'+month,club_id,year:2026,month,sessions,hours,attendances,
    cost:null,source_row:i+2,数据来源:'台账导入'
  }))
  const state=()=>snapshot(s,'M004')
  const metrics=rows=>{
    const {sessions,hours,attendances}=totals(rows)
    return [sessions,hours,attendances]
  }
  return {s,state,trainingRecords,metrics}
}

test('管理员全年训练统计与看板一致，每个已录入俱乐部可单独核对',async t=>{
  const {state,trainingRecords,metrics}=await fixture(t)
  const {trainingHub:hub,clubs,stats}=state()
  assert.deepEqual(metrics(trainingRecords(hub)),[stats.sessions,stats.hours,stats.attendances])
  for(const c of clubs.filter(c=>c.sessions)){
    const rows=trainingRecords(hub,{club:c.id})
    assert.ok(rows.every(r=>r.club_id===c.id))
    assert.deepEqual(metrics(rows),[c.sessions,c.hours,c.attendances],c.name)
  }
  assert.deepEqual(metrics(trainingRecords(hub,{club:'C02'})),[7,12,76])
})

test('点 4 月只显示 4 月，切换俱乐部或月份时两项条件同时生效',async t=>{
  const {state,trainingRecords,metrics}=await fixture(t)
  const {trainingHub:hub}=state()
  const april=trainingRecords(hub,{month:'4'})
  assert.deepEqual(april.map(r=>[r.club_id,r.month]),[['C21',4]])
  assert.deepEqual(metrics(april),[5,10,65])
  assert.deepEqual(trainingRecords(hub,{month:4,club:'C21'}),april)
  assert.deepEqual(trainingRecords(hub,{month:'4',club:'C02'}),[])
  assert.deepEqual(trainingRecords(hub,{month:7}),[])
  assert.deepEqual(metrics(trainingRecords(hub,{month:3,club:'C02'})),[3,6,36])
  assert.deepEqual(metrics(trainingRecords(hub,{month:'3',club:''})),[4,8,51])
  assert.deepEqual(metrics(trainingRecords(hub,{month:'',club:'C21'})),[8,16,104])
})

function completeSession(s){
  perform(s,{role:'M002',action:'notify'})
  const target={role:'M001',kind:'training',id:1}
  perform(s,{...target,action:'roster.signup'})
  perform(s,{...target,action:'attendance.sign'})
  perform(s,{role:'M002',action:'training.complete',sessionId:1,
    coachProof:{name:'陈老师',image:require('./fixtures/coach-photo.cjs')}})
}

test('含演示仅追加下半年已完成场次，切回仅台账不带入演示签到',async t=>{
  const {s,state,trainingRecords,metrics}=await fixture(t)
  const scope={club:'C21',month:'12'}
  assert.deepEqual(trainingRecords(state().trainingHub,scope),[])
  completeSession(s)
  const {trainingHub:hub,stats,official}=state()
  const rows=trainingRecords(hub,scope)
  assert.deepEqual(rows.map(r=>r.sessionId),[1])
  assert.deepEqual(metrics(rows),[1,2,1])
  assert.deepEqual(trainingRecords(hub,{...scope,official:true}),[])
  assert.deepEqual(trainingRecords(hub,{...scope,club:'C01'}),[])
  for(const [onlyLedger,expected] of [[true,official],[false,stats]]){
    assert.deepEqual(metrics(trainingRecords(hub,{official:onlyLedger})),
      [expected.sessions,expected.hours,expected.attendances])
  }
  const overlap={...hub,rows:[...hub.rows,{...rows[0],month:4}]}
  assert.deepEqual(metrics(trainingRecords(overlap,{month:'4'})),[5,10,65])
})

// Drive the same data attributes and handlers as the dashboard and training dialog.
async function screen(t,data){
  const {renderAdmin}=await import('../public/admin.js')
  const {openTraining}=await import('../public/training.js')
  const ctx={role:'M004',data,esc:String,money:n=>n==null?'未填':String(n/100),roleButton:()=>''}
  const shell={querySelector:()=>({addEventListener(){}}),addEventListener(type,fn){this[type]=fn}}
  let dialog
  globalThis.location={href:'http://localhost/?role=M004'}
  globalThis.document={createElement:tag=>tag==='dialog'?dialog:shell,body:{append(){}}}
  t.after(()=>{delete globalThis.document;delete globalThis.location})
  renderAdmin({replaceChildren(){}},ctx)
  function open(params={}){
    const official=shell.innerHTML.includes('data-source="official" aria-pressed="true"')
    const listeners={}
    dialog={
      classList:{toggle(){}},setAttribute(){},showModal(){},
      querySelector:key=>key==='.tr-body'?{scrollTop:0}:null,
      addEventListener:(type,fn)=>(listeners[type]??=[]).push(fn),
      async click(tr,extra={}){
        const button={dataset:{tr,...extra}}
        for(const fn of listeners.click)await fn({target:{closest:key=>key==='[data-tr]'?button:null}})
      },
      change(filter,value){
        const attr='data-filter-'+filter
        assert.ok(this.innerHTML.includes(attr))
        const target={value,hasAttribute:key=>key===attr,matches:sel=>sel.includes('['+attr+']')}
        for(const fn of listeners.change)fn({target})
      },
      get summary(){
        const panel=this.innerHTML.match(/<dl[^>]*data-stats-summary[^>]*>([\s\S]+?)<\/dl>/)?.[1]
        assert.ok(panel,'应显示训练统计汇总')
        return [...panel.matchAll(/<dd[^>]*>([\s\S]+?)<\/dd>/g)].map(m=>m[1].replace(/<[^>]*>|,/g,'').trim())
      },
      get detail(){return this.innerHTML.split('class="ts-detail"')[1]}
    }
    openTraining({...ctx,official},'sessions',params)
    return dialog
  }
  return {shell,open}
}

test('管理员训练入口唯一，看板训练明细和月份数据点直接打开统计',async t=>{
  const {state}=await fixture(t)
  const data=state()
  const {shell,open}=await screen(t,data)
  const nav=shell.innerHTML.match(/<nav\b[\s\S]*?<\/nav>/)[0]
  assert.equal(nav.match(/data-module="sessions"/g).length,1)
  assert.match(nav,/训练管理/)
  assert.doesNotMatch(nav,/data-open="honor"|荣誉记录/)
  assert.match(shell.innerHTML,/荣誉分布[\s\S]*data-open="honor"/)
  for(const name of ['trainingReview','suppliers'])assert.ok(nav.includes('data-module="'+name+'"'))
  assert.doesNotMatch(shell.innerHTML,/data-module="attendanceLog"|签到统计/)
  assert.ok(!nav.includes('data-module="coaches"'))
  assert.doesNotMatch(shell.innerHTML,/data-open="training"/)
  assert.match(open().innerHTML,/tr-active[^>]*data-tab="list"/)
  const dashboardLink=month=>{
    const entry=[...shell.innerHTML.matchAll(/<button[^>]+data-module="sessions"[^>]*>/g)]
      .find(m=>m[0].includes('data-stats-month="'+month+'"'))
    assert.ok(entry,'看板未提供相应统计入口 '+month)
    const panel=open({statsMonth:entry[0].match(/data-stats-month="([^"]*)"/)[1]})
    assert.match(panel.innerHTML,/‹ 返回年度看板/)
    assert.match(panel.innerHTML,/训练管理/)
    assert.match(panel.innerHTML,/tr-active[^>]*data-tab="stats"/)
    return panel
  }
  const all=dashboardLink('')
  assert.deepEqual(all.summary.slice(0,3),[data.stats.sessions,data.stats.hours,data.stats.attendances].map(String))
  const teams=all.innerHTML.split('class="ts-clubs"')[1].split('</section>')[0]
  for(const c of data.clubs)assert.ok(teams.includes('data-club="'+c.id+'"'),c.name)
  const april=dashboardLink('4')
  assert.deepEqual(april.summary,['5','10','65','未填','未填'])
  assert.match(april.detail,/第\s*6\s*行/)
  assert.doesNotMatch(april.detail,/拔河俱乐部|周四合唱排练/)
})

test('筛选月份和俱乐部相互保留，左侧可切换俱乐部并一键重置',async t=>{
  const {state}=await fixture(t)
  const data=state()
  const {open}=await screen(t,data)
  const panel=open({statsClub:'C02'})
  assert.deepEqual(panel.summary.slice(0,3),['7','12','76'])
  panel.change('month','3')
  assert.deepEqual(panel.summary.slice(0,3),['3','6','36'])
  assert.match(panel.innerHTML,/data-tr="statsClub"[^>]*data-club="C21"/)
  await panel.click('statsClub',{club:'C21'})
  assert.deepEqual(panel.summary.slice(0,3),['1','2','15'])
  panel.change('club','')
  assert.deepEqual(panel.summary.slice(0,3),['4','8','51'])
  panel.change('club','C02')
  panel.change('month','4')
  assert.doesNotMatch(panel.detail,/第\s*6\s*行|65/)
  assert.match(panel.innerHTML,/data-tr="resetStats"/)
  await panel.click('resetStats')
  assert.deepEqual(panel.summary.slice(0,3),[data.stats.sessions,data.stats.hours,data.stats.attendances].map(String))
  assert.match(panel.detail,/data-tr="statsMonth"[^>]+data-month="4"/)
  await panel.click('statsMonth',{month:'4'})
  assert.deepEqual(panel.summary.slice(0,3),['5','10','65'])
})

test('统计旧链接保留俱乐部与月份筛选，重置保留角色和面板参数',async t=>{
  const {state}=await fixture(t)
  const {open}=await screen(t,state())
  const statsUrl=new URL('http://localhost/?role=M004&panel=training&month=04&club=C21')
  globalThis.history={replaceState(_state,_title,url){globalThis.location.href=String(url)}}
  t.after(()=>{delete globalThis.history})
  const panel=open({statsUrl,statsClub:statsUrl.searchParams.get('club'),statsMonth:statsUrl.searchParams.get('month')})
  assert.deepEqual(panel.summary,['5','10','65','未填','未填'])
  panel.change('month','3')
  assert.equal(location.href,'http://localhost/?role=M004&panel=training&month=3&club=C21')
  await panel.click('resetStats')
  assert.equal(location.href,'http://localhost/?role=M004&panel=training')
  assert.deepEqual(open({statsMonth:'13',statsClub:'unknown'}).summary,panel.summary)
})

test('从统计打开已完成场次可查签到与成本，仅台账模式只读并剔除演示数据',async t=>{
  const {s,state}=await fixture(t)
  completeSession(s)
  perform(s,{role:'M004',action:'training.cost',sessionId:1,venueFee:15000,instructionFee:0,otherCost:0})
  const data=state()
  const {shell,open}=await screen(t,data)
  const scope={statsMonth:'12',statsClub:'C21'}
  const demo=open(scope)
  assert.deepEqual(demo.summary,['1','2','1','1','150'])
  assert.match(demo.detail,/演示数据/)
  assert.match(demo.detail,/data-tr="detail"[^>]*data-id="1"/)
  await demo.click('detail',{id:'1'})
  assert.match(demo.innerHTML,/场次详情[\s\S]*签到明细[\s\S]*本场成本/)
  await demo.click('back')
  assert.deepEqual(demo.summary,['1','2','1','1','150'])
  await demo.click('resetStats')
  assert.deepEqual(demo.summary.slice(3),['未填','150（部分）'])
  assert.match(demo.innerHTML,/不按 0 元计算/)
  for(const [source,expected] of [['official',data.official],['all',data.stats]]){
    await shell.click({target:{closest:()=>({dataset:{source}})}})
    const official=source==='official'
    assert.equal(shell.innerHTML.includes('data-stats-month="12"'),!official)
    const panel=open(official?{}:{statsMonth:''})
    assert.deepEqual(panel.summary.slice(0,3),[expected.sessions,expected.hours,expected.attendances].map(String))
    if(official){
      assert.deepEqual([...panel.innerHTML.matchAll(/data-tab="(\w+)"/g)].map(m=>m[1]),['stats'])
      assert.doesNotMatch(panel.innerHTML,/data-tr="detail"|周四合唱排练|保存成本/)
      assert.equal(panel.summary[4],'未填')
    }else assert.equal(panel.summary[4],'150（部分）')
  }
})
