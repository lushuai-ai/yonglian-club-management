import {activityArt} from './activity-art.js'
import {clubCard} from './club-profile.js'
import {profileCard} from './coach-profile.js'

export const showcase=data=>data.showcase||[data.sample].filter(Boolean)
export const activePerson=ctx=>ctx.role==='M001'?(ctx.personId||ctx.role):ctx.role
export function personName(ctx,id=activePerson(ctx)){
  return ctx.data.people?.find(p=>p.id===id)?.name||ctx.roles[id]?.name||id
}
export function greeting(ctx,teams,items){
  const mine=items.filter(e=>!e.wait).length
  const name=personName(ctx)
  return `<div class="mc-hello">
    <span class="mc-kicker">永联文体　/　会员中心</span>
    <strong title="${ctx.esc(name)}" class="${name.length>4?'mc-long-name':''}">你好，${ctx.esc(name)}</strong>
    <span class="mc-summary">已加入 ${teams} 家俱乐部 <i></i> 已报名 ${mine} 场</span>
    <svg viewBox="0 0 260 172" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="mc-sun" x2=".75" y2="1"><stop stop-color="#ffdd63"/><stop offset="1" stop-color="#ff9d24"/></linearGradient>
        <linearGradient id="mc-felt" x2=".72" y2="1"><stop stop-color="#efff80"/><stop offset=".65" stop-color="#c1f538"/><stop offset="1" stop-color="#a6d71d"/></linearGradient>
        <pattern id="mc-grid" width="7.5" height="7.5" patternUnits="userSpaceOnUse"><path d="M0 0H7.5V7.5" stroke="#321a6d" stroke-width="1.8"/></pattern>
      </defs>
      <circle cx="172" cy="103" r="92" fill="url(#mc-sun)"/>
      <path d="M-10 177Q77 131 128 69Q155 34 279 7" stroke="#ffe7af" stroke-width="1.6"/>
      <path d="M-10 169Q77 123 128 61Q155 26 279 -1 M-10 161Q77 115 128 53Q155 18 279 -9" stroke="#ffe7af" stroke-opacity=".52" stroke-width="1.4"/>
      <path d="M26 182C76 162 93 155 139 128C173 108 208 127 283 58L291 188Z" fill="#fe7926"/>
      <g transform="rotate(37 155 80)" stroke-linecap="round">
        <path d="M125 112Q151 147 151 171H164Q164 140 185 113" stroke="#39216c" stroke-width="9"/>
        <path d="M125 109Q149 141 149 169H162Q162 138 183 109" stroke="#fff4d7" stroke-width="6"/>
        <path d="M156 157V211" stroke="#36205e" stroke-width="16"/>
        <path d="M149 162L162 167M149 172L162 177M149 182L162 187M149 192L162 197" stroke="#8160ce" stroke-width="3"/>
        <ellipse cx="159" cy="70" rx="46" ry="61" fill="#5236a0" stroke="#39216c" stroke-width="5"/>
        <ellipse cx="155" cy="68" rx="46" ry="61" fill="#ffbb55" stroke="#fff2d9" stroke-width="8"/>
        <ellipse cx="155" cy="68" rx="41" ry="56" fill="url(#mc-grid)" stroke="#383073" stroke-width="3"/>
        <path d="M115 39Q125 9 153 7" stroke="#fff" stroke-width="4"/>
      </g>
      <g transform="rotate(-26 194 124)"><circle cx="197" cy="129" r="30" fill="#bf502b" opacity=".34"/>
        <circle cx="194" cy="124" r="30" fill="url(#mc-felt)"/>
        <path d="M168 109C182 111 184 136 167 137M208 98C192 115 194 139 213 147" stroke="#fffef1" stroke-width="3.5"/>
        <path d="M178 103Q188 96 198 99" stroke="#f5ffa8" stroke-width="4" stroke-linecap="round"/>
      </g>
      <g transform="rotate(-17 78 62)"><path d="M68 61L68 27L98 21L98 53M68 37L98 31" stroke="#fff8dc" stroke-width="5" stroke-linejoin="round"/>
        <ellipse cx="62" cy="62" rx="9" ry="6.8" fill="#fff8dc"/><ellipse cx="92" cy="55" rx="9" ry="6.8" fill="#fff8dc"/></g>
      <path d="M219 44Q220 57 232 58Q220 59 219 72Q218 59 206 58Q218 57 219 44M96 106Q97 116 106 117Q97 118 96 128Q95 118 86 117Q95 116 96 106" fill="#fff"/>
    </svg></div>`
}
const published=e=>!['待审批','已驳回'].includes(e.status)
const live=data=>data.events.filter(e=>published(e)&&e.status==='报名中')
  .sort((a,b)=>(b.publishedAt||'').localeCompare(a.publishedAt||''))
