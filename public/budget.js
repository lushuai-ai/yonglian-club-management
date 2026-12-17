import {ledgerWorkbook} from './ledger-xlsx.js'

const paths={
  total:'M4 5a2 2 0 0 1 2-2h12v5M4 5v14a2 2 0 0 0 2 2h15V8H6a2 2 0 0 1-2-3M21 12h-6v5h6',
  reserved:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5ZM12 14v3',
  spent:'M5 3h14v18l-4-2-3 2-3-2-4 2ZM9 8h6M9 12h3',
  available:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 8l3 4 3-4M9 12h6M9 15h6M12 12v5',
  next:'M5 12h14m-5-5 5 5-5 5',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6'
}
const icon=(type,size=20)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${paths[type]}"/></svg>`
const ratio=c=>c.limit>0&&c.spent!=null?100*c.spent/c.limit:null
const percentage=c=>ratio(c)==null?'未填':ratio(c).toFixed(2)+'%'
const bar=c=>`<span class="yb-track" aria-hidden="true"><i style="width:${Math.min(ratio(c),100)}%"></i></span>`

// Export the whole annual snapshot, independent of the search box or selected club.
export function budgetRows({clubs,stats}){
  const yuan=n=>n==null?null:n/100
  const amounts=c=>[yuan(c.limit),yuan(c.reserved),yuan(c.spent),yuan(c.available),
    ratio(c)==null?null:c.spent/c.limit]
  return [
    ['俱乐部编号','俱乐部名称','年度额度（元）','当前预占（元）','已结算金额（元）','可用余额（元）','执行率'],
    ...clubs.map(c=>[c.id,c.name,...amounts(c)]),
    ['合计',clubs.length+' 家俱乐部',...amounts(stats)]
  ]
}

export function exportBudget(vm){
  if(vm.official)return
  const data=ledgerWorkbook(budgetRows(vm),{sheetName:'年度预算',totalRow:true})
  const url=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
  const link=document.createElement('a')
  link.href=url
  link.download='2026年俱乐部年度预算-含演示数据.xlsx'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

function ticket({esc,money},e){
  const settled=e.status==='已结算',released=e.status==='已驳回'
  const cost=settled?'已结算金额 ¥'+money(e.actual):released?'已释放预占':'预占 ¥'+money(e.budget)
  return `<button type="button" class="yd-order yb-ticket" data-open="event" data-id="${esc(e.id)}">
    <span><b>${esc(e.name)}</b>
      <span class="yd-tag ${settled?'yd-ok':released?'yd-muted':'yd-hot'}">${esc(e.status)}</span>
    </span>
    <small>${esc(e.id)}　${esc(e.date)}</small>
    <span><span>申请 ¥${money(e.budget)}　${cost}</span><strong>查看原单 ${icon('next',15)}</strong></span>
  </button>`
}

function clubDetail({club,clubs,events,ctx}){
  const {esc,money}=ctx
  const options=clubs.map(c=>`<option value="${esc(c.id)}" ${club.id===c.id?'selected':''}>${esc(c.id)}　${esc(c.name)}</option>`)
  const orders=events.filter(e=>e.clubId===club.id)
  return `<section class="yb-sheet yb-detail" aria-label="单个俱乐部预算">
    <label class="yb-toolbar">
      <b>俱乐部明细</b>
      <select data-wallet-club aria-label="选择预算俱乐部">${options.join('')}</select>
    </label>
    <div class="yb-account">
      <div><span>可用余额（元）</span><span>执行率 ${percentage(club)}</span></div>
      <strong>${money(club.available)}</strong>
      ${bar(club)}
      <dl>${[['年度额度',club.limit],['当前预占',club.reserved],['已结算金额',club.spent]].map(([k,v])=>
        `<div><dt>${k}</dt><dd>${money(v)}</dd></div>`).join('')}</dl>
    </div>
    <header><h3>关联活动单</h3><small>${orders.length} 单</small></header>
    ${orders.length?orders.map(e=>ticket(ctx,e)).join(''):
      `<p class="yb-blank">${icon('spent',28)}${esc(club.name)}暂无申请单</p>`}
  </section>`
}

function clubTable({ctx:{esc,money},club,clubs}){
  return `<section class="yb-sheet yb-overview" aria-label="全部俱乐部预算表">
    <header class="yb-toolbar">
      <h3>全部俱乐部 <small>${clubs.length} 家 · 金额单位（元）</small></h3>
      <label class="yd-search">${icon('search',18)}
        <input type="search" aria-label="搜索俱乐部名称或编号" placeholder="搜索俱乐部名称或编号" autocomplete="off" maxlength="100">
      </label>
    </header>
    <table>
      <thead><tr>${['俱乐部','年度额度','当前预占','已结算金额','可用余额','执行率'].map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${clubs.map(c=>`<tr ${club.id===c.id?'class="yb-selected"':''}>
        <td><button type="button" data-focus="${esc(c.id)}" aria-pressed="${club.id===c.id}">
          <small>${esc(c.id)}</small><b>${esc(c.name)}</b>
        </button></td>
        <td data-label="年度额度">${money(c.limit)}</td>
        <td data-label="当前预占">${money(c.reserved)}</td>
        <td data-label="已结算金额">${money(c.spent)}</td>
        <td data-label="可用余额"><b>${money(c.available)}</b></td>
        <td data-label="执行率"><span class="yb-rate">${bar(c)}${percentage(c)}</span></td>
      </tr>`).join('')}</tbody>
    </table>
    <p class="yd-no-match" hidden>没有匹配的俱乐部，请修改名称或编号。</p>
  </section>`
}

export function walletPanel(vm,view){
  if(vm.official)return `<section class="yb-sheet yb-official">${icon('total',36)}
    <h3>台账未填年度额度及结算金额</h3><p>切换到「含演示数据」可查看演示预算。</p></section>`
  const {stats,ctx:{money}}=vm
  const metrics=[
    ['total','年度额度',stats.limit],
    ['reserved','当前预占',stats.reserved],
    ['spent','已结算金额',stats.spent],
    ['available','可用余额',stats.available]
  ]
  return `<div class="yb-budget">
    <section aria-label="全部俱乐部预算汇总">
      <header class="yb-heading"><h2>年度预算总览</h2><span class="yd-tag yd-demo">演示数据</span>
        <small><span>可用余额 = 年度额度 − 当前预占 − 已结算金额</span><span>执行率 = 已结算金额 ÷ 年度额度</span></small>
        <button type="button" class="yd-primary" data-export-budget title="导出全部 ${vm.clubs.length} 家俱乐部预算及实际花销">${icon('download',17)}导出 Excel</button>
      </header>
      <dl class="yb-metrics">${metrics.map(([type,label,value])=>`<div class="yb-${type}">
        <dt>${icon(type)}${label}（元）</dt><dd>${money(value)}</dd>
      </div>`).join('')}</dl>
    </section>
    <div class="yb-split">${clubTable(vm)}${clubDetail(vm)}</div>
  </div>`
}
