import {renderRoster} from './roster.js'
import {outsideBadge,phoneLink} from './session-roster.js'
import {renderCircleAdmin} from './circle-admin.js'
import {walletPanel,exportBudget} from './budget.js'
import {settlementPanel,settlementForm,bindSettlement} from './admin-settlement.js'
import {showFeeProof} from './lesson-fees.js'
import {ledgerModel,ledgerPanel,bindLedger,ledgerForm,bindLedgerForm,archiveDetail,ledgerStatus} from './admin-ledger.js'
import {eventInfo,bindEventFiles} from './event-extra.js'
import {importPanel,bindImport,reportLink} from './admin-publicity.js'
// Annual dashboard and drill-downs all use the same immutable server snapshot.
const strokes = {
  plus:'M12 5v14M5 12h14',download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  camera:'M3 8a2 2 0 0 1 2-2h3l2-3h4l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  review:'M9 5H6a2 2 0 0 0-2 2v13a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8 14l3 3 5-6',
  calendar:'M6 5h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3M8 3v4m8-4v4M3 10h18M8 15h3',
  wallet:'M20 8H5.5A2.5 2.5 0 1 1 5 3h12v5M3 5v13a2 2 0 0 0 2 2h15V8M21 12h-5a2 2 0 1 0 0 4h5z',
  training:'M3 12h4l3-8 4 16 3-8h4',
  clubs:'M2 21h20M4 21V5l10-2v18m0-13 6 2v11M8 8h2m-2 4h2m-2 4h2',
  users:'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M13.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4a4 4 0 0 1 0 7m1 4a4 4 0 0 1 3 4v2',
  honor:'M6 4h12v5a6 6 0 0 1-12 0zM6 6H2q0 6 5 6m11-6h4q0 6-5 6m-5 3v5m-4 1h8',
  media:'M4 7h6l9-4v16l-9-4H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2M7 15l2 6h4l-2-6M21 9v4M10 7v8',
  summary:'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4Z',
  refresh:'M20 10a8 8 0 1 0 0 5m0-11v6h-6',
  right:'M9 6l6 6-6 6', back:'M15 6l-6 6 6 6', down:'M6 9l6 6 6-6',
  close:'M6 6l12 12M6 18 18 6', check:'M4 12l5 5L20 6',
  arrow:'M4 12h16m-6-6 6 6-6 6', search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 12v4m0-8v.4',
  copy:'M8 8h13v13H8zM4 16H3V3h13v1', money:'M7 4l5 7 5-7M6 11h12M6 16h12M12 11v10',
  note:'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h4'
}

function icon(name, size=19) {
  return `<svg class="yd-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${strokes[name]}"/></svg>`
}

const brand = `<svg aria-hidden="true" width="40" height="40" viewBox="0 0 44 44">
  <defs><linearGradient id="yd-flame" x1="0" x2="0.7" y1="0" y2="1"><stop stop-color="#ff9940"/><stop offset="1" stop-color="#ff5122"/></linearGradient></defs>
  <path fill="url(#yd-flame)" d="M3 11Q15 11 22 25Q27 12 42 7L26 39H16Q14 25 3 11Z"/>
  <circle cx="21" cy="9" r="6.8" fill="#ff7629"/>
  <path fill="#ffb343" d="M2 21Q10 25 13 39H6Q7 32 2 21Z"/>
</svg>`

// Cropped track illustration in the balance card.
const track = `<svg class="yd-track" aria-hidden="true" viewBox="0 0 240 128" preserveAspectRatio="xMidYMid slice">
  <defs><linearGradient id="yd-sun" x2="0" y2="1"><stop stop-color="#ffe0a1"/><stop offset="1" stop-color="#ff9847"/></linearGradient></defs>
  <circle cx="185" cy="48" r="30" fill="url(#yd-sun)"/>
  <path d="M0 129Q78 50 155 63T258 27V150H0" fill="#ff712d"/>
  <path d="M255 57Q123 43 104 111T43 144" fill="none" stroke="#fa5022" stroke-width="44"/>
  ${[0,1,2,3,4,5].map(i=>`<path d="M265 ${42+i*8}Q${138+i*11} ${28+i*6} ${85+i*10} 103T-20 ${173+i*12}" stroke="#ffe2ba" stroke-opacity=".55" stroke-width="1.2" fill="none"/>`).join('')}
  <g stroke="#fff8dc" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="146" cy="33" r="5" fill="#fff8dc"/>
    <path d="M120 44l10-6 10 6-12 18-13 2-13-9m37-10 7 9 13-7m-29 13 14 6-8 18" stroke-width="5" fill="none"/>
    <path d="M138 40Q132 40 124 60L131 65 144 48Q145 43 138 40Z" fill="#fff8dc"/>
  </g>
</svg>`

