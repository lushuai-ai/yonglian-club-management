import {budgetEditor,bindBudget,budgetTotal,budgetPayload,draftLines,lineInfo} from './proposal-budget.js'
import {bindChoices} from './booking.js'
import {rosterButton,bindRoster} from './session-roster.js'
import {noticePanel,bindNotice} from './notice.js'
import {activePerson,personName,showcase,greeting,discovery,recentTraining,reminders,agenda,yearReview,memberProfile,catalogue,recap,memberDetail,sampleRoster,sampleDetail} from './member.js'
import {circle,bindCircle,unbindCircle} from './circle.js'
import {joinEntry,openClubJoin} from './club-join.js'
import {clubCard} from './club-profile.js'
import {leaderReview,leaderRecap} from './leader-review.js'
import {requestCoachProof,viewCoachProof,confirmTrainingCancellation} from './coach-proof.js'
import {bindProfile} from './coach-profile.js'
import {coachPage,bindCoach} from './ai-coach.js'
import {renderAchievements,bindAchievements} from './achievements.js'
import {eventInfo,bindEventFiles,baseFields,formFields,applicationExtras,
  settlementFields,settlementExtras,bindSettlementFiles} from './event-extra.js'

const paths = {
  camera:'M3 8a2 2 0 0 1 2-2h3l2-3h4l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  pulse:'M2 12h4l3-8 5 16 3-8h5',
  house:'M3 11L12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  home:'M2 20h20L12 3 2 20Zm6 0 4-7 4 7',
  audit:'M9 3h6v4H9zM9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M8.5 14l2.5 2.5 5-5',
  events:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-3v6m10-6v6M3 11h18',
  me:'M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM3 22a9 7 0 0 1 18 0',
  back:'m15 5-7 7 7 7', next:'m9 5 7 7-7 7', add:'M12 4v16M4 12h16', ok:'m4 12 5 5L20 6',
  refresh:'M21 11a9 9 0 1 0-2 7m2-14v7h-7', bell:'M10 21h4M5 11a7 7 0 0 1 14 0v3l2 3H3l2-3v-3Zm7-9v2',
  music:'M9 18V5l12-3v13M9 8l12-3M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12-3a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  clock:'M12 7v5l4 2m5-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  sparkle:'M10 3Q10 12 2 13 10 14 10 22 11 14 19 13 11 12 10 3ZM19 2v6m-3-3h6',
  close:'M5 5l14 14M19 5 5 19', checkin:'M14 2 4 14h7l-1 8 10-12h-7Z',
  map:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
}
const icon = (name, size = 18) => `<svg class="yl-icon" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
const logo = '<svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="10" fill="#ff682f"/><circle cx="21" cy="8" r="3" fill="#ffe57c"/><path d="M5 24 13.8 8l4.3 8 2.2-3.6L27 24h-4.4l-2.5-4.7-2.2 4L14 16l-4.4 8Z" fill="#fff"/></svg>'
const cover = `<svg class="yl-art" viewBox="0 0 190 154" fill="none" aria-hidden="true">
  <circle cx="115" cy="91" r="68" fill="#ffb441"/><circle cx="115" cy="91" r="58" stroke="#ffe672" stroke-dasharray="2 5" stroke-width="2"/>
  <path d="M4 115q32-44 95-23t98-35M7 125q32-44 95-23t98-35M10 135q32-44 95-23t98-35" stroke="#fff1ba" opacity=".6" stroke-width="1.5"/>
  <path d="M82 121c-39 32-5 44 39 23 60-28 68-9 62 22" stroke="#362051" stroke-width="4" stroke-linecap="round"/>
  <g transform="rotate(34 108 82)">
   <rect x="102" y="99" width="12" height="34" rx="5" fill="#462147"/>
   <path d="M90 69h36l-9 54H99Z" fill="#462147"/><path d="M90 69h24l-6 54h-9Z" fill="#693a7d"/>
   <path d="M98 116h20" stroke="#ffbf54" stroke-width="4"/><rect x="101" y="87" width="6" height="14" rx="3" fill="#ffe2b5"/>
   <circle cx="108" cy="51" r="29" fill="#ffefd2"/><path d="M131 33a29 29 0 0 1-45 36q38 7 45-36" fill="#ffcea0"/>
   <path d="M80 51h56" stroke="#4d2b5f" stroke-width="7" stroke-linecap="round"/>
   <path d="M86 42h43M91 35h34M98 28h19" stroke="#f29e66" stroke-width="3" stroke-dasharray="1 5" stroke-linecap="round"/>
  </g>
  <path d="m43 59 1-24 22-6-1 23c0 7-13 9-13 2 0-4 6-7 9-6l1-11-14 4-1 18c0 7-13 9-13 2 0-4 6-7 9-6Z" fill="#fff6d8"/>
  <path d="M153 104q1-10 10-11-9-1-10-11-1 10-10 11 9 1 10 11ZM86 31q1-9 9-9-8-1-9-9-1 8-9 9 8 0 9 9Z" fill="#fff"/>
  <path d="m160 27 9-7m-6 17 13-2m-25-14 3-9" stroke="#ffed99" stroke-width="4" stroke-linecap="round"/>