export const upcoming=data=>[...live(data),...showcase(data),...(data.otherActivities||[])]
const archiveRows=data=>[...data.events.filter(e=>published(e)&&e.status!=='报名中'),...data.archives
  .slice().sort((a,b)=>(b.start_date||'').localeCompare(a.start_date||''))]
const clubIds=e=>e.club_ids||[e.clubId||'C21']
const clubNames=(data,e)=>clubIds(e).map(id=>data.clubs.find(c=>c.id===id)?.name).filter(Boolean).join('、')
const sample=e=>e.isSample||e.id==='TRY-12'
const count=e=>(e.signups||[]).filter(s=>s.status==='已报名').length
const own=(e,person)=>e.signups?.find(s=>s.id===person)?.status
const closed=e=>e.status!=='报名中'||(e.deadline&&Date.now()>=Date.parse(e.deadline+':00+08:00')+60000)
const dateText=d=>d&&/^\d{4}-\d\d-\d\d$/.test(d)?Number(d.slice(5,7))+'月'+Number(d.slice(8,10))+'日':d
function schedule(e){
  return [dateText(e.date),eventTimes(e).time].filter(Boolean).join(' ')
}
const tag=(text,cls='')=>'<span class="mc-tag '+cls+'">'+text+'</span>'
const more=(label,mode='all')=>`<button data-go="events" data-mode="${mode}" class="mc-more">${label} <span aria-hidden="true">→</span></button>`
const title=(text,right='')=>`<div class="mc-title"><h2>${text}</h2>${right}</div>`
const total=n=>'<span class="mc-total">'+n+'</span>'
const clock='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4m9-4v4M3 11h18"/></svg>'
const arrow='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'
const detail=(e,esc)=>`data-go="detail" data-id="${esc(e.id)}"`
const image=(data,e)=>'<span class="mc-art" aria-hidden="true">'+activityArt(e,clubNames(data,e))+'</span>'
const notFound='<section class="yl-card">活动记录已更新，请返回活动列表查看。</section>'
const marked=(e,person)=>{
  const mine=own(e,person)
  if(mine&&e.status==='报名中')return tag(mine,mine==='候补'?'wait':'joined')
  if(closed(e))return tag(e.status==='报名中'?'已截止':'已结束','ended')
  return count(e)>=e.capacity?tag('可候补','wait'):tag('报名中')
}
function tile(ctx,e){
  const {esc,role,data}=ctx
  const person=activePerson(ctx)
  const mine=own(e,person),n=count(e),waiting=n>=e.capacity
  const join=!mine&&!closed(e)&&role==='M001'
  const demo=sample(e)
  const label=demo?'体验场':(e.publisher?esc(e.publisher)+' 发起':'负责人发起')
  return `<article class="mc-event" data-activity="${esc(e.id)}">
    <button class="mc-open" ${detail(e,esc)} aria-label="查看活动 · ${esc(e.name)}">
      <span class="mc-picture">${image(data,e)}${marked(e,person)}</span>
      <span class="mc-info">
        <span class="mc-eyebrow"><span>${esc(clubNames(data,e))}</span><small class="${demo?'':'mc-publisher'}">${label}</small></span>
        <strong title="${esc(e.name)}">${esc(e.name)}</strong>
        <span class="mc-date">${clock}${esc(dateText(e.date))}${e.startTime||e.slot?' '+esc(e.startTime||e.slot.slice(0,5)):''}</span>
      </span>
    </button>
    <div class="mc-action">
      <div class="mc-tally"><span><b>${n}</b> / ${e.capacity} 人</span><progress value="${n}" max="${e.capacity}" aria-label="已报名人数"></progress></div>
      ${join?`<button data-do="signup" data-id="${esc(e.id)}" class="mc-cta ${waiting?'wait':''}">${waiting?'加入候补':e.outsideClub?'报名体验':'立即报名'}</button>`:
        `<button ${detail(e,esc)} class="mc-cta secondary">${mine?'我的报名':'查看详情'}</button>`}
    </div>
  </article>`
}
const grid=(ctx,list)=>`<div class="mc-grid">${list.map(e=>tile(ctx,e)).join('')}</div>`
function archiveTime(e,includeYear=false){
  const start=e.date||e.start_date
  if(!start)return e.date_raw||(e.year?e.year+' 年':'日期待定')
  const prefix=includeYear?start.slice(0,4)+'年':''
  if(e.date)return prefix+schedule(e)
  return prefix+dateText(start)+(e.end_date&&e.end_date!==start?' 至 '+dateText(e.end_date):'')
}
function recapList(ctx,rows){
  const {data,esc}=ctx
  return `<div class="mc-reviews">${rows.map(e=>{
    const people=e.participant_count??e.participants
    const joint=ctx.role==='M002'&&clubIds(e).length>1
    const caption=joint?`联合活动 · ${clubIds(e).length} 家俱乐部参与`:clubNames(data,e)||e.organizer||'年度活动'
    const count=people==null?'':joint?' · 全场 '+esc(people)+' 人':'　·　'+esc(people)+' 人参与'
    return `<button class="mc-recap" data-go="recap" data-id="${esc(e.id)}">
      ${image(data,e)}
      <span><span class="mc-sub">${esc(archiveTime(e,ctx.role==='M002'))}${count}</span>
      <strong>${esc(e.name)}</strong>
      <span class="mc-sub">${esc(caption)}</span></span>
      ${arrow}
    </button>`
  }).join('')}</div>`
}
function clubSelector(ctx,list,club){
  const ids=new Set(list.flatMap(clubIds))
  const choices=ctx.data.clubs.filter(c=>ids.has(c.id)).map(c=>`<option value="${ctx.esc(c.id)}" ${club===c.id?'selected':''}>${ctx.esc(c.name)}</option>`).join('')
  return `<select name="filterClub" aria-label="筛选俱乐部"><option value="">全部俱乐部</option>${choices}</select>`
}
function eventTimes(e){
  const [from,to]=(e.slot||'').match(/\d\d:\d\d/g)||[]
  const start=e.startTime||from||''
  const end=e.endTime||(!e.startTime||e.startTime===from?to:'')||''
  const nextDay=e.endDate&&e.endDate!==e.date
  const finish=nextDay?[dateText(e.endDate),end].filter(Boolean).join(' '):end
  const label=start||'时间待定'
  return {start,time:finish?(start||nextDay?label+'–'+finish:'开始时间待定，'+finish+' 结束'):label}
}
function eventPlace(e){
  return [...new Set([e.venueName,e.location].filter(Boolean))].join(' · ')
}
function activitySession(e,person){
  return {...e,...eventTimes(e),place:eventPlace(e),wait:own(e,person)==='候补'}
}
export function availableActivities(ctx){
  const person=activePerson(ctx)
  return upcoming(ctx.data).filter(e=>!e.outsideClub&&!own(e,person)&&!closed(e)&&count(e)<e.capacity)
    .map(e=>({...activitySession(e,person),requiresSignup:true}))
}
export function reminders(ctx){
  const {data}=ctx,person=activePerson(ctx)
  const leading=ctx.role==='M002'
  const events=upcoming(data).filter(e=>leading?e.clubId===data.managedClubId&&e.status==='报名中':own(e,person))
    .map(e=>activitySession(e,person))
  const lessons=data.trainingHub.sessions
    .filter(t=>t.notified&&!t.completed&&(leading?t.clubId===data.managedClubId:t.registered&&t.roster.includes(person)))
    .map(t=>({...t,...eventTimes(t),lesson:true,name:t.title,place:t.location}))
  return [...events,...lessons].sort((a,b)=>a.date.localeCompare(b.date)||
    (a.start||'24:00').localeCompare(b.start||'24:00'))
}
export function agenda(ctx,items){
  const {data,esc}=ctx
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  const pin='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>'
  const item=e=>{
    const day=new Date(e.date+'T00:00:00Z')
    const diff=(day.getTime()-Date.parse(today))/86400000
    const relative=diff===0?'今天 · ':diff===1?'明天 · ':diff===2?'后天 · ':''
    const date=`<time class="mc-alert-date" datetime="${esc(e.date)}"><b>${esc(dateText(e.date))}</b>${relative}周${'日一二三四五六'[day.getUTCDay()]}</time>`
    const info=`<span class="mc-alert-content">
      <strong>${esc(e.name)}</strong>
      <span class="mc-alert-time">${clock}${esc(e.time)}</span>
      <small>${pin}<span>${esc(e.place||'地点待定')}<span class="mc-alert-club"> · ${esc(clubNames(data,e))}</span></span></small>
    </span>`
    return `<button class="mc-alert" ${detail(e,esc)}>${date}${info}
      ${e.checkedIn?tag('已签到','attended'):tag(e.wait?'候补中':'已报名',e.wait?'wait':'joined')}${arrow}</button>`
  }
  const empty=`<div class="mc-no-reminders">${clock}<div><strong>暂无活动安排</strong>
    <p>报名后，这里会显示活动时间、地点和候补状态。</p></div></div>`
  return `<section id="mc-agenda" aria-labelledby="mc-agenda-title" tabindex="-1">
    <div class="mc-title"><h2 id="mc-agenda-title">我的活动提醒${total(items.length)}</h2><small>北京时间</small></div>
    <div class="mc-schedule">${items.length?items.map(item).join(''):empty}</div>
    ${items.some(e=>e.wait)?'<p class="mc-wait-note">候补尚未确认名额，递补成功后会显示“已报名”。</p>':''}
  </section>`
}
export function recentTraining(ctx,rows){
  const {data,esc}=ctx
  const all=`<button class="mc-more" data-module="sessions">全部训练 <span aria-hidden="true">→</span></button>`
  const card=t=>{
    const coach=data.trainingHub.coaches.find(c=>c.id===t.coachId)
    const info=[clubNames(data,t),t.teachingUnit||coach?.name||'自主训练'].filter(Boolean).join(' · ')
    return `<article class="mc-training-card" data-session-id="${esc(t.id)}">
      <div class="mc-training-head">${image(data,{name:t.name,clubId:t.clubId})}
        <div><small>${esc(info)}</small><h3>${esc(t.name)}</h3></div></div>
      <p>${clock}<b>${esc(dateText(t.date))}　${esc(t.time)}</b></p>
      <p>${esc(t.place||'地点待定')} · ${esc(t.hours)} 课时${t.signupCount>0?` · ${esc(t.signupCount)} 人报名`:''}</p>
      ${t.eventName?`<p>对应活动 · ${esc(t.eventName)}</p>`:''}
      ${t.member?tag('已签到','attended'):`<button class="mc-sign" data-do="checkin" data-session="${esc(t.id)}">训练签到</button>`}
    </article>`
  }
  return `<section id="mc-training" aria-labelledby="mc-training-title" tabindex="-1">
    <div class="mc-title"><h2 id="mc-training-title">我的训练提醒${total(rows.length)}</h2>${all}</div>
    ${rows.length?`<div class="mc-training-grid">${rows.slice(0,3).map(card).join('')}</div>`:
      '<div class="mc-soft-empty">暂无已报名的训练。去「全部训练」选择场次报名后，就能在这里签到。</div>'}
  </section>`
}
export function discovery(ctx,filter){
  const person=activePerson(ctx)
  const events=upcoming(ctx.data).filter(e=>!own(e,person))
  const rows=events.filter(e=>!e.outsideClub&&(!filter.club||clubIds(e).includes(filter.club)))
  const others=events.filter(e=>e.outsideClub&&!closed(e)).sort((a,b)=>
    Number(!!a.isSample)-Number(!!b.isSample)||a.date.localeCompare(b.date)||(a.startTime||'').localeCompare(b.startTime||''))
  const mine=ctx.data.memberships.filter(m=>m.person_id===person)
  const selector=clubSelector(ctx,mine.map(m=>({clubId:m.club_id})),filter.club)
  const expanded=!!filter.moreClubs
  return `<section class="mc-own" aria-label="我所在俱乐部的近期活动">
    ${title('我所在俱乐部的近期活动'+total(rows.length),selector)}
    ${rows.length?grid(ctx,rows):'<div class="mc-soft-empty">暂无可报名的本队活动，已报名和候补场次请看上方「我的活动提醒」。</div>'}
  </section>
  <section class="mc-others" aria-label="其他俱乐部的活动">
    ${title('其他俱乐部的活动'+total(others.length),`<button class="mc-more" data-do="moreClubs" aria-expanded="${expanded}" aria-controls="mc-explore"><span>${expanded?'收起':'更多'}</span>${arrow}</button>`)}
    <div id="mc-explore">${others.length?grid(ctx,others):'<div class="mc-soft-empty">暂无其他俱乐部开放体验的活动。</div>'}</div>
  </section>`
}
const medal='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="9" r="6.6"/><path d="m7.8 14-1.4 7.2 5.6-3 5.6 3-1.4-7.2M10 9l1.4 1.5 3-3.2"/></svg>'
export {archiveRows,recapList,medal}
export function yearReview(ctx,filter){
  const {data,esc}=ctx,person=activePerson(ctx)
  const m=data.merit
  const confirmed=new Set(m.details.filter(d=>d.kind==='activity').map(d=>d.id))
  const list=archiveRows(data)
  const attended=list.filter(e=>confirmed.has(e.id))
  const pending=list.filter(e=>!confirmed.has(e.id)&&own(e,person)==='已报名')
  const publicRows=list.filter(e=>!confirmed.has(e.id)&&own(e,person)!=='已报名')
  const archive=publicRows.filter(e=>!filter.club||clubIds(e).includes(filter.club))
  const honors=m.honors.slice()
  if(m.award)honors.unshift({name:m.year+' 年度优秀会员',date:m.award.at.slice(0,10),issuer:'永联文体俱乐部',level:'年度'})
  const badges=honors.map(h=>`<div class="mc-badge"><span>${medal}</span>
    <div><b>${esc(h.name)}</b><small>${esc([h.date,h.level,h.issuer].filter(Boolean).join(' · '))}</small></div></div>`).join('')
  return `<section class="mc-season"><div><small>我的年度记录</small><h2>${m.year} 年回顾</h2></div>
    <div><b>${attended.length}</b> 场参与</div><div><b>${honors.length}</b> 项荣誉</div></section>`+
    title('我的参与与荣誉')+
    (badges?`<div class="mc-badges">${badges}</div>`:'')+
    (attended.length?recapList(ctx,attended):'')+
    (!attended.length&&!badges?'<p class="mc-soft-empty">还没有确认到场的活动或个人荣誉。负责人确认后，会显示在这里。</p>':'')+
    (pending.length?'<p class="mc-waiting">已结束 · 等待负责人确认到场</p>'+recapList(ctx,pending):'')+
    title('俱乐部活动回顾'+total(archive.length),clubSelector(ctx,publicRows,filter.club))+
    (archive.length?recapList(ctx,archive):'<p class="mc-soft-empty">暂无其他活动回顾。</p>')
}
function checkinHistory({data,esc}){
  const {records,counts}=data.attendance||{records:[],counts:{activity:0,training:0}}
  const labels={activity:'活动',training:'训练',daily:'历史打卡'}
  return title('我的签到记录')+`<details class="mc-mark-log">
    <summary>活动 ${counts.activity} 场　训练 ${counts.training} 场</summary>
    ${records.map(r=>`<article>
      <div class="mc-line"><b>${esc(r.title)}</b>${tag(r.valid?(r.isSample?'体验场':labels[r.kind]):r.cancelledAt?'训练已取消':'已撤销',r.valid?'joined':'ended')}</div>
      <small>${esc(r.name)} · ${esc(r.at)} · ${esc(r.source)}</small>
      ${r.place?`<small>${esc(r.place)}</small>`:''}
    </article>`).join('')||'<p>还没有签到记录。</p>'}
    <p>按本人实际签到的场次统计。体验场不计积分。${counts.daily?'旧版打卡保留在记录中，不计入出勤。':''}</p>
  </details>`
}
export function memberProfile(ctx,clubs){
  const {data,esc}=ctx
  const m=data.merit
  const name=personName(ctx)
  const kinds=[['activity','计分活动','场'],['training','训练签到','场']]
  if(m.daily)kinds.push(['daily','历史打卡','天'])
  return `<section class="mc-account">
    <div class="mc-account-row"><span>${esc(name.slice(0,1))}</span><h2>${esc(name)}</h2><small>会员 · ${esc(activePerson(ctx))}</small></div>
    <div class="mc-score"><div><small>${m.year} 年度积分</small><strong>${m.points}<em>分</em></strong></div>
      ${m.award?`<span>${medal} 年度优秀会员</span>`:''}</div>
    <div class="mc-score-items">${kinds.map(([key,label,unit])=>`<div><span>${label}</span><b>${m[key]} ${unit}</b><small>每${unit} +${m.rules[key]} 分</small></div>`).join('')}</div>
    <details class="mc-point-log"><summary>积分明细 · ${m.details.length} 条</summary>
      <p>正式活动签到后，在活动结束时计分，负责人可补记或撤销。候补、仅报名和体验场不计分。${m.daily?'旧版打卡积分已保留。':''}</p>
      ${m.details.map(d=>`<div><time>${esc(d.date.slice(5))}</time><span>${esc(d.title)}</span><b>+${d.points}</b></div>`).join('')}
    </details>
  </section>`+profileCard(ctx)+checkinHistory(ctx)+title('我的队伍'+total(clubs.length))+
    `<div class="mc-teams">${clubs.map(c=>clubCard(ctx,c)).join('')}</div>`
}
export function catalogue(ctx,filter){
  const {data,esc}=ctx,person=activePerson(ctx)
  const list=upcoming(data),history=archiveRows(data)
  const {mode,club}=filter
  const matches=e=>!club||clubIds(e).includes(club)
  const offers=list.filter(e=>matches(e)&&(
    mode==='all'||mode==='open'&&!closed(e)&&!own(e,person)&&count(e)<e.capacity||
    mode==='mine'&&own(e,person)))
  const past=history.filter(e=>matches(e)&&(mode==='all'||mode==='past'||mode==='mine'&&own(e,person)))
  const clubs=new Set([...list,...history].flatMap(clubIds))
  const choices=data.clubs.filter(c=>clubs.has(c.id)).map(c=>`<option value="${esc(c.id)}" ${c.id===club?'selected':''}>${esc(c.name)}</option>`).join('')
  const controls=title('活动广场',`<select name="filterClub" aria-label="筛选俱乐部"><option value="">全部俱乐部</option>${choices}</select>`)+
    `<div class="mc-modes">${Object.entries({all:'全部',open:'可报名',mine:'我的报名',past:'活动回顾'}).map(([key,label])=>
      `<button data-do="filter" data-mode="${key}" aria-pressed="${key===mode}">${label}</button>`).join('')}</div>`
  return controls+
    (offers.length?title('近期活动'+total(offers.length),'<button class="mc-more" data-do="refresh">刷新</button>')+grid(ctx,offers):'')+
    (past.length?title('2026 年活动回顾'+total(past.length))+recapList(ctx,past):'')+
    (!offers.length&&!past.length?`<div class="mc-empty"><h3>${mode==='mine'?'这里还没有你的报名':'暂时没有符合条件的活动'}</h3>${more('查看全部活动')}</div>`:'')
}
export function sampleRoster(ctx){
  return '<details class="mc-roster"><summary>体验场报名名单 <small>演示专用 · 不计年度预算</small></summary>'+
   showcase(ctx.data).map(e=>`<button ${detail(e,ctx.esc)}><span>${ctx.esc(e.name)}</span><b>${count(e)} / ${e.capacity} 人</b>${arrow}</button>`).join('')+'</details>'
}
export function sampleDetail(ctx,e){
  const {esc,data}=ctx
  return title('体验场报名名单')+'<section class="yl-card"><h3>'+esc(e.name)+'</h3><p class="yl-note">'+esc(clubNames(data,e)+' · '+schedule(e))+
    '</p><p class="yl-note">报名与候补体验场，不计入年度活动及预算。</p></section>'+
    '<section class="yl-card"><h3>已报名 '+count(e)+' / '+e.capacity+' 人</h3>'+
    (e.signups.map(s=>'<div class="mc-person"><span>'+esc(s.name)+' · '+esc(s.id)+(s.trial?' · 跨队体验':'')+'</span><b>'+esc(s.status)+'</b></div>').join('')||'<p class="yl-note">暂无报名</p>')+'</section>'
}
const facts=(pairs,esc)=>'<dl class="mc-facts">'+pairs.filter(([,v])=>v!=null&&v!=='').map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>'
const prose=(name,text,esc)=>text?'<section class="mc-prose"><h3>'+name+'</h3><p>'+esc(text)+'</p></section>':''
function mast(ctx,e,isPast){
  const {data,esc}=ctx
  const source=e.club_ids?(e.数据来源==='演示数据'?'演示数据':'年度台账'):sample(e)?'体验场 · 演示':(e.publisher||'负责人')+' 发起 · 演示'
  return `<div class="mc-banner">${image(data,e)}</div>
    <section class="mc-sheet"><div class="mc-line">${isPast?tag('活动回顾','ended'):marked(e,activePerson(ctx))}<span>${esc(source)}</span></div>
    <h2>${esc(e.name)}</h2>
    ${facts([['参与俱乐部',clubNames(data,e)],['活动时间',archiveTime(e,ctx.role==='M002')],['活动地点',eventPlace(e)],
      ['主办组织',e.organizer],['开展单位',e.implementer],['活动级别',e.level],['活动类型',e.activityType||e.activity_type],['报名截止',!isPast&&e.deadline?e.deadline.replace('T',' '):'']],esc)}
    </section>`
}
export function recap(ctx,id){
  const {data,esc}=ctx
  const e=archiveRows(data).find(a=>a.id===id)
  if(!e)return notFound
  const medals=data.honors.filter(r=>r.activity_id===e.id)
  const stories=data.publicity.filter(r=>r.activity_id===e.id)
  const stats=[['参与人数',e.participant_count??e.participants],['参演人数',e.performer_count??e.performers],['参与俱乐部',clubIds(e).length]]
    .filter(([,v])=>v!=null)
  const statsBox=stats.length>1?`<div class="mc-numbers">${stats.map(([k,v])=>`<div><b>${esc(v)}</b><span>${k}</span></div>`).join('')}</div>`:''
  return '<div class="mc-detail">'+mast(ctx,e,true)+statsBox+
    prose('活动复盘',e.review_note||e.recap,esc)+prose('活动介绍',e.purpose,esc)+
    prose('获奖情况',e.award,esc)+
    prose('活动荣誉',medals.map(h=>[h.name,h.recipient_name||h.recipient_org,h.issuer].filter(Boolean).join(' · ')).join('\n'),esc)+
    prose('相关报道',stories.map(p=>[p.title,p.media,p.date].filter(Boolean).join(' · ')).join('\n'),esc)+
    (e.source_sheet?'<p class="mc-caption">来源 · '+esc(e.source_sheet)+' · 第 '+esc(e.source_row)+' 行</p>':'')+
    '</div>'
}
export function memberDetail(ctx,e){
  if(!e||!published(e))return notFound
  if(e.status!=='报名中')return recap(ctx,e.id)
  const {role,esc}=ctx
  const mine=own(e,activePerson(ctx)),n=count(e),waiting=e.signups.length-n,maxed=n>=e.capacity
  const sign=role==='M001'
  const label=mine?(mine==='候补'?'退出候补':'取消报名'):maxed?'加入候补':e.outsideClub?'报名体验':'立即报名'
  const check=role==='M001'&&mine==='已报名'?`<button class="yl-btn" data-do="signActivity" data-id="${esc(e.id)}">${e.checkedIn?'已签到 · 查看记录':'活动签到'}</button>`:''
  const action=sign&&!e.checkedIn&&(mine||!closed(e))?`<button class="yl-btn ${mine?'soft':''}" data-do="${mine?'cancel':'signup'}" data-id="${esc(e.id)}">${label}</button>`:''
  const button=action||check?`<div class="yl-bar">${action}${check}</div>`:''
  return `<div class="mc-detail">${mast(ctx,e,false)}
    <section class="mc-prose"><div class="mc-line"><h3>报名情况</h3><strong>${n} / ${e.capacity} 人</strong></div>
    ${e.outsideClub?'<p>本场开放跨俱乐部体验。想长期参加训练，可在「我的 → 我的队伍」申请加入。</p>':''}
    <progress max="${e.capacity}" value="${n}"></progress>
    <p>${mine?'我的报名 · '+mine:closed(e)?'报名已截止':maxed?'名额已满，有人取消时按候补顺序递补。':'还可报名 '+(e.capacity-n)+' 人'}${waiting?'　·　候补 '+waiting+' 人':''}</p></section>
    ${prose('活动介绍',e.purpose,esc)}
    ${prose('活动安排',e.plan,esc)}
    ${!sample(e)&&role==='M001'?'<button class="mc-poster-link" data-module="poster" data-id="'+esc(e.id)+'">查看宣传海报 '+arrow+'</button>':''}
    ${button}</div>`
}