const labels = {
  dashboard:'年度看板', review:'审核中心', settlement:'结算处理', settle:'办理结算', calendar:'活动台账', wallet:'年度预算',
  clubs:'俱乐部', users:'俱乐部与会员', honor:'年度荣誉明细', media:'宣传报道', mediaImport:'导入报道链接',
  summary:'AI 年度总结', event:'活动详情', info:'数据说明', ledgerAdd:'新增台账'
}
const reviewTypes = ['待审批','已审批']
const chartTypes = {sessions:['训练次数','次'],hours:['训练课时','课时'],attendances:['参训人次','人次']}
const count = n => n == null ? '未填' : n.toLocaleString('zh-CN')
const rowSource = row => row.source_sheet ? `${row.source_sheet}${row.source_row ? ` · 第 ${row.source_row} 行` : ''}` : '台账导入'
const isCounted = e => !['待审批','已驳回'].includes(e.status)
const needsReview = e => e.status==='待审批'
const stateTag = status => {
  const tone = needsReview({status}) || status==='待结算' ? 'hot' :
    ['报名中','已结算','已报名'].includes(status) ? 'ok' :
    status==='已驳回' ? 'bad' : 'muted'
  return `<span class="yd-tag yd-${tone}">${status}</span>`
}
// 照片报备没有预算和审批，单独标出来，方便总部识别补报的小活动。
const eventTag = (e,status=e.status) => e.photoReport?'<span class="yd-tag yd-photo">照片报备</span>':stateTag(status)
const sourceTag = demo => `<span class="yd-tag ${demo?'yd-demo':'yd-muted'}">${demo?'演示数据':'台账导入'}</span>`
const nothing = text => `<div class="yd-empty">${icon('note',27)}${text}</div>`
const compare = (a,b) => b[1]-a[1] || a[0].localeCompare(b[0],'zh-CN')
function groupCount(rows,key) {
  const groups = new Map()
  for (const r of rows) {
    const name = r[key] || '未分级'
    groups.set(name, (groups.get(name)||0) + 1)
  }
  return [...groups].sort(compare)
}
function table(headers, rows, empty='当前范围暂无记录') {
  if (!rows.length) return nothing(empty)
  return `<div class="yd-scroll"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row=>`<tr>${row.map((cell,i)=>`<td data-label="${headers[i]}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}
function block(title, contents) {
  return `<section class="yd-block"><h3>${title}</h3>${contents}</section>`
}
function drillTarget(page,month='',club=''){
  return page==='training'?`data-module="sessions" data-stats-month="${month}" data-stats-club="${club}"`:`data-open="${page}"`
}
function panelHead(title, open, caption='明细') {
  return `<header class="yd-panel-title"><h2>${title}</h2><button class="yd-link" ${drillTarget(open)}>${caption}${icon('right',15)}</button></header>`
}
function facts(pairs) {
  return `<dl class="yd-facts">${pairs.map(([key,value])=>`<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>`
}
function segments(options, prop, active) {
  return `<div class="yd-segment">${options.map(([value,title])=>`<button data-${prop}="${value}" aria-pressed="${value===active}">${title}</button>`).join('')}</div>`
}
function search(phrase) {
  return `<label class="yd-search">${icon('search',18)}<input type="search" placeholder="${phrase}" aria-label="${phrase}" autocomplete="off" maxlength="100"></label>`
}

function monthlyChart(stats,key) {
  const months=stats.monthly.filter(m=>m[key]!=null && m.source!=='未填')
  if (!months.length) return nothing('暂无训练数据')
  const max=Math.max(...months.map(m=>m[key]),1)
  const pow=10**Math.floor(Math.log10(max/4))
  const step=Math.ceil(max/(4*pow))*pow
  const values=months.map((m,i)=>({
    ...m, x:months.length===1 ? 50 : i*100/(months.length-1), y:100-100*m[key]/(4*step)
  }))

  // Connect adjacent months only. Later, isolated sessions get their own point.
  const parts=[]
  for (const v of values) {
    const prev=parts.at(-1)?.at(-1)
    if (!prev || +prev.month+1!==+v.month) parts.push([])
    parts.at(-1).push(v)
  }
  const paths=parts.map(points=>{
    let d=`M ${points[0].x} ${points[0].y}`
    points.slice(1).forEach((p,i)=>{
      const middle=(points[i].x+p.x)/2
      d+=` C ${middle} ${points[i].y}, ${middle} ${p.y}, ${p.x} ${p.y}`
    })
    return `<path d="${d} L ${points.at(-1).x} 100 H ${points[0].x} Z" fill="url(#yd-area)"/>
      <path d="${d}" fill="none" stroke="#ff6a33" vector-effect="non-scaling-stroke" stroke-width="3"/>`
  }).join('')
  return `<div class="yd-chart">
    ${[0,1,2,3,4].map(i=>`<div class="yd-gridline" style="bottom:${i*25}%"><span>${count(step*i)}</span></div>`).join('')}
    <svg preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true"><defs>
      <linearGradient id="yd-area" x2="0" y2="1"><stop stop-color="#ff934f" stop-opacity=".4"/><stop offset="1" stop-color="#ffb35f" stop-opacity=".04"/></linearGradient>
    </defs>${paths}</svg>
    ${values.map(m=>`<button ${drillTarget('training',m.month)} style="left:${m.x}%;--yd-height:${m.y}%"
      aria-label="${m.month}月${chartTypes[key][0]} ${m[key]} ${chartTypes[key][1]}，${m.source}">
      <i class="${m.source==='演示数据'?'is-demo':''}"><b>${count(m[key])}</b></i><span>${m.month}月</span>
    </button>`).join('')}
  </div>`
}

function trainingPanel(stats,key) {
  return `${panelHead('月度训练','training','训练明细')}
    <div class="yd-values">${Object.entries(chartTypes).map(([k,[label]])=>`<button data-chart="${k}" aria-pressed="${key===k}">
      <span>${label}</span><strong>${count(stats[k])}</strong>
    </button>`).join('')}<span class="yd-caption">${stats.monthly.some(m=>m.source==='演示数据')?'<i></i> 台账导入　<i></i> 演示数据':'仅展示已填月份'}</span></div>
    ${monthlyChart(stats,key)}`
}

function honorPanel({ctx:{esc},honors,stats}) {
  let groups=groupCount(honors,'level')
  if(groups.length>4) {
    const ungraded=groups.filter(g=>g[0]==='未分级')
    const levels=groups.filter(g=>g[0]!=='未分级')
    const cutoff=3-ungraded.length
    const other=levels.slice(cutoff).reduce((n,g)=>n+g[1],0)
    groups=[...levels.slice(0,cutoff),...ungraded,['其他级别',other]]
  }
  let offset=0
  const slices=groups.map(([,value],i)=>{
    const start=offset, size=value/stats.honors*100
    offset+=size
    return `<circle cx="60" cy="60" r="50" fill="none" stroke="var(--yd-series${i%5})" stroke-width="16" pathLength="100" stroke-dasharray="${Math.max(size-.8,.1)} 100" stroke-dashoffset="${-start}"/>`
  }).join('')
  return `${panelHead('荣誉分布','honor')}
    <button class="yd-donut" data-open="honor">
      <div class="yd-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">${slices}</svg>
        <strong>${count(stats.honors)}</strong><span>获奖总数</span>
      </div>
      <div class="yd-keys">${groups.map(([level,n],i)=>`<div><i style="background:var(--yd-series${i%5})"></i><span title="${esc(level)}">${esc(level)}</span><b>${n}</b></div>`).join('')}</div>
    </button>`
}

function mediaPanel({ctx:{esc},publicity,stats}) {
  const sorted=groupCount(publicity,'media')
  const groups=sorted.slice(0,4)
  if (sorted.length>4) groups.push(['其他媒体',sorted.slice(4).reduce((n,g)=>n+g[1],0)])
  return `${panelHead(`宣传报道 <small>${count(stats.publicity)} 篇</small>`,'media')}
    <div class="yd-bars">${groups.map(([name,total])=>`<button data-open="media">
      <span title="${esc(name)}">${esc(name)}</span>
      <i><i style="width:${total/sorted[0][1]*100}%"></i></i><b>${total}</b>
    </button>`).join('')}</div>`
}

function budgetPanel(vm) {
  const {club,clubs,ctx:{money,esc}}=vm
  return `<header class="yd-panel-title"><h2>俱乐部预算</h2>
    <label class="yd-select"><select aria-label="预算所属俱乐部" data-club>
      ${clubs.map(c=>`<option value="${esc(c.id)}" ${c.id===club.id?'selected':''}>${esc(c.name)}</option>`).join('')}
    </select>${icon('down',15)}</label>
  </header>
  <button data-open="wallet" class="yd-balance">
    ${track}
    <span>可用余额（元）<small>${vm.official?'仅台账':'演示数据'}</small></span>
    <strong>${money(club.available)}</strong>
    <span class="yd-balance-link">预算明细 ${icon('arrow',16)}</span>
  </button>
  <button class="yd-amounts" data-open="wallet">
    ${[['年度额度',club.limit],['当前预占',club.reserved],['已结算金额',club.spent]].map(([label,n])=>`<span>${label}<strong>${money(n)}</strong></span>`).join('')}
  </button>`
}

function sourceModel(ctx,state) {
  const {official,focus,chart}=state
  const {data}=ctx
  const stats=official ? data.official : data.stats
  const events=official ? [] : data.events
  const clubs=official ? data.clubs.map(c=>({
    ...c,...c.historical,
    limit:null,available:null,reserved:null,spent:null,members:null
  })) : data.clubs
  const club=clubs.find(c=>c.id===focus) || clubs[0]
  const activity=ledgerModel(data,official)
  const pending=events.filter(e=>e.status==='待审批')
  // Start from the same finished activity IDs as the annual ledger, including joint events.
  const settlement=activity.annual.filter(e=>ledgerStatus(e)==='待结算')
  const settled=activity.annual.filter(e=>ledgerStatus(e)==='已结算')
  const bySource=rows=>official?rows.filter(r=>r.数据来源!=='演示数据'):rows
  const reports=bySource([...data.publicity,...(data.otherYearPublicity||[]),...(official?data.originalReports||[]:[])])
  return {ctx,official,chart,stats,events,clubs,club,...activity,pending,settlement,settled,
    honors:bySource(data.honors),reports,publicity:reports.filter(r=>r.date?.startsWith('2026-'))}
}

function dashboard(vm) {
  const {ctx,official,stats,chart,annual,nextChange,pending,settlement}=vm
  const trials=annual.filter(e=>e.isSample).length
  const external=vm.ledger.filter(e=>e.isTeachingRecord&&e.year===2026).length
  const {data,esc,money}=ctx
  const requests=official?[]:data.trainingHub.requests?.filter(r=>r.status==='待审批')||[]
  const tasks={review:pending.length,settlement:settlement.length}
  const links=pages=>pages.map(p=>`<button data-open="${p}" ${p==='dashboard'?'aria-current="page"':''}>
    ${icon(p==='settlement'?'money':p,20)}${labels[p]}${tasks[p]?`<b>${tasks[p]}</b>`:''}</button>`).join('')
  const metric=(key,title,value,unit,detail,color)=>`<button data-open="${key}" style="--yd-accent:${color}">
    <span>${icon(key,18)}${title}</span><strong>${value}${value==='未填'?'':`<em>${unit}</em>`}</strong><small>${detail}</small></button>`
  const todo=(page,list,title,glyph)=>`<button class="${list.length?'has-task':''}" data-open="${page}" data-filter="0">
    <span>${icon(glyph,19)}${title}</span><strong>${list.length}${icon('right',19)}</strong><small>${list.length?'立即处理':official?'仅台账':'暂无待办'}</small></button>`
  return `<aside class="yd-nav">
    <div class="yd-logo">${brand}<div>永联文体<span>俱乐部管理</span></div></div>
    <nav aria-label="后台管理">
      <h3>运营管理</h3>${links(['dashboard','review','settlement','calendar','wallet'])}
      <button data-module="trainingReview">${icon('review',20)}训练审批${requests.length?`<b>${requests.length}</b>`:''}</button>
      <button data-module="sessions">${icon('calendar',20)}训练管理</button>
      <h3>组织与成果</h3>${links(['users','media'])}
      <button data-open="circleAdmin">${icon('camera',20)}文体圈管理</button>
      <button data-module="excellence">${icon('honor',20)}年度优秀会员${!official&&data.pendingNominations?`<b>${data.pendingNominations}</b>`:''}</button>
      <button data-module="suppliers">${icon('note',20)}供应商库</button>
      <button data-module="venues">${icon('clubs',20)}场馆与可约场次</button>
      <button data-module="model">${icon('summary',20)}模型配置</button>
    </nav>
    <button class="yd-meta" data-open="info">${icon('info',17)}数据说明</button>
  </aside>
  <main class="yd-main"${Number.isFinite(nextChange)?` data-schedule-change="${nextChange}"`:''}>
    <header class="yd-head">
      <h1>年度看板</h1><span class="yd-year">${icon('calendar',16)} 2026 年</span>
      ${segments([['all','含演示数据'],['official','仅台账']], 'source', official?'official':'all')}
      <button class="yd-iconbtn" data-refresh title="刷新看板" aria-label="刷新看板">${icon('refresh')}</button>
      <button class="yd-primary" data-open="summary">${icon('summary',18)}AI 年度总结</button>
      ${ctx.roleButton()}
    </header>
    <div class="yd-board">
      <section class="yd-panel yd-metrics" aria-label="年度概览">
        ${metric('clubs','俱乐部',count(stats.clubs),'家','查看俱乐部名册','#f26325')}
        ${metric('users','去重会员',count(stats.members),'人',stats.memberships==null?'会籍未填':`${count(stats.memberships)} 条${data.imported?'本机会籍':'演示会籍'}`,'#6765cd')}
        ${metric('calendar','年度已结束活动',count(annual.length),'场',trials?`正式活动 ${stats.events} · 体验场 ${trials}`:external?`另有授课记录 ${external} 条`:'查看活动台账','#129489')}
        ${metric('wallet','年度预算',money(stats.limit),'元',official?'结算金额未填':`已结算 ¥${money(stats.spent)}`,'#cb821a')}
      </section>
      <section class="yd-panel yd-metrics yd-tasks" aria-label="管理待办">
        ${todo('review',pending,'活动审批','review')}
        <button class="${requests.length?'has-task':''}" data-module="trainingReview">
          <span>${icon('training',19)}训练审批</span><strong>${requests.length}${icon('right',19)}</strong>
          <small>${requests.length?'立即处理':official?'仅台账':'暂无待办'}</small>
        </button>
        ${todo('settlement',settlement,'待结算','money')}
      </section>
      <section class="yd-panel yd-trend">${trainingPanel(stats,chart)}</section>
      <section class="yd-panel yd-budget">${budgetPanel(vm)}</section>
      <section class="yd-panel yd-events">
        ${panelHead('已结束活动','calendar','活动台账')}
        <div class="yd-lines">${annual.slice(0,4).map(e=>`<button data-open="event" data-id="${esc(e.id)}">
          <i></i><span title="${esc(e.name)}">${esc(e.name)}</span>
          ${eventTag(e,ledgerStatus(e))}
        </button>`).join('')||nothing('暂无活动')}</div>
      </section>
      <section class="yd-panel yd-honors">${honorPanel(vm)}</section>
      <section class="yd-panel yd-press">${mediaPanel(vm)}</section>
    </div>
  </main>
  <dialog class="yd-drawer yd-full" aria-labelledby="yd-title"></dialog>`
}

function reviewPanel(vm,view) {
  const {events,pending,official,ctx:{esc,money}}=vm
  const lists=[pending,events.filter(e=>!e.photoReport&&!needsReview(e))]
  const tabs=reviewTypes.map((name,index)=>[String(index),`${name} ${lists[index].length}`])
  const rows=lists[view.filter].map(e=>`<button class="yd-order" data-open="event" data-id="${esc(e.id)}">
    <div><b>${esc(e.name)}</b>${isCounted(e)?'<span class="yd-tag yd-ok">已通过</span>':eventTag(e)}</div>
    <p>${esc(e.id)}　${esc(e.clubName)} · ${esc(e.date)}</p>
    <div>${sourceTag(true)}<span>申请预算 ¥${money(e.budget)}</span>
      <strong>${needsReview(e)?'去审核':'查看原单'} ${icon('right',16)}</strong></div>
  </button>`)
  return segments(tabs,'filter',view.filter) + (rows.join('') || nothing(official?'仅台账模式下无演示申请':'当前没有相关申请'))
}

function applicationBudget({esc,money},e){
  const settled=e.status==='已结算'
  const paid=line=>line.actual??(e.lines.length===1?e.actual:null)
  if(e.lines.every(l=>l.quantity==null&&l.unitPrice==null&&!l.covered&&!l.supplier&&!l.remark&&!l.quote)){
    return table(['预算科目','申请金额（元）',...(settled?['实付（元）']:[])],e.lines.map(l=>[esc(l.category),money(l.amount),...(settled?[money(paid(l))]:[])]))
  }
  const headings=['费用名称','数量','单位','单价','小计',...(settled?['实付']:[]),'供应商','备注']
  const rows=e.lines.map(l=>{
    const unit=l.unit||l.quote?.unit
    // Old orders could override a quote's total. Never present a reference price as the approved price.
    const quantity=l.quantityExpression||l.quantity
    const price=l.unitPrice??(l.quote?.price!=null&&l.quote.price*l.quantity===l.amount?l.quote.price:null)
    const cells=[
      esc(l.category),esc(quantity??'—'),esc(unit||'—'),
      l.covered||price==null?'—':money(price),
      l.covered?'<span class="yd-tag yd-muted">外部承担</span>':money(l.amount),
      ...(settled?[l.covered?'—':money(paid(l))]:[]),
      esc(l.supplier||l.quote?.supplier||'—'),esc(l.remark||'—')
    ]
    return `<tr>${cells.map((v,i)=>`<td data-label="${headings[i]}">${v}</td>`).join('')}</tr>`
  })
  return `<div class="yd-expenses"><table aria-label="本队预算明细，金额单位为元">
    <thead><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody>
    <tfoot><tr><th colspan="4" scope="row">本队合计</th><td data-label="预算">¥${money(e.budget)}</td>
    ${settled?`<td data-label="实付">¥${money(e.actual)}</td>`:''}<td colspan="2"></td></tr></tfoot>
  </table></div>`
}

function eventPanel(vm,view) {
  const {esc,money}=vm.ctx
  const e=vm.events.find(row=>row.id===view.id)
  const a=vm.ledger.find(row=>row.id===view.id)
  if (!e && !a) return nothing('找不到这张活动单，请刷新看板')
  if(!e)return archiveDetail(vm,a,{block,facts,stateTag,linkedRecords})
  const reviewable=needsReview(e)
  const diff=e.actual==null?0:e.budget-e.actual
  const delta=diff<0?`超支 ¥${money(-diff)}`:diff>0?`回补 ¥${money(diff)}`:'实付与批复一致'
  const paid=e.status==='已结算'
  const current=vm.clubs.find(c=>c.id===e.clubId)?.available
  const {signups,logs}=e
  const form=reviewable?`<section class="yd-decision">
    <h3>活动审批</h3>
    <p>通过后开放报名，活动在举办前 2 个月内显示在会员首页。余额保持 ¥${money(current)}。驳回将释放 ¥${money(e.budget)}。</p>
    <label>审核意见<textarea name="note" rows="3" maxlength="1000" placeholder="驳回时请填写原因"></textarea></label>
    <div role="alert" class="yd-danger"></div>
    <div class="yd-actions">
      <button class="yd-negative" data-approve="false">驳回申请</button>
      <button class="yd-primary" data-approve="true">通过并发布</button>
    </div>
  </section>`:''
  const financial=!paid?'':block('结算对照',`
    <div class="yd-compare${diff<0?' yd-over':''}">
      ${facts([['批复金额',`¥${money(e.budget)}`],['已结算金额',`¥${money(e.actual)}`],['预算调整',delta]])}
      ${e.note?`<p>${diff<0?'超支说明':'结算说明'}　${esc(e.note)}</p>`:''}
    </div>`)
  const trace=block('办理记录',`<ol class="yd-history">${logs.map(r=>`<li><div><b>${esc(r.action)}</b>　${esc(r.actor)}<time>${esc(r.at)}</time></div>
    ${r.note?`<p>${esc(r.note)}</p>`:''}</li>`).join('')}</ol>`)
  const meta=facts([['申请预算',`¥${money(e.budget)}`],['可用余额',`¥${money(current)}`],['报名名额',`${e.capacity} 人`]])
  const quoted=e.lines.filter(l=>l.quote)
  const references=quoted.length?block('申请时参考报价',table(['科目 / 供应商','预估单价 × 数量'],quoted.map(({category,quote:q,quantity,unitPrice,unit})=>[
    esc(category)+'<br>'+esc(q.supplier||'供应商未填'),
    (q.price??unitPrice)==null?'待询价':'¥'+money(q.price??unitPrice)+' × '+esc(quantity)+esc(q.unit||unit||'')
  ]))):''
  return `<div class="yd-intro">${sourceTag(true)}　${esc(e.id)}　${eventTag(e,a?ledgerStatus(e):e.status)}<h2>${esc(e.name)}</h2>
    ${esc(e.clubName)} · ${esc(e.date)}${e.reference?`　参考 ${esc(e.reference)}`:''}</div>
    <div class="yd-event-grid${reviewable?' yd-to-review':''}"><div>
      ${e.photoReport?'':meta+financial}
      ${vm.settlement.some(r=>r.id===e.id)?`<button class="yd-textbtn" data-open="settle" data-id="${esc(e.id)}">办理结算 ›</button>`:''}
      ${e.photoReport?'':block('预算明细（元）',applicationBudget(vm.ctx,e))}
      ${references}${eventInfo(vm.ctx,e,true)}
      <button class="yd-textbtn" data-module="poster" data-id="${esc(e.id)}">设计宣传海报 ${icon('right',14)}</button>
      ${e.purpose?block('活动目的',`<p class="yd-pre">${esc(e.purpose)}</p>`):''}
      ${e.plan?block('活动方案',`<p class="yd-pre">${esc(e.plan)}</p>`):''}
      ${trace}
      ${linkedRecords(vm,e.id)}
      ${signups.length?block('报名名单',table(['人员编号','姓名','联系电话','报名状态'],signups.map(p=>[esc(p.id),esc(p.name)+outsideBadge(p),phoneLink(p.phone),stateTag(p.status)]))):''}
    </div>${form}</div>`
}

const display={official:false,chart:'attendances',focus:'C21',openSummary:false}
export function renderAdmin(root,ctx) {
  const vm=sourceModel(ctx,display)
  const shell=document.createElement('div')
  const redraw=()=>renderAdmin(root,ctx)
  const url=new URL(location.href)
  const panel=url.searchParams.get('panel')
  function back(){
    if(history.state?.fromDashboard){history.back();return}
    const home=new URL(location.href)
    home.searchParams.delete('panel')
    home.searchParams.delete('club')
    home.searchParams.delete('portrait')
    history.replaceState(null,'',home)
    redraw()
  }
  if(panel==='circleAdmin'){
    display.circle??={club:'',query:''}
    root.replaceChildren(shell)
    renderCircleAdmin(shell,ctx,display.circle,{icon,back})
    return
  }
  display.circle=null
  if(['users','clubs','importMembers'].includes(panel)){
    if(panel==='importMembers'&&!history.state?.memberImport){
      url.searchParams.set('panel','users')
      history.replaceState(history.state,'',url)
    }
    const portrait=url.searchParams.get('portrait')
    display.directory??={club:url.searchParams.get('club')||'',query:'',clubQuery:'',scope:'all',page:1,nested:!!display.previous,
      portraitView:!!portrait,portraitPerson:portrait==='all'?'':portrait}
    root.replaceChildren(shell)
    renderRoster(shell,vm,display.directory,{
      icon,segments,count,back,
      onPortrait(id){
        const current=new URL(location.href)
        if(current.searchParams.get('portrait')===id)return
        if(id)current.searchParams.set('portrait',id)
        else current.searchParams.delete('portrait')
        history.replaceState(history.state,'',current)
      },
      switchSource(source){
        display.official=source==='official'
        redraw()
      }
    })
    if(panel==='importMembers'&&!document.querySelector('.yx-import[open]')){
      shell.querySelector('[data-module=importMembers]').click()
    }
    return
  }
  display.directory=null
  shell.className='yd-admin'
  shell.innerHTML=dashboard(vm)
  root.replaceChildren(shell)
  const dialog=shell.querySelector('.yd-drawer')
  let active=null, stack=[], busy=false
  function show(view) {
    active=view
    const panel={
      review:reviewPanel,event:eventPanel,calendar:ledgerPanel,ledgerAdd:ledgerForm,
      settlement:settlementPanel,settle:settlementForm,
      wallet:walletPanel,honor:honorDetail,media:mediaDetail,mediaImport:importPanel,
      info:infoPanel,summary:summaryPanel
    }[view.page]
    const helpers={segments,facts,nothing,icon,stateTag,table}
    const annualHeader=!['calendar','ledgerAdd','event','mediaImport'].includes(view.page)
    dialog.dataset.page=view.page
    dialog.innerHTML=`<header class="yd-drawer-head">
      <button class="yd-return" ${stack.length?'data-back':'data-close'}>${icon('back',18)}${stack.length?'返回上一级':'返回年度看板'}</button>
      <h2 id="yd-title">${labels[view.page]}</h2><span>${annualHeader?(view.reportYear||'2026')+' 年 · ':''}${vm.official?'仅台账':'含演示数据'}</span>
      ${stack.length?'<button class="yd-jump" data-close>返回年度看板</button>':''}
    </header>
    <div class="yd-content">${panel(vm,view,helpers)}</div>`
    bindEventFiles(dialog,ctx)
    if(view.page==='calendar')bindLedger(dialog,vm,view,helpers)
    if(view.page==='ledgerAdd')bindLedgerForm(dialog,saveArchive)
    if(view.page==='mediaImport')bindImport(dialog,vm,saveReport)
    if(view.page==='settle')bindSettlement(dialog,vm,view,commitSettlement)
    if(!dialog.open) dialog.showModal()
    dialog.scrollTop=0
    dialog.querySelector('[data-back],[data-close]').focus({preventScroll:true})
    if(view.query&&view.page!=='calendar') {
      const input=dialog.querySelector('input[type=search]')
      if(input){input.value=view.query;filterRows(input)}
    }
    if(view.scroll)dialog.scrollTop=view.scroll
    const detail=dialog.querySelector('.yb-detail')
    if(detail&&view.detailScroll)detail.scrollTop=view.detailScroll
  }
  function filterRows(input) {
    active.query=input.value
    const query=input.value.trim().toLowerCase()
    const rows=dialog.querySelectorAll(active.page==='media'?'.yd-list-row':'tbody tr,.yd-list-row')
    let matches=0
    for(const row of rows) {
      row.hidden=!row.textContent.toLowerCase().includes(query)
      if(!row.hidden)matches++
    }
    const message=dialog.querySelector('.yd-no-match')
    if(message)message.hidden=matches>0
  }
  function rememberPanel(){
    display.previous=active?{active:{...active,scroll:dialog.scrollTop},stack:[...stack],official:vm.official}:null
  }
  // Refresh open lists when a leader closes attendance, without replacing an active form.
  ctx.preserveLedger=()=>{
    if(!['calendar','settlement','media'].includes(active?.page)||busy||!dialog.open)return false
    rememberPanel()
    return true
  }
  function open({open:page,id,filter,club}) {
    if(page==='clubs'||page==='users'||page==='circleAdmin'){
      rememberPanel()
      const target=new URL(location.href)
      target.searchParams.set('panel',page==='circleAdmin'?'circleAdmin':'users')
      history.pushState({fromDashboard:true},'',target)
      redraw()
      return
    }
    if(active){
      active.scroll=dialog.scrollTop
      if(active.page==='wallet')active.detailScroll=dialog.querySelector('.yb-detail')?.scrollTop||0
      stack.push(active)
    }
    if(page==='review'&&filter==null)filter=vm.pending.length||!vm.events.length?'0':'1'
    if(page==='ledgerAdd')club=active?.club
    if(page==='settlement'&&filter==null)filter=vm.settlement.length||!vm.settled.length?'0':'1'
    show({page,id,filter,club})
    if(page==='summary')loadSummary()
  }
  async function review(approve) {
    const e=vm.events.find(row=>row.id===active.id)
    const input=dialog.querySelector('textarea')
    const alert=dialog.querySelector('[role=alert]')
    const note=input.value.trim()
    if(!approve&&!note){
      alert.textContent='请填写驳回原因'
      input.focus()
      return
    }
    busy=true
    dialog.querySelectorAll('button').forEach(b=>b.disabled=true)
    input.readOnly=true
    try{
      await ctx.act('review',{id:e.id,approve,note})
    }catch(err){
      busy=false
      dialog.querySelectorAll('button').forEach(b=>b.disabled=false)
      input.readOnly=false
      alert.textContent=err.message
      return
    }
    dialog.close()
    const message=approve?'审批已通过，活动已发布':'申请已驳回，预占已释放'
    try{await ctx.refresh();ctx.toast(message)}
    catch{busy=false;ctx.toast(message+'。请刷新查看最新余额')}
  }
  async function saveArchive(payload,form){
    if(busy)return
    busy=true
    const submit=form.querySelector('[type=submit]')
    submit.disabled=true
    let result
    try{result=await ctx.act('ledger.add',payload)}
    catch(err){
      busy=false
      submit.disabled=false
      const error=form.querySelector('[role=alert]')
      error.textContent=err.message
      error.scrollIntoView({block:'nearest'})
      return
    }
    const prev=stack.at(-1)
    const club=payload.clubIds.includes(prev?.club)?prev.club:''
    const period=prev?.period==='all'?'all':payload.date.slice(0,4)
    const message=`已新增「${payload.name.trim()}」（${result.id}），已同步至 ${payload.clubIds.length} 家俱乐部的活动回顾。`
    display.previous={active:{page:'calendar',club,period,message},stack:stack.slice(0,-1),official:vm.official}
    try{await ctx.refresh()}
    catch{
      busy=false
      dialog.close()
      ctx.toast('台账已保存，请刷新查看。')
    }
  }
  async function saveReport(payload){
    busy=true
    try{
      const {record}=await ctx.act('publicity.import',{...payload,official:vm.official})
      const message=`「${record.title}」已同步至 ${record.club_ids.length} 家俱乐部的活动回顾。`
      display.previous={active:{page:'media',reportYear:record.date.slice(0,4),message},stack:stack.slice(0,-1),official:vm.official}
      try{await ctx.refresh()}
      catch{
        dialog.close()
        ctx.toast('报道已保存，请刷新查看。')
      }
    }finally{busy=false}
  }
  async function confirmHours(button){
    if(vm.official||active?.page!=='settlement'||active.filter!=='fees')return
    const {confirmHours:person,period}=button.dataset
    const bill=ctx.data.trainingHub.statements.find(r=>r.period===period&&r.person===person)
    if(!bill||bill.confirmedAt||active.club&&bill.lines.some(l=>l.clubId!==active.club))return
    if(!window.confirm(`确认 ${period} 的 ${bill.hours} 课时（¥${ctx.money(bill.amount)}）？确认后将锁定该教练当月排期，实付仍随活动结算。`))return
    busy=button.disabled=true
    try{
      await ctx.act('training.confirm',{person,period,lineIds:bill.lineIds})
    }catch(err){
      busy=button.disabled=false
      ctx.toast(err.message)
      return
    }
    active.message=`${period} 课时已核对，未额外扣减活动预算。`
    rememberPanel()
    try{await ctx.refresh()}
    catch{
      busy=false
      dialog.close()
      ctx.toast('课时已确认，请刷新查看。')
    }
  }
  async function commitSettlement(payload,error){
    if(busy)return
    busy=true
    const e=vm.settlement.find(row=>row.id===payload.id)
    const controls=dialog.querySelectorAll('button,input,textarea')
    controls.forEach(control=>control.disabled=true)
    try{
      await ctx.act('settle',payload)
    }catch(err){
      busy=false
      controls.forEach(control=>control.disabled=false)
      error(err.message)
      return
    }
    const standalone=e.isSample||e.status==='已归档'
    if(!standalone)display.focus=e.clubId
    const club=standalone?stack.findLast(v=>v.page==='settlement')?.club:e.clubId
    const message=`${e.name} 已结算 ¥${ctx.money(payload.actual)}，${standalone?'未扣减年度预算':e.clubName+'的预算已更新'}。`
    display.previous={active:{page:'settlement',filter:'1',club,message},stack:[],official:false}
    try{await ctx.refresh()}
    catch{
      busy=false
      dialog.close()
      ctx.toast('结算已保存，请刷新查看最新余额。')
    }
  }
  async function loadSummary() {
    const current=active
    try{
      current.result=await ctx.act('summary',{official:vm.official})
    }catch(err){current.error=err.message}
    if(active===current&&dialog.open)show(current)
  }
  dialog.addEventListener('cancel',e=>{
    if(busy||stack.length)e.preventDefault()
    if(!busy&&stack.length)show(stack.pop())
  })
  dialog.addEventListener('close',()=>{
    active=null
    stack=[]
    if(['wallet','settlement','review','calendar','media'].includes(new URL(location.href).searchParams.get('panel'))){
      const home=new URL(location.href)
      if(home.searchParams.get('panel')==='settlement')home.searchParams.delete('tab')
      home.searchParams.delete('panel')
      history.replaceState(null,'',home)
    }
  })
  function focusClub(id) {
    display.focus=id
    Object.assign(vm,sourceModel(ctx,display))
    shell.querySelector('.yd-budget').innerHTML=budgetPanel(vm)
  }
  function selectWalletClub(id) {
    focusClub(id)
    show({...active,detailScroll:0,scroll:window.innerWidth>1050?dialog.scrollTop:0})
    dialog.querySelector('[data-wallet-club]')?.focus({preventScroll:true})
  }
  shell.addEventListener('change',e=>{
    if(busy)return
    if(e.target.matches('[data-report-year]'))show({page:'media',reportYear:e.target.value})
    if(e.target.matches('[data-fee-month]')){
      show({...active,period:e.target.value,message:'',scroll:0})
      dialog.querySelector('[data-fee-month]').focus({preventScroll:true})
    }
    if(e.target.matches('[data-settlement-club]')){
      show({...active,club:e.target.value,message:'',scroll:0})
      dialog.querySelector('[data-settlement-club]').focus({preventScroll:true})
    }
    if(e.target.matches('[data-wallet-club]'))selectWalletClub(e.target.value)
    if(e.target.matches('[data-club]'))focusClub(e.target.value)
  })
  shell.addEventListener('input',e=>{
    if(e.target.closest('.yd-decision'))dialog.querySelector('.yd-decision [role=alert]').textContent=''
    if(active?.page!=='calendar'&&e.target.matches('input[type=search]'))filterRows(e.target)
    if(e.target.matches('textarea[name=draft]'))active.draft=e.target.value
  })
  shell.addEventListener('click',async e=>{
    if(busy)return
    if(e.target===dialog)return
    const btn=e.target.closest('button')
    if(!btn)return
    const b=btn.dataset
    if('feeProof' in b)return showFeeProof(ctx,b.feeProof)
    if('confirmHours' in b)return confirmHours(btn)
    if('exportBudget' in b)return exportBudget(vm)
    if(active?.page==='summary'&&b.module==='sessions')return rememberPanel()
    if('close' in b){dialog.close();return}
    if('back' in b){show(stack.pop());return}
    if('approve' in b){await review(b.approve==='true');return}
    if(b.open==='summary'){
      // A second browser may have posted an order since this page loaded.
      // Refresh the dashboard and its drill-downs before requesting the draft.
      display.openSummary=true
      busy=btn.disabled=true
      try{await ctx.refresh()}
      catch(err){display.openSummary=false;ctx.toast(err.message)}
      finally{busy=btn.disabled=false}
      return
    }
    if('open' in b&&b.open!=='dashboard'){open(b);return}
    if('focus' in b){selectWalletClub(b.focus);return}
    if('filter' in b){show({...active,filter:b.filter,message:'',scroll:0});return}
    if('source' in b){display.official=b.source==='official';redraw();return}
    if('chart' in b){
      display.chart=b.chart
      shell.querySelector('.yd-trend').innerHTML=trainingPanel(vm.stats,b.chart)
      return
    }
    if('refresh' in b||b.open==='dashboard'){
      btn.disabled=true
      try{await ctx.refresh();ctx.toast('看板已刷新')}
      catch(err){btn.disabled=false;ctx.toast(err.message)}
    }
    if('retry' in b){active.error='';show(active);loadSummary()}
    if('copy' in b)await copyDraft(dialog,btn)
  })
  if(display.previous){
    const previous=display.previous
    display.previous=null
    if(previous.official!==vm.official){
      display.official=previous.official
      display.previous=previous
      return redraw()
    }
    stack=previous.stack
    show(previous.active)
  }else if(display.openSummary){
    display.openSummary=false
    open({open:'summary'})
  }
}

function clubNames(vm,ids=[]) {
  return ids.map(id=>vm.clubs.find(c=>c.id===id)?.name||id).join('、')||'未关联'
}
function noMatches(){
  return '<p class="yd-no-match" hidden>没有找到匹配的记录</p>'
}
function honorDetail(vm) {
  return coveragePanel(vm,false)
}
function mediaDetail(vm,view) {
  const year=view.reportYear||'2026'
  return coveragePanel(vm,true,vm.reports.filter(r=>r.date?.startsWith(year+'-')),view)
}
function infoPanel() {
  return block('统计年度','2026 年。公开版使用虚构样例，含“仅台账”视图。年度统计范围为 33 家俱乐部，名册和预算含其中 30 家的明细，其余 3 家不补算。会员、预算和现场签到等演示记录单独标记。')+
    block('如何统计','会员按人员编号跨会去重。活动结束后自动进入台账，联合活动按编号只计一场。体验场可在台账中查阅，年度总结单独统计正式活动。提交申请时预占预算，管理员结算后释放该笔预占，按实付金额入账。')+
    block('训练与宣传','训练以月度台账及已完成的现场场次为准，教练签到与日常打卡不增加会员参训人次。未关联活动的历史宣传只计入全局。')+
    block('演示范围','角色切换用于本机演示，未接入正式鉴权、外部通知及支付系统。')
}
function summaryPanel(vm,view) {
  if(view.error)return `<p class="yd-danger">${vm.ctx.esc(view.error)}</p><button class="yd-secondary" data-retry>重新生成</button>`
  if(!view.result)return nothing('正在整理年度数据…')
  return summaryEditor(vm,view)
}

function linkedRecords(vm,id) {
  const {esc}=vm.ctx
  const honors=vm.ledger.find(e=>e.id===id)?.honors??vm.honors.filter(r=>r.activity_id===id)
  const press=vm.reports.filter(r=>r.activity_id===id)
  const awards=honors.length?block('活动荣誉',table(['获奖日期','奖项名称','获奖对象','级别','授奖单位'],
    honors.map(h=>[esc(h.date),esc(h.name),esc(h.recipient||h.recipient_name||h.recipient_org||'未填'),esc(h.level||'未分级'),esc(h.issuer||'未填')]))):''
  return awards+(press.length?block('关联宣传',table(['发布时间','报道标题','发布单位','级别'],
    press.map(r=>[esc(r.publishedAt||r.date),reportLink(r,esc,r.title),esc(r.media),esc(r.level||'未分级')]))):'')
}

function coveragePanel(vm,press,rows=vm.honors,view={}) {
  const {esc}=vm.ctx
  const linked=rows.filter(r=>r.activity_id)
  const breakdown=groupCount(rows,'level').map(([level,n])=>`${esc(level)} ${n}`).join('　')
  const metrics=press?
    [['宣传篇数',`${rows.length} 篇`],['去重媒体',`${groupCount(rows,'media').length} 家`],['已关联活动',`${linked.length} 篇`]]:
    [['获奖总数',`${vm.stats.honors} 项`],['已关联活动',`${linked.length} 项`]]
  const known=(list,key)=>list.some(r=>r[key]!=null)?count(list.reduce((n,r)=>n+(r[key]??0),0)):'未填'
  const years=press?[...new Set(['2026',...vm.reports.map(r=>r.date.slice(0,4))])].sort().reverse():[]
  const actions=press?`<span class="yp-tools">
    ${years.length>1?`<select data-report-year aria-label="报道发布年份">${years.map(y=>`<option value="${esc(y)}" ${y===(view.reportYear||'2026')?'selected':''}>${esc(y)} 年</option>`).join('')}</select>`:''}
    <button class="yd-primary" data-open="mediaImport">${icon('plus',17)}导入报道链接</button>
  </span>`:''
  const platform=press?block(`<span class="yp-heading">各平台反响${actions}</span>`,table(['平台','篇数','阅读','点赞','转发'],groupCount(rows,'platform').map(([k,n])=>{
    const items=rows.filter(r=>(r.platform||'未分级')===k)
    return [esc(k==='未分级'?'未标平台':k),n,known(items,'reads'),known(items,'likes'),known(items,'shares')]
  }))+'<p class="yp-note">阅读、点赞和转发只汇总已登记的互动量。</p>'):''
  return (view.message?`<p role="status" class="yp-success">${esc(view.message)}</p>`:'')+facts(metrics)+platform+`<div class="yd-muted-box">${breakdown}
    ${press?'<p>关联活动后，报道会同步到对应俱乐部负责人和会员的「俱乐部活动回顾」。</p>':''}</div>`+
    search(press?'搜索标题、发布单位、活动、俱乐部或级别':'搜索奖项、获奖对象或级别')+
    rows.map(r=>{
      const demo=r.数据来源==='演示数据'
      const club=clubNames(vm,r.club_ids||[])
      const relation=vm.ledger.find(e=>e.id===r.activity_id)||vm.events.find(e=>e.id===r.activity_id)
      return `<article class="yd-list-row yd-order">
        <div><b>${esc(press?r.title:r.name)}</b>${r.linkImport&&!demo?'<span class="yd-tag yd-ok">链接导入</span>':sourceTag(demo)}</div>
        <p>${esc(r.publishedAt||r.date||'日期未填')} · ${esc(press?r.media:r.recipient_name||r.recipient_org||r.recipient_ids?.join('、')||club)} · ${esc(r.level||'未分级')}</p>
        ${press?`<p>${esc(r.platform||'未标平台')}　阅读 ${count(r.reads)}　点赞 ${count(r.likes)}　转发 ${count(r.shares)}</p>${r.evaluation?`<p>反响　${esc(r.evaluation)}</p>`:''}`:''}
        ${!press&&r.issuer?`<p>授奖单位　${esc(r.issuer)}</p>`:''}
        ${press&&r.url?`<p class="yd-url">${reportLink(r,esc,r.url)}</p>`:''}
        <div class="yp-relation">${demo||r.linkImport&&!r.source_row?'':`<span>${esc(rowSource(r))}</span>`}
          ${relation?`<button class="yd-textbtn" data-open="event" data-id="${esc(relation.id)}">关联活动 ${esc(relation.id)}${press?' · '+esc(relation.name):''} ${icon('right',15)}</button>${press?esc(club):''}`:
          press?'未关联活动':esc(club)}
          ${press&&!r.activity_id&&r.url?`<button class="yd-textbtn" data-open="mediaImport" data-id="${esc(r.id)}">匹配活动 ${icon('right',15)}</button>`:''}</div>
      </article>`
    }).join('')+noMatches()
}

const destination={
  年度:'info',俱乐部:'clubs',会籍:'users',会员:'users',活动:'calendar',
  训练场次:'training',训练课时:'training',参训人次:'training',训练成本:'training',合唱训练:'training',合唱人次:'training',
  荣誉:'honor',宣传:'media',年度额度:'wallet',预占:'wallet',实付:'wallet',余额:'wallet'
}

function summaryEditor(vm,view) {
  const {esc}=vm.ctx
  const {text,label,sources}=view.result
  return `<div class="yd-report-head">
    <b>${icon('summary',17)} ${esc(label)}</b><span role="status">请复核后使用</span>
    <button class="yd-primary" data-copy>${icon('copy',16)}复制草稿</button>
  </div>
  <div class="yd-report">
    <div><h3>年度工作汇报草稿</h3>
      <textarea name="draft" aria-label="年度工作汇报草稿">${esc(view.draft??text)}</textarea></div>
    <div><h3>数据出处</h3><div class="yd-citations">
      ${sources.map(s=>`<button ${drillTarget(destination[s.title]||'info','',['合唱训练','合唱人次'].includes(s.title)?esc(vm.stats.choir.id):'')}>
        <span>〔${esc(s.title)}〕<b>${esc(s.value)}</b>${icon('right',14)}</span><small>${esc(s.source)}</small>
      </button>`).join('')}
    </div></div>
  </div>`
}

async function copyDraft(dialog,button) {
  const input=dialog.querySelector('[name=draft]')
  const status=dialog.querySelector('[role=status]')
  if(!input.value.trim()){
    status.textContent='请先填写草稿'
    input.focus()
    return
  }
  button.disabled=true
  try{
    await navigator.clipboard.writeText(input.value)
    status.textContent='草稿已复制'
  } catch {
    input.focus()
    input.select()
    status.textContent='已选中草稿，请按 Ctrl+C 复制'
  } finally {
    button.disabled=false
  }
}