</svg>`
const staffTabs={home:'首页',feed:'文体圈',year:'回顾',audit:'审核',me:'我的'}
const memberTabs={home:'首页',coach:'AI教练',feed:'文体圈',year:'回顾',me:'我的'}
let tabs=staffTabs
let host, api, data, role, esc, money, leader, page, selected, tab, draft, settlement, busy
let filter={mode:'all',club:''},returnTop=0
const myClubs = () => data.clubs.filter(c => data.memberships.some(m => m.person_id === activePerson(api) && m.club_id === c.id))
const heading = (label, more='') => `<div class="yl-heading"><h2>${label}</h2>${more}</div>`
const link = (label, dest, id='') => `<button class="yl-link" data-go="${dest}" data-id="${esc(id)}">${label}${icon('next',15)}</button>`
const amount = n => n == null ? '未填' : '¥' + money(n)
const clubOf = e => data.clubs.find(c=>c.id===(e?.clubId || 'C21')) || data.stats.choir
const moduleLink = (key,text,id='') => `<button class="yl-link" data-module="${key}" data-id="${esc(id)}">${text}${icon('next',15)}</button>`
const tag = (label, color='') => `<span class="yl-tag ${color}">${esc(label)}</span>`
const card = html => `<section class="yl-card">${html}</section>`
const note = html => `<p class="yl-note">${html}</p>`
const row = (left,right) => `<div class="yl-row">${[left,right].map(x=>String(x).startsWith('<')?x:`<span>${x}</span>`).join('')}</div>`
const button = (action,label,kind='',disabled=false) => `<button type="button" data-do="${action}" class="yl-btn ${kind}" ${disabled?'disabled':''}>${label}</button>`

function hero() {
  const club = clubOf({clubId:data.managedClubId})
  let label = '永联文体 · 会员中心', title = '你好，' + esc(personName(api)), line = '我的队伍　' + myClubs().length + ' 家'
  if (leader) {
    label = esc(club.name)+' · 2026 可用余额'
    title = amount(club.available)
    line = '年度额度 ' + amount(club.limit)
  }
  return `<button class="yl-hero" data-go="me">${cover}<span>${label}</span><strong>${title}</strong><span>${line}${icon('next',15)}</span></button>`
}
function bySchedule(a,b){
  const start=e=>e.date+' '+(e.startTime||e.time||'')
  return start(a).localeCompare(start(b))
}
function recent(items,finished){
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  const priority=e=>finished(e)?2:(e.endDate||e.date)<today?1:0
  return items.sort((a,b)=>priority(a)-priority(b)||(priority(a)?-1:1)*bySchedule(a,b)).slice(0,3)
}
function eventTeaching(e){
  if(['待审批','已驳回'].includes(e.status))return ''
  if(e.teachingUnit)return row('授课单位',esc(e.teachingUnit))
  if(e.coachName)return row('授课教练',esc(e.coachName))
  return e.coachId===null?row('授课安排','未指定'):''
}
function eventCard(e){
  const time=[e.startTime,e.endTime].filter(Boolean).join('–')
  const total=confirmed(e).length
  const waiting=e.signups.filter(s=>s.status==='候补').length
  return `<section class="yl-card yl-training yl-event">
    ${row(`<h3>${icon('events',17)}${esc(e.name)}</h3>`,statusTag(e))}
    <div class="yl-facts">${note(icon('clock',15)+esc(e.date)+'　'+esc(time||'时间待定'))}${note(icon('map',15)+esc(e.location||e.venueName||'地点待定'))}</div>
    <div class="yl-roll">${row('报名人数',`<b>${total} / ${e.capacity} 人</b>`)}
      ${row('候补人数',`${waiting} 人`)}${eventTeaching(e)}</div>
    <div class="yl-event-footer">${rosterButton(e,'event')}${attendanceLink(e,'activity')}<button class="yl-link" ${detailAttr(e)}>查看详情${icon('next',15)}</button></div>
    ${e.coachProof||['待结算','结算退回'].includes(e.status)?proofButton(e,false):''}
  </section>`
}
function leaderHome(){
  const events=recent([...data.events,...showcase(data)],e=>e.status==='已结算')
  const lessons=recent([...data.trainingHub.sessions],t=>t.completed)
  const urgent=data.events.filter(e=>['已驳回','结算退回','待结算'].includes(e.status)).length
  return `<div class="yl-staff-top">${hero()}<div class="yl-staff-actions">${leaderActions()}</div></div>
    <div class="yl-staff-panels">
      <div>${heading('近期活动',link(urgent?`${urgent} 项待处理 · 全部活动`:'全部活动','me','orders'))}
        ${events.map(eventCard).join('')||card(note('暂无活动，请在活动申请中提交方案。'))}</div>
      <div>${heading('近期训练',moduleLink('sessions','全部训练'))}
        ${lessons.map(trainingCard).join('')||card(note('暂无训练，可在训练申请中安排场次。'))}</div>
    </div>`
}
function coachRosters(){
  const items=data.coachSessions
  if(!items?.length)return ''
  return `<section class="yl-coach-rosters">${heading('我的带队场次',tag('教练'))}
    <div class="yl-card">${items.slice().sort(bySchedule).map(t=>`
    <div class="yl-coach-row">${tag(t.kind==='event'?'活动':'训练',t.kind==='event'?'green':'violet')}
      <div><h3>${esc(t.title)}</h3>${note(esc([clubOf(t).name,t.date,t.time].filter(Boolean).join(' · ')))}</div>
      ${rosterButton(t,t.kind)}</div>`).join('')}</div></section>`
}
function trainingNotices(){
  const cancelled=(data.trainingHub.cancelled||[]).filter(t=>!t.readAt)
  if(!cancelled.length)return ''
  return `<section class="mc-cancellations" aria-label="训练取消通知" aria-live="polite">
    ${cancelled.map(t=>`<article data-cancelled-session="${esc(t.id)}">
      <span class="mc-alert-icon">${icon('bell',19)}</span>
      <div><h3>训练已取消<span>${esc(t.title)}</span></h3>
        <p><span>${esc(t.date)}　${esc(t.slot)}</span><span>${esc(t.location)} · ${esc(clubOf(t).name)}</span></p></div>
      <button type="button" data-do="training.ackCancellation" data-id="${esc(t.id)}" aria-label="知道了，${esc(t.title)}已取消">知道了</button>
    </article>`).join('')}
  </section>`
}
function home(){
  if(leader)return leaderHome()
  const items=reminders(api)
  const lessons=items.filter(e=>e.lesson)
  const activities=items.filter(e=>!e.lesson)
  return '<div class="mc-top">'+greeting(api,myClubs().length,items)+shortcuts(activities.length,lessons.length)+'</div>'+
    trainingNotices()+agenda(api,activities)+recentTraining(api,lessons)+coachRosters()+discovery(api,filter)
}

const leaderActions = () => `<div class="yl-actions yl-leader-actions">
  ${button('create',icon('add')+'活动申请')}
  <button type="button" class="yl-btn yl-lesson-link" data-module="trainingApply">${icon('pulse')}训练申请</button>
  <button type="button" class="yl-btn yl-sign-link" data-do="daily" aria-haspopup="dialog">${icon('checkin')}签到打卡</button>
  <button type="button" class="yl-btn yl-venue-link" data-module="venues">${icon('events')}场地情况</button>
  </div><div class="yl-leader-records">
    ${moduleLink('sessions','训练排期<span>与申请记录</span>')}
    ${link('教练签到'+badge(proofItems().filter(item=>item.ready).length),'proofs')}
    ${moduleLink('attendanceLog','签到统计')}
  </div>`
const badge=count=>count?`<b class="yl-pending" aria-label="${count} 项待处理">${count}</b>`:''
function attendanceLink(item,kind){
  const lesson=kind==='training'
  if(lesson?!item.notified||item.completed:item.status!=='报名中')return ''
  const signed=data.attendance.records.some(r=>r.valid&&r.kind===kind&&r.id===item.id&&r.person===role)
  const attrs=lesson?`data-do="checkin" data-session="${item.id}"`:`data-do="signActivity" data-id="${esc(item.id)}"`
  return `<button class="yl-self-sign" ${attrs} aria-haspopup="dialog" data-signed="${signed}">
    ${icon(signed?'ok':'checkin',16)}${signed?'本人已签到':lesson?'训练签到':'活动签到'}</button>`
}
const confirmed = e => e.signups.filter(s => s.status === '已报名')
const statusTag = e => tag(e.status,({'报名中':'green','已驳回':'red','已结算':'grey','结算退回':'red','结算待审':'violet'})[e.status])
const detailAttr = e => `data-go="detail" data-id="${esc(e.id)}"`
const refreshBtn = () => `<button data-do="refresh" class="yl-link" aria-label="刷新数据">${icon('refresh',15)}刷新</button>`
const shortDate = date => `${Number(date.slice(5,7))}月${Number(date.slice(8,10))}日`

function shortcuts(total,lessons){
  const daily=`<button data-do="daily" aria-haspopup="dialog"><span>${icon('checkin',23)}</span><b>签到打卡</b></button>`
  const reminder=`<button data-do="agenda" aria-controls="mc-agenda"><span>${icon('bell',23)}${total?`<em>${total}</em>`:''}</span><b>活动提醒</b></button>`
  const training=`<button data-do="recentTraining" aria-controls="mc-training"><span>${icon('pulse',23)}${lessons?`<em>${lessons}</em>`:''}</span><b>训练提醒</b></button>`
  return `<div class="yl-shortcuts">${daily}${reminder}${training}</div>`
}
function showAgenda(id){
  const agenda=host.querySelector('#mc-agenda')
  if(!agenda)return
  const row=id&&agenda.querySelector(`[data-id="${CSS.escape(id)}"]`)
  const target=row||agenda
  target.focus({preventScroll:true})
  target.scrollIntoView({block:row?'center':'start'})
  if(row&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    row.animate([{backgroundColor:'#ffebdc'},{backgroundColor:'transparent'}],{duration:1800})
  }
}
function attendanceRow(e,r){
  const canMark=!['待审批','已驳回','报名中'].includes(e.status)&&r.status==='已报名'
  const status=canMark?`<button type="button" class="mc-check" data-do="merit.attendance" data-person="${esc(r.id)}" aria-pressed="${!!r.attended}">${r.attended?'已到场 · 撤销':'确认到场'}</button>`:tag(r.attended?'已签到':r.status,r.status==='候补'?'violet':'green')
  return row(esc(r.name)+' · '+esc(r.id)+(r.trial?' · 跨队体验':''),status)
}

function orderRow(e){
  const info = e.status==='报名中' ? `已报名 ${confirmed(e).length}/${e.capacity} 人` :
    e.status==='已结算' ? '实付 '+amount(e.actual) : '预算 '+amount(e.budget)
  return `<button class="yl-card yl-order" ${detailAttr(e)}>
    ${row(`<h3>${esc(e.name)}</h3>`,statusTag(e))}
    ${row(note(esc(clubOf(e).name)+' · 演示 · '+shortDate(e.date)+' · '+info),icon('next',16))}
    ${eventTeaching(e)}
  </button>`
}

function proofItems(){
  const events=data.events.filter(e=>!['待审批','已驳回'].includes(e.status)&&
    (e.coachProof||['报名中','待结算','结算退回'].includes(e.status)))
    .map(e=>({item:e,title:e.name,lesson:false,ready:!e.coachProof&&e.status!=='报名中'}))
  const trainings=data.trainingHub.sessions.filter(t=>t.coachId||t.teachingUnit||t.coachProof).map(t=>({item:t,title:t.title,lesson:true,
    ready:!t.coachProof}))
  return [...events,...trainings].sort((a,b)=>bySchedule(b.item,a.item))
}
function proofButton(item,lesson){
  const saved=!!item.coachProof
  const action=lesson?(saved?'viewTrainingProof':'finishTraining'):(saved?'viewEventProof':'eventProof')
  const label=saved?'查看打卡照片':!lesson?'上传教练打卡照片':item.completed?'补交教练打卡照片':'结束训练并提交凭证'
  return `<button class="yl-btn soft" data-do="${action}" data-id="${esc(item.id)}">${icon('camera',17)}${label}</button>`
}
function proofPage(){
  const items=proofItems()
  const render=({item:t,title,lesson,ready})=>{
    const proof=t.coachProof
    const who=[t.teachingUnit,proof?.name||(lesson?trainingCoach(t):t.coachName)].filter(Boolean).join(' · ')
    const time=lesson?t.time:[t.startTime,t.endTime].filter(Boolean).join('–')
    let noteText
    if(proof)noteText=`${proof.at} 已提交`
    else if(ready&&t.teachingUnit)noteText='请填写实际到场的教练姓名并上传本场打卡照片。'
    else if(ready)noteText=lesson&&!t.completed?'训练结束后提交照片，同时登记教练课时。':'请核对教练姓名并上传本场打卡照片。'
    else noteText='请在活动详情中结束活动后上传。'
    return `<section class="yl-card" ${lesson?`data-session-id="${t.id}"`:''}>
      ${row(`<h3>${esc(title)}</h3>`,tag(lesson?'训练':'活动',lesson?'violet':'green'))}
      ${note(esc([t.date,time,who].filter(Boolean).join(' · ')))}
      ${note(esc(noteText))}
      ${proof||ready?proofButton(t,lesson):`<button class="yl-link" ${detailAttr(t)}>查看活动详情${icon('next',15)}</button>`}
    </section>`
  }
  const group=(label,rows)=>rows.length?heading(label,tag(rows.length+' 场','grey'))+
    `<div class="yl-proof-list">${rows.map(render).join('')}</div>`:''
  return heading('教练签到',refreshBtn())+
    note('请在场次结束后核对教练姓名，代教练上传打卡照片。活动没有教练参加时，可在活动结算中注明。')+
    (items.length?group('待上传',items.filter(r=>r.ready))+
      group('尚未结束',items.filter(r=>!r.ready&&!r.item.coachProof))+
      group('已上传',items.filter(r=>r.item.coachProof)):card(note('本俱乐部暂无需要教练签到的场次。')))
}
function trainingCoach(t){
  return t.coachId?(data.trainingHub.coaches.find(c=>c.id===t.coachId)?.name||t.coachId):''
}
function trainingCard(t){
  const state=t.completed?'已完成':t.notified?'已通知':'待通知'
  const members=t.signs.filter(s=>s.type==='member').map(s=>personName(api,s.person))
  const proof=t.coachProof
  const coached=t.coachId||t.teachingUnit||proof
  const who=proof?.name||trainingCoach(t)
  const status=proof?'已提交打卡照片':t.teacher?'历史签到 · 待补照片':'待负责人确认'
  const finish=coached?proofButton(t,true):!t.completed?button('training.complete','结束训练','soft'):''
  const notify=!t.notified&&!t.completed?button('notify',icon('bell',16)+'发送训练通知','soft'):''
  const cancel=!t.completed&&!t.teacher&&!proof?'<button type="button" class="yl-cancel-session" data-do="training.cancel">取消当天训练</button>':''
  return `<section data-session-id="${t.id}" class="yl-card yl-training">
      ${row(`<h3>${icon('music',17)}${esc(t.title)}</h3>`,tag(state,t.completed?'grey':t.notified?'green':'violet'))}
      <div class="yl-facts">${note(icon('clock',15)+esc(t.date)+'　'+esc(t.time)+' · '+t.hours+' 课时')}${note(icon('map',15)+esc(t.location))}</div>
      <div class="yl-roll">${row('对应活动',esc(t.eventName||'日常活动'))}
        ${row('报名人数',`<b>${t.signupCount} 人</b>`)}${row('到场签到',members.length?esc(members.join('、'))+' · '+members.length+' 人次':'尚未签到')}
        ${t.teachingUnit?row('授课单位',esc(t.teachingUnit)):''}
        ${coached?row('教练签到',[esc(who),status].filter(Boolean).join(' · ')):row('授课安排','自主训练（无教练）')}</div>
      <div class="yl-event-footer">${rosterButton(t,'training')}${attendanceLink(t,'training')}${cancel}</div>
      ${notify||finish?`<div class="yl-session-actions">${notify}${finish}</div>`:''}
    </section>`
}
async function trainingProof(action,sessionId){
  const t=data.trainingHub.sessions.find(s=>s.id===sessionId)
  if(action==='viewTrainingProof')return viewCoachProof(api,{kind:'training',id:t.id,title:t.title})
  const saved=await requestCoachProof(api,{
    title:t.title,when:[`${t.date} ${t.time} · ${t.hours} 课时`,t.teachingUnit].filter(Boolean).join(' · '),expectedName:trainingCoach(t),
    submitLabel:t.completed?'补交打卡照片':'结束训练并提交凭证',
    onSubmit:coachProof=>api.act(t.completed?'training.attachProof':'training.complete',{sessionId:t.id,coachProof})
  })
  if(saved){
    await api.refresh()
    api.toast(t.teachingUnit?'已保存授课单位的教练签到凭证':t.completed?'教练凭证已补交，原课时不变':'训练已完成，教练课时已登记')
  }
}
function eventCoachCard(e){
  const proof=e.coachProof
  const absent=settlement.coachAttended===false&&!proof
  return `<section class="yl-card cp-event" id="yl-event-coach">
    ${row('<h3>教练签到</h3>',tag(proof?'已提交':absent?'无教练参加':'待确认',proof?'green':absent?'grey':'violet'))}
    ${proof?note(`${esc(proof.name)} · ${esc(proof.at)} 提交`):note('如有教练参加，请填写姓名并上传本场打卡照片。')}
    <div class="yl-actions">
      ${proof?button('viewEventProof','查看打卡照片','soft'):''}
      ${button('eventProof',proof?'更换凭证':'上传教练凭证',proof?'soft':'')}
      ${!proof?`<button type="button" class="yl-btn cp-absent" data-do="noCoach" aria-pressed="${absent}">本场无教练</button>`:''}
    </div>
  </section>`
}
async function eventProof(action,id){
  const e=eventById(id)
  if(action==='viewEventProof')return viewCoachProof(api,{kind:'event',id,title:e.name})
  if(action==='noCoach'){
    settlement.coachAttended=settlement.coachAttended===false?null:false
    host.querySelector('#yl-event-coach').outerHTML=eventCoachCard(e)
    return
  }
  const saved=await requestCoachProof(api,{title:e.name,when:[e.date,e.teachingUnit].filter(Boolean).join(' · '),initialName:e.coachProof?.name||e.coachName,
    onSubmit:async coachProof=>{
      e.coachProof=await api.act('coachProof.event',{id:e.id,coachProof})
      if(settlement?.id===id)settlement.coachAttended=true
    }
  })
  if(saved){
    if(page==='detail')host.querySelector('#yl-event-coach').outerHTML=eventCoachCard(e)
    else await api.refresh()
    api.toast('教练签到凭证已保存')
  }
}

function profile() {
  const c=clubOf({clubId:data.managedClubId}), clubs=myClubs()
  const user=heading(esc(personName(api)),tag(api.roles[role].label))
  if(leader) return user+heading('俱乐部资料',moduleLink('clubProfile','编辑资料',c.id))+
    clubCard(api,c,{joined:false})+
    heading('2026 年预算',tag(c.name,'grey'))+
    card(`<div class="yl-roll">${row('年度额度',amount(c.limit))}${row('未结清预占',amount(c.reserved))}${row('已审实付',amount(c.spent))}${row('可用余额',`<b>${amount(c.available)}</b>`)}</div>`)+
    `<section id="yl-orders">${heading('我的活动',refreshBtn())}
      ${data.events.map(orderRow).join('')||card(note('暂时还没有活动申请。'))}
      ${showcase(data).length?sampleRoster(api):''}</section>`
  return memberProfile(api,clubs)+joinEntry(api)
}
function go(to,id='',mode){
  const back=!tabs[page]&&to===tab
  if(tabs[page]&&!tabs[to])returnTop=window.scrollY
  if(['home','year','events','audit'].includes(to)&&!back)filter={mode:mode||'all',club:''}
  page=to
  selected=id
  if(tabs[to]) tab=to
  paint()
  if(leader&&to==='me'&&id==='orders')return focusBlock('#yl-orders')
  window.scrollTo(0,back?returnTop:0)
}
function paint() {
  const expanded=['.mc-roster','.mc-point-log','.mc-mark-log'].filter(key=>host.querySelector(key+'[open]'))
  const sub=!tabs[page]
  const content = ({home,coach:()=>coachPage(api),feed:()=>circle(api),year:()=>leader?leaderReview(api,filter):yearReview(api,filter),
    audit:()=>'<section data-join-inbox></section>',proofs:proofPage,events:()=>catalogue(api,filter),me:profile,detail:activityDetail,
    recap:()=>leader?leaderRecap(api,selected):recap(api,selected),form:applicationForm})[page]()
  const pending=leader?data.clubJoin?.requests.filter(r=>r.status==='待审核').length:0
  const header = sub ? `<button class="yl-back" data-go="${tab}">${icon('back')}返回</button>` : logo + '<h1>永联文体俱乐部</h1>'
  host.innerHTML = `<div class="yl${leader?' yl-leader':' mc-member'}" data-page="${page}">
    <header class="yl-header">${header}${api.roleButton()}</header>
    <main class="yl-main">${content}</main>
    ${sub?'':`<nav class="yl-nav">${Object.entries(tabs).map(([id,label])=>`<button data-go="${id}" ${id===tab?'aria-current="page"':''}>${icon(({home:'house',coach:'sparkle',feed:'camera',year:'clock'})[id]||id,22)}${label}${id==='audit'?badge(pending):''}</button>`).join('')}</nav>`}
  </div>`
  for(const key of expanded)host.querySelector(key)?.setAttribute('open','')
  host.querySelector('.yl').onclick=click
  host.querySelector('.yl').oninput=updateForm
  if(page==='audit')openClubJoin(api,host.querySelector('[data-join-inbox]'),filter)
  if(page==='feed')bindCircle(host,api)
  else unbindCircle()
  if(page==='coach')bindCoach(host,api,()=>go('me','coach'))
  if(page==='me'&&!leader){
    const open=selected==='coach'
    selected=''
    bindProfile(host,api,{open,onSaved:()=>go('coach')})
  }
  if(leader && page==='detail'){
    bindAchievements(host,api,eventById(selected))
    bindEventFiles(host,api)
    if(settlement)bindSettlementFiles(host,api,settlement)
  }
  bindRoster(host.querySelector('.yl'),api)
  if(page==='form'){
    const form=host.querySelector('.yl-main')
    bindChoices(form)
    bindBudget(form,api,draft,cents,clubOf(draft).available)
    bindNotice(form,api,draft,clubOf(draft),()=>{
      paint()
      window.scrollTo(0,0)
      api.toast('已填入识别结果，请核对后再提交')
    })
  }
}
async function click(event) {
  const btn=event.target.closest('[data-go],[data-do]')
  if (!btn || busy) return
  const notice=document.querySelector('#notice')
  if(notice) notice.hidden=true
  if (btn.dataset.go) return go(btn.dataset.go,btn.dataset.id,btn.dataset.mode)
  if(btn.dataset.do==='filter'){filter.mode=btn.dataset.mode;paint();window.scrollTo(0,0);return}
  const {do:action,id=selected}=btn.dataset
  if(leader&&['viewTrainingProof','finishTraining'].includes(action))return trainingProof(action,Number(btn.closest('[data-session-id]').dataset.sessionId)).catch(err=>api.toast(err.message))
  if(leader&&['eventProof','noCoach','viewEventProof'].includes(action))return eventProof(action,id).catch(err=>api.toast(err.message))
  if(action==='agenda')return showAgenda()
  if(action==='moreClubs'){
    filter.moreClubs=!filter.moreClubs
    btn.setAttribute('aria-expanded',String(filter.moreClubs))
    btn.querySelector('span').textContent=filter.moreClubs?'收起':'更多'
    return
  }
  if(action==='recentTraining'){
    const section=host.querySelector('#mc-training')
    section.focus({preventScroll:true})
    return section.scrollIntoView({block:'start'})
  }
  if(action==='daily')return api.openAttendance()
  if(action==='checkin')return api.openAttendance('training',Number(btn.dataset.session))
  if(action==='signActivity')return api.openAttendance('activity',id)
  if(['create','edit'].includes(action)) return startDraft(action)
  if(page==='form' && editForm(action)) return
  let payload={}
  if(action==='training.ackCancellation')payload.sessionId=Number(id)
  if(['notify','training.complete','training.cancel'].includes(action)){
    const sessionId=Number(btn.closest('[data-session-id]').dataset.sessionId)
    const t=data.trainingHub.sessions.find(item=>item.id===sessionId)
    if(!t)return api.toast('场次已变更，请刷新后查看')
    if(action==='training.cancel'&&!confirmTrainingCancellation(t))return
    if(action==='training.complete'&&!window.confirm(`确认结束「${t.title}」？\n${t.date} ${t.slot}，已签到 ${t.attendances} 人。结束后将停止签到。`))return
    payload={sessionId}
  }
  if(action==='submit'){
    payload=applicationPayload()
    if(!payload) return
  }
  if(action==='plan'){
    const {name,purpose,people,trips,reference,clubId}=draft
    if(!name.trim()) return showError('请填写活动名称','name')
    if(!purpose.trim()) return showError('请补充活动目的','purpose')
    payload={name,purpose,people,trips,reference,clubId}
  }
  if(action==='settle'){
    if(settlement.loading)return api.toast('正在处理图片')
    const actuals=settlement.values.map(cents),actual=billTotal()
    if(actual==null) return showError('请逐项填写实付金额，最多保留两位小数',actualName(actuals.indexOf(null)))
    if(actual>eventById(id).budget && !settlement.note.trim()) return showError('实付超出批复金额，请填写超支说明','note')
    if(!eventById(id).coachProof&&settlement.coachAttended!==false){
      focusBlock('#yl-event-coach')
      return api.toast('请上传教练凭证或确认本场无教练')
    }
    payload={id,actual,actuals,note:settlement.note,coachAttended:!!eventById(id).coachProof,...settlementFields(settlement)}
  }
  if(['signup','cancel','end'].includes(action)) payload={id}
  if(action==='signup'&&eventById(id)?.outsideClub)payload.trial=true
  if(action==='merit.attendance')payload={id,person:btn.dataset.person,selected:btn.getAttribute('aria-pressed')!=='true'}
  busy=true
  btn.disabled=true
  const old=btn.innerHTML
  if(action==='plan') btn.textContent='正在起草…'
  try {
    if(action==='refresh') return await api.refresh()
    const result=await api.act(action,payload)
    if(action==='plan'){
      draft.missing=result.missing
      draft.preview=result.missing.length?null:result
      paint()
      return focusBlock('#yl-plan')
    }
    if(action==='submit'){
      selected=result.id
      page='detail'
      draft=null
    }
    // A returned bill must use the stored attachment IDs, not upload the images again.
    if(action==='settle') settlement=null
    await api.refresh()
    if(action==='submit'||action==='settle') window.scrollTo(0,0)
    if(action==='end')focusBlock('#yl-event-coach')
    if(role==='M001'&&action==='signup'){
      if(page==='detail')go('home')
      showAgenda(id)
    }
    const messages={'merit.attendance':payload.selected?'已确认到场，积分已更新':'已撤销到场，积分已更新',submit:'申请已提交，预算已预占',end:'活动已结束，请确认教练到场情况并填写结算',settle:'结算单已提交审核',
      signup:result.status==='候补'?'已加入候补':payload.trial?'体验报名成功':'报名成功',cancel:'已取消',
      'training.ackCancellation':'已读，可在「全部训练」查看取消记录',
      'training.cancel':result?.noticeCount?`本场已取消，已通知 ${result.noticeCount} 位会员`:'本场训练已取消，场地已释放',
      checkin:'会员签到成功','training.complete':'自主训练已结束',notify:'已发送演示站内通知'}
    api.toast(messages[action]||'已更新')
  } catch(error) {
    const fields=page==='form'?[['排期','slot'],['时段','slot'],['报名截止','deadline'],['计划演员','plannedPerformers'],['计划参与','plannedParticipants'],['结束日期','endDate'],['结束时间','endTime'],['开始时间','startTime']]:
      [['实际演员','performers'],['参与人数','participants']]
    showError(error.message,fields.find(([part])=>error.message.includes(part))?.[1])
  } finally {
    busy=false
    btn.disabled=false
    btn.innerHTML=old
  }
}
export function renderMobile(root,ctx) {
  if(role!==ctx.role || activePerson(api)!==activePerson(ctx) || !root.querySelector('.yl')){
    const panel=new URLSearchParams(location.search).get('panel')
    tabs=ctx.role==='M001'?memberTabs:staffTabs
    page=tab=ctx.role==='M001'?({coach:'coach',aiCoach:'coach',feed:'feed',recap:'year',year:'year',me:'me',clubJoin:'me',events:'home'})[panel]||'home':
      ({events:'year',feed:'feed',award:'year',recap:'year',year:'year',audit:'audit',clubJoin:'audit',clubProfile:'me',me:'me'})[panel]||'home'
    if(!Object.hasOwn(tabs,page))page=tab='home'
    if(ctx.role==='M002'&&panel==='proofs')page='proofs'
    filter={mode:ctx.role==='M001'&&panel==='recap'?'past':'all',club:''}
    returnTop=0
    draft=settlement=selected=null
    window.scrollTo(0,0)
  }
  host=root
  api=ctx
  ;({role,data,esc,money}=ctx)
  leader=role==='M002'
  paint()
}

// Amount inputs stay as text while editing. Convert to integer fen at the boundary.
function cents(raw) {
  const value=String(raw).trim()
  if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return null
  const [yuan,decimal='']=value.split('.')
  return Number(yuan)*100+Number(decimal.padEnd(2,'0'))
}
const yuan = n => n==null?'':String(n/100)
const eventById = id => [...data.events,...showcase(data),...(data.otherActivities||[])].find(e=>e?.id===id)
const field = (name,label,value,attrs='') => `<label class="yl-field"><span>${label}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`
const area = (name,label,value,rows,max,placeholder='') => `<label class="yl-field"><span>${label}</span><textarea name="${name}" maxlength="${max}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea></label>`
const decimal = 'inputmode="decimal" autocomplete="off" maxlength="11"'
const errorBox = '<p class="yl-error" role="alert" hidden></p>'
const bar = html => `<div class="yl-bar">${html}</div>`

