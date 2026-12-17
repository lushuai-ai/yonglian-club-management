import {archiveRows,recapList,recap,medal} from './member.js'
import {totals} from './training-totals.js'

function dateOf(row){
  return row.date||row.start_date||String(row.year||row.date_raw||'')
}
const recentFirst=(a,b)=>dateOf(b).localeCompare(dateOf(a))
const yearOf=row=>dateOf(row).match(/^(?:19|20)\d{2}(?!\d)/)?.[0]

function awardCard({esc},honor,linked){
  const recipient=honor.recipient_name||honor.recipient_org
  const meta=[honor.date,honor.level,recipient].filter(Boolean).join(' · ')
  return `<article class="mc-badge"><span>${medal}</span>
    <div><b>${esc(honor.name)}</b>
      <small>${esc(meta)}</small>
      ${honor.issuer?`<small>授奖单位　${esc(honor.issuer)}</small>`:''}
      ${linked?`<button class="yl-link" data-go="recap" data-id="${esc(honor.activity_id)}">查看关联活动 →</button>`:''}
    </div></article>`
}

function trainingReview({money,esc},rows){
  const heading='<div class="mc-title"><h2 id="lr-training-title">训练统计</h2></div>'
  if(!rows.length)return heading+'<p class="mc-soft-empty">所选年份暂无训练台账或已完成的训练。</p>'
  const all=totals(rows)
  const cost=t=>t.cost==null?'未填':`¥${money(t.cost)}${t.missing?'（部分）':''}`
  const labels=['训练场次','训练课时','参训人次','去重人数']
  const metrics=t=>[t.sessions,t.hours,t.attendances,t.people].map(n=>n==null?'—':n.toLocaleString('zh-CN'))
  const months=new Map()
  for(const r of rows){
    const key=r.year*100+r.month
    if(!months.has(key))months.set(key,[])
    months.get(key).push(r)
  }
  const monthRows=[...months.keys()].sort((a,b)=>b-a).map(key=>{
    const group=months.get(key),first=group[0],t=totals(group)
    const source=first.source_row?`台账第 ${esc(first.source_row)} 行`:'已完成训练'
    return `<tr><th scope="row">${esc(first.year)} 年 ${esc(first.month)} 月<small>${source}</small></th>
      ${metrics(t).map((n,i)=>`<td data-label="${labels[i]}">${n}</td>`).join('')}
      <td class="lr-cost">${cost(t)}</td></tr>`
  }).join('')
  return `${heading}<section class="mc-sheet lr-training" aria-labelledby="lr-training-title">
    <div class="mc-score-items">${metrics(all).map((n,i)=>`<div><b>${n}</b><small>${labels[i]}</small></div>`).join('')}</div>
    ${all.people==null?'<p class="yl-note">部分台账缺少签到名单，无法统计去重人数。</p>':''}
    <details class="mc-point-log">
      <summary>月度明细<span>训练成本　${cost(all)}</span></summary>
      <table aria-label="按月统计训练"><thead><tr><th>月份</th>${labels.map(label=>`<th>${label}</th>`).join('')}<th>训练成本</th></tr></thead>
        <tbody>${monthRows}</tbody></table>
    </details>
  </section>`
}

export function leaderReview(ctx,filter={}){
  const {data,esc}=ctx
  const club=data.clubs.find(c=>c.id===data.managedClubId)
  const events=archiveRows(data)
  const ids=new Set(events.map(e=>e.id))
  const training=[...data.trainingHub.history,...data.trainingHub.rows].filter(r=>r.club_id===club.id)
  const years=[...new Set([...events,...data.honors,...training].map(yearOf).filter(Boolean))].sort().reverse()
  const mode=years.includes(filter.mode)?filter.mode:'all'
  const matches=row=>mode==='all'||yearOf(row)===mode
  const activities=events.filter(matches).sort(recentFirst)
  const honors=data.honors.filter(matches).sort(recentFirst)
  const picker=years.length?`<div class="mc-modes" role="group" aria-label="回顾年份">
    ${['all',...years].map(year=>`<button data-do="filter" data-mode="${year}" aria-pressed="${year===mode}">${year==='all'?'全部年份':year+' 年'}</button>`).join('')}
  </div>`:''
  return `<div class="lr-review">
    <section class="mc-season"><div><small>${esc(club.name)}</small><h2>${mode==='all'?'历年回顾':mode+' 年回顾'}</h2></div>
      <div><b>${activities.length}</b> 场活动</div><div><b>${honors.length}</b> 项荣誉</div></section>
    ${picker}
    ${trainingReview(ctx,training.filter(matches))}
    <div class="mc-title"><h2>俱乐部荣誉<span class="mc-total">${honors.length}</span></h2></div>
    ${honors.length?`<div class="mc-badges">${honors.map(h=>awardCard(ctx,h,ids.has(h.activity_id))).join('')}</div>`:
      '<p class="mc-soft-empty">暂无荣誉记录。活动结算后，可在申请单中补充荣誉。</p>'}
    <div class="mc-title"><h2>俱乐部活动回顾<span class="mc-total">${activities.length}</span></h2></div>
    ${activities.length?recapList(ctx,activities):'<p class="mc-soft-empty">暂无已结束的活动。</p>'}
  </div>`
}

export function leaderRecap(ctx,id){
  const {data,esc,money}=ctx
  const e=archiveRows(data).find(row=>row.id===id)
  const review=recap(ctx,id)
  if(!e)return review
  const order=!!e.date
  const amounts=[['预算',e.budget],[order&&e.status!=='已结算'?'送审金额':'实付',e.actual]].filter(([,value])=>value!=null)
  if(!amounts.length&&!order)return review
  return review+`<div class="mc-detail">
    ${amounts.length?`<section class="mc-numbers">${amounts.map(([label,value])=>`<div><b>¥${money(value)}</b><span>${label}</span></div>`).join('')}</section>`:''}
    ${order?`<button class="mc-poster-link" data-go="detail" data-id="${esc(e.id)}">查看活动申请单<span>${esc(e.status)} →</span></button>`:''}
  </div>`
}
