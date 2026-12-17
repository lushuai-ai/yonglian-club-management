import {recapList,recap,awardCard} from './member.js'
import {leaderSchedule,eventStatus,reviewedEvents,yearOf} from './leader-schedule.js'
import {totals} from './training-totals.js'
import {clubCertificates} from './certificate-panels.js'

function dateOf(row){
  return row.date||row.start_date||String(row.year||row.date_raw||'')
}
const recentFirst=(a,b)=>dateOf(b).localeCompare(dateOf(a))

function trainingReview({money,esc},rows,sessions){
  const heading='<div class="mc-title"><h2 id="lr-training-title">训练统计</h2></div>'
  if(!rows.length)return heading+'<p class="mc-soft-empty">所选年份暂无训练台账或已完成的训练。</p>'
  const all=totals(rows)
  const recorded=totals(rows.filter(r=>r.sessionId==null)).sessions
  const pending=sessions.filter(t=>!t.completed).length
  const breakdown=[`历史台账 ${recorded} 场`,`已结课 ${all.sessions-recorded} 场`,pending&&`${pending} 场待结课未计入`].filter(Boolean).join(' · ')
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
    ${sessions.length?`<p class="yl-note">${breakdown}</p>`:''}
    ${all.people==null?'<p class="yl-note">部分台账缺少签到名单，无法统计去重人数。</p>':''}
    <details class="mc-point-log">
      <summary>月度明细<span>训练成本　${cost(all)}</span></summary>
      <table aria-label="按月统计训练"><thead><tr><th>月份</th>${labels.map(label=>`<th>${label}</th>`).join('')}<th>训练成本</th></tr></thead>
        <tbody>${monthRows}</tbody></table>
    </details>
  </section>`
}

function trainingRecaps({esc},sessions){
  if(!sessions.length)return ''
  const entry=t=>`<article class="lr-session" data-session-id="${esc(t.id)}">
    <button type="button" data-module="sessions" data-session="${esc(t.id)}" class="lr-session-open" title="查看场次详情" aria-haspopup="dialog">
      <span><b>${esc(t.title)}</b><small>${esc(t.date)}　${esc(t.slot||t.time)} <span>${esc(t.hours)} 课时 · ${esc(t.attendances)} 人签到</span></small></span>
      <span class="yl-tag ${t.completed?'green':'violet'}">${t.completed?'已结课':'待结课'}</span>
    </button>
    ${t.completed&&t.coachProof?'<button type="button" class="yl-btn soft small" data-do="viewTrainingProof" aria-haspopup="dialog">查看打卡照片</button>':''}
  </article>`
  return `<div class="mc-title"><h2>训练场次回顾<span class="mc-total">${sessions.length}</span></h2></div>
    <div class="mc-sheet lr-sessions">
      ${sessions.slice(0,3).map(entry).join('')}
      ${sessions.length>3?`<details class="mc-extra"><summary>更早的训练 · ${sessions.length-3} 场</summary>${sessions.slice(3).map(entry).join('')}</details>`:''}
    </div>`
}

export {reviewedEvents}

export function leaderReview(ctx,filter={},schedule=leaderSchedule(ctx.data)){
  const {data,esc}=ctx
  const club=data.clubs.find(c=>c.id===data.managedClubId)
  const events=reviewedEvents(data,schedule)
  const pastTraining=schedule.training.past
  const byId=new Map(events.map(e=>[e.id,e]))
  const training=[...data.trainingHub.history,...data.trainingHub.rows].filter(r=>r.club_id===club.id)
  const years=[...new Set([...events,...data.honors,...training,...pastTraining].map(yearOf).filter(Boolean))].sort().reverse()
  const mode=years.includes(filter.mode)?filter.mode:'all'
  const matches=row=>mode==='all'||yearOf(row)===mode
  const activities=events.filter(matches)
  const teaching=activities.filter(e=>e.isTeachingRecord).length
  const sessions=pastTraining.filter(matches)
  const honors=data.honors.filter(matches).sort(recentFirst)
  const picker=years.length?`<div class="mc-modes" role="group" aria-label="回顾年份">
    ${['all',...years].map(year=>`<button data-do="filter" data-mode="${year}" aria-pressed="${year===mode}">${year==='all'?'全部年份':year+' 年'}</button>`).join('')}
  </div>`:''
  return `<div class="lr-review">
    <section class="mc-season"><div><small>${esc(club.name)}</small><h2>${mode==='all'?'历年回顾':mode+' 年回顾'}</h2></div>
      <div><b>${activities.length-teaching}</b> 场活动</div>
      ${teaching?`<div class="lr-teaching"><b>${teaching}</b> 条授课记录</div>`:''}
      <div><b>${honors.length}</b> 项荣誉</div></section>
    <div class="lr-toolbar">${picker}
      <button type="button" data-module="attendanceLog" data-year="${mode}" aria-haspopup="dialog" class="yl-btn soft small">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 3v17h17M9 15v-5m5 5V5m5 10v-3"/></svg>
        签到统计
      </button>
    </div>
    ${trainingReview(ctx,training.filter(matches),sessions)}
    ${trainingRecaps(ctx,sessions)}
    <div class="mc-title"><h2>俱乐部荣誉<span class="mc-total">${honors.length}</span></h2>
      <button type="button" class="yl-btn soft small" data-do="addHonor" aria-haspopup="dialog"><span aria-hidden="true">＋</span>填写荣誉</button>
    </div>
    ${honors.length?`<div class="mc-badges">${honors.map(h=>awardCard(ctx,h,byId.get(h.activity_id))).join('')}</div>`:
      '<p class="mc-soft-empty">暂无荣誉记录。点击「填写荣誉」可关联已结束的活动。</p>'}
    ${clubCertificates(ctx,club)}
    <div class="mc-title"><h2>俱乐部活动回顾<span class="mc-total">${activities.length}${teaching?' 条':''}</span></h2></div>
    ${activities.length?recapList(ctx,activities):'<p class="mc-soft-empty">暂无已结束的活动。</p>'}
  </div>`
}

export function leaderRecap(ctx,id){
  const {data,esc,money}=ctx
  const events=reviewedEvents(data)
  const e=events.find(row=>row.id===id)
  const review=recap(ctx,id,events)
  if(!e||e.isTeachingRecord)return review
  if(e.isSample)return review+`<div class="mc-detail"><button class="mc-poster-link" data-go="detail" data-id="${esc(e.id)}">查看体验场名单<span>${esc(eventStatus(e))} →</span></button></div>`
  const order=!!e.date
  const amounts=[['预算',e.budget],[order?'已结算金额':'实付',order&&e.status!=='已结算'?null:e.actual]].filter(([,value])=>value!=null)
  if(!amounts.length&&!order&&!e.settlementStatus)return review
  return review+`<div class="mc-detail">
    ${e.settlementStatus?`<p>${e.settlementStatus==='待结算'?'待管理员结算':'已结算'}</p>`:''}
    ${amounts.length?`<section class="mc-numbers">${amounts.map(([label,value])=>`<div><b>¥${money(value)}</b><span>${label}</span></div>`).join('')}</section>`:''}
    ${order?`<button class="mc-poster-link" data-go="detail" data-id="${esc(e.id)}">查看活动申请单<span>${esc(eventStatus(e))} →</span></button>`:''}
  </div>`
}