function activityDetail(){
  const e=eventById(selected)
  if(!e) return card('该活动单已不存在。'+link('返回首页','home'))
  if(!leader)return memberDetail(api,e)
  if(e.isSample||e.id===data.sample?.id)return sampleDetail(api,e)
  const open=e.status==='报名中'
  const extra=eventInfo(api,e,true)
  const visibility=e.status==='待审批'?'审批通过后自动发布到会员首页':e.status==='已驳回'?'未发布，请修改后重新提交':open?'已发布到会员首页':'活动已结束，会员可查看回顾'
  const head=card(row(`<h3>${esc(e.name)}</h3>`,statusTag(e))+
    note(esc(e.date)+' · '+esc(clubOf(e).name))+row(note(esc(e.id)+' · 演示数据'),moduleLink('poster','宣传海报',e.id))+
    `<p class="mc-visibility">${icon(open?'ok':'bell',15)}${visibility}</p>`)
  const facts=card(`<h3>活动方案</h3>${e.purpose?note(esc(e.purpose)):''}
    <div class="yl-prose">${esc(e.plan||'暂无补充说明')}</div>
    ${e.reference?note('参考 · '+esc(e.reference)):''}`)
  const waiting=e.signups.filter(s=>s.status==='候补')
  const list=card(row('<h3>报名情况</h3>',tag(confirmed(e).length+' / '+e.capacity+' 人','violet'))+
    `<progress max="${e.capacity}" value="${confirmed(e).length}"></progress>`+
    (waiting.length?note('候补 '+waiting.length+' 人'):'')+
    (!open&&confirmed(e).length?note('请按实际参赛或到场情况逐人确认。确认后计入个人年度积分。'):'')+
    (e.signups.map(s=>attendanceRow(e,s)).join('')||note('暂时还没有人报名')))
  const approved=!['已驳回','待审批'].includes(e.status)
  const editable=['待结算','结算退回'].includes(e.status)
  const issue=['已驳回','结算退回'].includes(e.status) ?
    `<p class="yl-error">审核意见 · ${esc(e.logs.at(-1)?.note)}</p>`:''
  const budget=card(row(`<h3>${approved?'批复金额':'申请预算'}</h3>`,`<b>${amount(e.budget)}</b>`)+
    `<div class="yl-roll">${e.lines.map(l=>lineInfo(l,api,editable)).join('')}</div>` +
    (e.actual!=null && !editable ? row(e.status==='已结算'?'已审实付':'结算送审金额',`<b>${amount(e.actual)}</b>`)+
      deltaText(e.budget,e.actual,e.status)+(e.note?note('说明 · '+esc(e.note)):''):'')+
    row(note('2026 年可用余额'),`<b>${amount(clubOf(e).available)}</b>`))
  const logs=heading('流转记录')+card(`<ol class="yl-logs">${e.logs.toReversed().map(l=>`<li>
    <b>${esc(l.action)}</b>${note(esc(l.actor)+' · '+esc(l.at))}${l.note?`<div>${esc(l.note)}</div>`:''}
    </li>`).join('')}</ol>`)
  let action=''
  if(e.status==='已驳回') action=bar(button('edit','修改并重新提交'))
  if(open) action=bar(note('仅限演示库')+button('end','结束活动','soft'))
  if(editable){
    if(settlement?.id!==e.id) settlement={
      id:e.id,coachAttended:e.coachAttended,values:e.lines.map(l=>l.covered?'0':yuan(l.actual??(e.lines.length===1?e.actual:null))),
      note:e.note||'',attachments:[...(e.attachments||[])],award:e.award||'',recap:e.recap||'',
      participants:e.participants??'',performers:e.performers??''
    }
    action=bar(button('settle','提交结算'))
  }
  return heading('活动申请单',refreshBtn()) + head + issue + (editable?eventCoachCard(e):'') + renderAchievements(api,e) + (approved?list:'') + budget +
    (editable?settlementCard(e):'') + (extra?card(extra):'') + facts + logs + action
}

function deltaText(budget,actual,status=''){
  if(actual==null) return note('审核通过后按实付金额结算。')
  const diff=budget-actual
  if(diff<0) return `<p class="yl-over">超出批复 ${amount(-diff)}${status?'':'，请填写超支说明'}</p>`
  if(diff===0) return note('实付与批复一致。')
  return `<p class="yl-save">${status==='已结算'?'已回补':'审核通过后回补'} ${amount(diff)}</p>`
}

const actualName=i=>i?'actual'+i:'actual'
function billTotal(){
  const vals=settlement.values.map(cents)
  return vals.includes(null)?null:vals.reduce((total,n)=>total+n,0)
}
function billSummary(e){
  const total=billTotal()
  return (e.lines.length>1?row('<strong>实付合计</strong>',`<b>${amount(total)}</b>`):'') + deltaText(e.budget,total)
}
function settlementCard(e){
  const over=billTotal()>e.budget
  return heading('活动结算')+card(
    e.lines.map((l,i)=>l.covered?note(esc(l.category)+' · 外部承担，不计入本队实付'):field(actualName(i),esc(l.category)+' · 实付金额（元）<small>批复 '+amount(l.amount)+'</small>',
      settlement.values[i],decimal+` data-actual="${i}" placeholder="请输入实际支付金额"`)).join('')+
    `<div id="yl-diff">${billSummary(e)}</div>`+
    area('note',`超支说明 <small id="yl-required">${over?'必填':'选填'}</small>`,settlement.note,2,1000,'实付超过批复时请说明原因') +
    settlementExtras(settlement,field,area)+errorBox)
}

function startDraft(kind){
  const edit=kind==='edit'?eventById(selected):null
  draft={
    ...baseFields(edit),clubId:data.managedClubId,id:edit?.id,reference:edit?.reference||'',
    name:edit?.name||'',date:edit?.date||'',purpose:edit?.purpose||'',
    capacity:String(edit?.capacity??''),allowTrial:edit?!!edit.allowTrial:true,plan:edit?.plan||'',
    people:'',trips:'',missing:null,preview:null,lines:draftLines(edit?.lines,data.prices)
  }
  go('form',edit?.id)
}

function applicationForm(){
  const d=draft,club=clubOf(d)
  const caption=d.id?'修改活动申请':'活动申请'
  const extras=applicationExtras(d,field,area)
  const basics=card(`<h3>活动信息</h3>`+
    area('name','活动名称',d.name,d.name.length>40?3:1,100)+
    extras.basics+
    area('purpose','活动目的',d.purpose,2,600,'用于起草活动方案'))
  return heading(caption,tag(club.name)) + noticePanel(api,d) +
    `<div class="bk-column">
      <div class="bk-info">${basics}</div>
      ${planSection()}
    </div>
    <div class="bk-column">
      <div class="bk-time">${card('<h3>时间与地点</h3>'+extras.time)}</div>
      <div class="bk-people">${card('<h3>报名与参加人员</h3>'+extras.people)}</div>
    </div>
    <div class="bk-budget">${budgetEditor(api,d,cents,club.available)}</div>`+
    bar(`<div class="yl-totals" aria-live="polite">${budgetTotal(d.lines,cents,money,club.available)}</div>${button('submit',d.id?'重新提交':'提交申请')}`)
}

function planSection(){
  const d=draft
  const question=q=>q==='people' ?
    field('people','投保人数（人）',d.people,'inputmode="numeric" maxlength="5" placeholder="例如 25"'):
    field('trips','包车趟数（趟）',d.trips,'inputmode="numeric" maxlength="5" placeholder="例如 1"')
  const prompts=d.missing?.length?
    `<div class="yl-questions">${note('请补充以下报价信息。投保人数与报名名额分别填写。')}
      <div class="yl-pair">${d.missing.map(question).join('')}</div>
      ${button('fill','使用示例数量','soft small')}
    </div>`:''
  const preview=d.preview
  const suggestion=preview ? `<div class="yl-preview">
    <strong>${esc(preview.label)}</strong>
    ${area('suggestion','草稿预览',preview.text,5,6000)}
    ${preview.lines.map(l=>row(esc(l.category)+' · '+esc(l.quantity)+esc(l.unit)+' × '+amount(l.price),amount(l.amount))).join('')}
    ${row(note('参考报价合计'),`<b>${amount(preview.total)}</b>`)}
    ${note('采用后将替换当前方案和预算，仍可修改。')}
    <div class="yl-actions">${button('dismiss','保留原稿','soft')}${button('adopt','采用草稿')}</div>
  </div>`:''
  return `<section id="yl-plan" class="yl-card">
    ${row('<h3>活动策划</h3>',button('plan',icon('sparkle',16)+(d.missing?.length?'生成草稿':'AI 起草方案'),'small ai'))}
    ${d.people && d.trips && !d.missing?.length ? `<button data-do="quantity" class="yl-link">投保 ${esc(d.people)} 人 · 包车 ${esc(d.trips)} 趟　修改${icon('next',14)}</button>`:''}
    ${prompts}${suggestion}
    ${d.applied?note(esc(d.applied)):''}
    ${area('plan','活动方案',d.plan,d.plan?5:2,6000,'可手动填写，或用 AI 起草')}
  </section>`
}

function focusBlock(selector){
  const el=host.querySelector(selector)
  if(!el) return
  if(el.matches('input,textarea,select')) el.focus({preventScroll:true})
  el.scrollIntoView({block:el.matches('input,textarea,select')?'center':'start'})
}
function showError(text,name){
  const box=host.querySelector('.yl-error[role="alert"]')
  if(!box) return api.toast(text)
  const target=name && host.querySelector(`[name="${name}"]`)
  const details=target?.closest('details')
  if(details) details.open=true
  const section=/投保人数|包车趟数/.test(text)?'.yl-questions':page==='form'?'#yl-budget':'.yl-card:has(#yl-diff)'
  if(target) (target.closest('[data-booking]')||target.closest('.yl-field,[data-choice]')||target).after(box)
  else host.querySelector(section)?.append(box)
  box.textContent=text
  box.hidden=false
  focusBlock(target&&target.type!=='hidden'?`[name="${name}"]`:'.yl-error[role="alert"]')
}
function applicationPayload(){
  const {name,date,capacity,purpose,lines,plan,reference,id}=draft
  if(!name.trim()) return showError('请填写活动名称','name')
  if(!date || !date.startsWith('2026-')) return showError('请选择 2026 年活动日期','date')
  if(!/^\d+$/.test(capacity)||Number(capacity)<1||Number(capacity)>10000) return showError('报名名额需为 1 到 10,000 的整数','capacity')
  const {rows,error,i,field}=budgetPayload(lines,cents)
  if(error){
    showError(i==null?error:`第 ${i+1} 项费用 · ${error}`)
    if(field)focusBlock(`[data-line="${i}"] [name="${field}"]`)
    return
  }
  return {id,reference,name,date,purpose,plan,capacity:Number(capacity),lines:rows,allowTrial:draft.allowTrial,...formFields(draft)}
}
function editForm(action){
  const d=draft
  switch(action){
    case 'quantity': d.missing=['people','trips']; d.preview=null; break
    case 'fill':
      if(d.missing.includes('people')) d.people='25'
      if(d.missing.includes('trips')) d.trips='1'
      break
    case 'dismiss': d.preview=null; break
    case 'adopt':
      d.lines=draftLines(d.preview.lines,data.prices)
      d.plan=d.preview.text
      d.applied=d.preview.label
      d.preview=null
      paint()
      focusBlock('#yl-budget')
      return true
    default: return false
  }
  paint()
  return true
}
function updateForm(event){
  const {name,value,checked}=event.target
  if(['home','year','events'].includes(page)&&name==='filterClub'){
    filter.club=value
    paint()
    return
  }
  const notice=document.querySelector('#notice')
  if(notice) notice.hidden=true
  const error=host.querySelector('.yl-error[role="alert"]')
  if(error) error.hidden=true
  if(page==='detail' && settlement && host.querySelector('#yl-diff')){
    const i=event.target.dataset.actual
    if(i!=null){
      settlement.values[i]=value
      const e=eventById(selected)
      event.target.classList.toggle('ye-danger',cents(value)>e.lines[i].amount)
      host.querySelector('#yl-diff').innerHTML=billSummary(e)
      host.querySelector('#yl-required').textContent=billTotal()>e.budget?'必填':'选填'
    }else if(['note','performers','participants','award','recap'].includes(name)) settlement[name]=value
    return
  }
  if(page!=='form') return
  if(!name||event.target.closest('#yl-budget'))return
  if(name==='suggestion'){
    draft.preview.text=value
  } else {
    draft[name]=name==='allowTrial'?checked:value
  }
}

