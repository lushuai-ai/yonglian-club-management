import {activePerson,personName,showcase,greeting,discovery,recentTraining,reminders,agenda,yearReview,memberProfile,catalogue,recap,memberDetail,sampleRoster,sampleDetail} from './member.js'
import {circle,bindCircle} from './circle.js'
import {coachExtras,bindCoach} from './coach.js'
import {renderAchievements,bindAchievements} from './achievements.js'
import {eventInfo,bindEventFiles,baseFields,formFields,applicationExtras,venueNote,
  settlementFields,settlementExtras,bindSettlementFiles} from './event-extra.js'

const paths = {
  camera:'M3 8a2 2 0 0 1 2-2h3l2-3h4l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  pulse:'M2 12h4l3-8 5 16 3-8h5',
  house:'M3 11L12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  home:'M2 20h20L12 3 2 20Zm6 0 4-7 4 7',
  award:'M6 3h12v6a6 6 0 1 1-12 0V3Zm0 2H2v2a5 5 0 0 0 5 5m11-7h4v2a5 5 0 0 1-5 5M12 15v6m-5 0h10',
  events:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-3v6m10-6v6M3 11h18',
  me:'M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM3 22a9 7 0 0 1 18 0',
  back:'m15 5-7 7 7 7', next:'m9 5 7 7-7 7', add:'M12 4v16M4 12h16', ok:'m4 12 5 5L20 6',
  refresh:'M21 11a9 9 0 1 0-2 7m2-14v7h-7', bell:'M10 21h4M5 11a7 7 0 0 1 14 0v3l2 3H3l2-3v-3Zm7-9v2',
  music:'M9 18V5l12-3v13M9 8l12-3M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12-3a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  copy:'M9 8h12v13H9zM5 16H3V3h12v2', clock:'M12 7v5l4 2m5-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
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
const staffTabs={home:'首页',award:'荣誉',events:'活动',me:'我的'}
const memberTabs={home:'首页',feed:'文体圈',year:'回顾',me:'我的'}
let tabs=staffTabs
let host, api, data, role, esc, money, leader, teacher, page, selected, tab, draft, settlement, busy
let budgetClub='C21',filter={mode:'all',club:''},returnTop=0
const myClubs = () => data.clubs.filter(c => data.memberships.some(m => m.person_id === activePerson(api) && m.club_id === c.id))
const heading = (label, more='') => `<div class="yl-heading"><h2>${label}</h2>${more}</div>`
const link = (label, dest) => `<button class="yl-link" data-go="${dest}">${label}${icon('next',15)}</button>`
const amount = n => n == null ? '未填' : '¥' + money(n)
const clubOf = e => data.clubs.find(c=>c.id===(e?.clubId || 'C21')) || data.stats.choir
const moduleLink = (key,text,id='') => `<button class="yl-link" data-module="${key}" data-id="${esc(id)}">${text}${icon('next',15)}</button>`
const commonLinks = () => `<div class="ye-nav">${moduleLink('feed','文体圈')}${link('我的档案','me')}</div>`
function selectClub(name,label,id){
  return `<label class="yl-field"><span>${label}</span><select name="${name}">${data.clubs.map(c=>`<option value="${esc(c.id)}" ${id===c.id?'selected':''}>${esc(c.name)} · 可用 ${amount(c.available)}</option>`).join('')}</select></label>`
}
const tag = (label, color='') => `<span class="yl-tag ${color}">${esc(label)}</span>`
const card = html => `<section class="yl-card">${html}</section>`
const note = html => `<p class="yl-note">${html}</p>`
const row = (left,right) => `<div class="yl-row">${[left,right].map(x=>String(x).startsWith('<')?x:`<span>${x}</span>`).join('')}</div>`
const button = (action,label,kind='',disabled=false) => `<button type="button" data-do="${action}" class="yl-btn ${kind}" ${disabled?'disabled':''}>${label}</button>`

function hero() {
  const club = clubOf({clubId:budgetClub}), coach = data.coach
  let label = '永联文体 · 会员中心', title = '你好，' + esc(personName(api)), line = '我的队伍　' + myClubs().length + ' 家'
  if (leader) {
    label = esc(club.name)+' · 2026 可用余额'
    title = amount(club.available)
    line = '年度额度 ' + amount(club.limit)
  } else if (teacher) {
    label = '合唱俱乐部 · 我的授课'
    title = coach.hours + ' 课时'
    line = '预估课时费 ' + amount(coach.fee)
  }
  return `<button class="yl-hero" data-go="me">${cover}<span>${label}</span><strong>${title}</strong><span>${line}${icon('next',15)}</span></button>`
}
function home() {
  if (leader) {
    const urgent = data.events.filter(e => ['已驳回','结算退回','待结算'].includes(e.status))
    const visible = urgent.length ? urgent : data.events
    const orders=visible.length ? heading(urgent.length ? '待我处理' : '我的活动',link('全部','events')) +
      visible.slice(0,2).map(orderRow).join('') : ''
    return `<div class="yl-staff-top">${hero()}<div class="yl-staff-actions">${leaderActions()}</div></div>
      ${orders?'<div class="yl-staff-orders">'+orders+'</div>':''}
      <div class="yl-staff-panels"><div>${historyCard()}</div><div>${trainingCard()}</div></div>`+commonLinks()
  }
  if (teacher) return `<div class="yl-staff-panels yl-teacher-panels"><div>${hero()+trainingCard()+commonLinks()}</div><div>${coachCard()}</div></div>`
  const items=reminders(api)
  const lessons=items.filter(e=>e.lesson)
  const activities=items.filter(e=>!e.lesson)
  return '<div class="mc-top">'+greeting(api,myClubs().length)+shortcuts(activities.length,lessons.length)+'</div>'+
    discovery(api,filter)+recentTraining(api,lessons,filter)+agenda(api,activities)
}

const leaderActions = () => `<div class="yl-actions yl-leader-actions">
  ${button('create',icon('add')+'活动申请')}
  <button type="button" class="yl-btn yl-lesson-link" data-module="trainingApply">${icon('pulse')}训练申请</button>
  ${button('history',icon('copy')+'复刻往年','soft')}
  <button type="button" class="yl-btn yl-venue-link" data-module="venues">${icon('events')}场地预约</button>
  </div><div class="yl-leader-records">${moduleLink('sessions','训练排期与申请记录')}${moduleLink('attendanceLog','签到统计')}</div>`
const confirmed = e => e.signups.filter(s => s.status === '已报名')
const statusTag = e => tag(e.status,({'报名中':'green','已驳回':'red','已结算':'grey','结算退回':'red','结算待审':'violet'})[e.status])
const detailAttr = e => `data-go="detail" data-id="${esc(e.id)}"`
const refreshBtn = () => `<button data-do="refresh" class="yl-link" aria-label="刷新数据">${icon('refresh',15)}刷新</button>`
const shortDate = date => `${Number(date.slice(5,7))}月${Number(date.slice(8,10))}日`

function shortcuts(total,lessons){
  const daily=`<button data-do="daily" aria-haspopup="dialog"><span>${icon('checkin',23)}</span><b>签到打卡</b></button>`
  const reminder=`<button data-do="agenda" aria-controls="mc-agenda"><span>${icon('bell',23)}${total?`<em>${total}</em>`:''}</span><b>活动提醒</b></button>`
  const training=`<button data-do="recentTraining" aria-controls="mc-training"><span>${icon('pulse',23)}${lessons?`<em>${lessons}</em>`:''}</span><b>近期训练</b></button>`
  const coach=`<button data-do="coach"><span>${icon('sparkle',23)}</span><b>AI 教练</b></button>`
  return `<div class="yl-shortcuts">${daily}${reminder}${training}${coach}</div>`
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
  return row(esc(r.name)+' · '+esc(r.id),status)
}

function orderRow(e){
  const info = e.status==='报名中' ? `已报名 ${confirmed(e).length}/${e.capacity} 人` :
    e.status==='已结算' ? '实付 '+amount(e.actual) : '预算 '+amount(e.budget)
  return `<button class="yl-card yl-order" ${detailAttr(e)}>
    ${row(`<h3>${esc(e.name)}</h3>`,statusTag(e))}
    ${row(note(esc(clubOf(e).name)+' · 演示 · '+shortDate(e.date)+' · '+info),icon('next',16))}
  </button>`
}

function historyCard(){
  const h=data.history
  return heading('往年活动',link('选择历史复刻','library')) +
    `<section id="yl-history" class="yl-card yl-history">
      ${row(`<div><h3>${esc(h.name)}</h3>${note('演示 · '+esc(h.date)+' · '+esc(h.id))}</div>`,button('copy',icon('copy',16)+'复刻','small soft'))}
      <div class="yl-history-sum">原预算 <b>${amount(h.budget)}</b>实付 <b>${amount(h.actual)}</b></div>
      ${note('复盘 · '+esc(h.review))}
    </section>`
}

function trainingCard(){
  const t=data.training, club=data.stats.choir
  if(!t)return ''
  const signed=teacher?t.teacher:t.member
  const state=t.completed?'已完成':t.notified?'已通知':'待通知'
  let action=''
  if(leader){
    const session=data.trainingHub.sessions.find(s=>s.id===1)
    const names=(session?.signs||[]).filter(s=>s.type==='member').map(s=>personName(api,s.person))
    action=`<div class="yl-roll">${row('会员签到',names.length?esc(names.join('、'))+' · '+names.length+' 人次':'尚未签到')}${row('教师签到',t.teacher?esc(data.coach.name)+' · '+t.hours+' 课时':'尚未签到')}</div>`
    if(!t.completed) action+=t.notified ? button('complete','完成本场','soft') :
      button('notify',icon('bell')+'发送训练通知','soft') + note('仅向演示成员发送站内通知。')
    action+=`<div class="yl-year">合唱俱乐部 · 年度累计 <b>${club.sessions} 次　${club.attendances} 人次</b></div>`
  } else if(!t.completed && t.notified && !signed) {
    action=button('checkin',icon('ok')+(teacher?'教师签到 · 确认 '+t.hours+' 课时':'会员签到'),'soft')
  } else if(signed) {
    action=tag(teacher?'教师已签到 · '+t.hours+' 课时':'会员已签到','green')
  } else {
    action=note(t.completed?'本场未签到':'负责人发送通知后可签到。')
  }
  return heading(teacher?'我的授课':'合唱训练',`<div class="ye-training">${teacher?moduleLink('sessions','全部训练'):''}${refreshBtn()}</div>`) +
    `<section id="yl-training" class="yl-card yl-training">
      ${row(`<h3>${icon('music',17)}${esc(t.title)}</h3>`,tag(state,t.completed?'grey':t.notified?'green':'violet'))}
      <div class="yl-facts">${note(icon('clock',15)+esc(t.date)+'　'+esc(t.time)+' · '+t.hours+' 课时')}${note(icon('map',15)+esc(t.location))}</div>
      ${action}
    </section>`
}

function coachCard(){
  const c=data.coach
  return heading('教师档案') + card(
    row(`<h3>${esc(c.name)}</h3>`,tag('合唱俱乐部')) +
    `<div class="yl-roll">${row('授课课程',esc(c.course))}${row('本次演示授课',c.hours+' 课时')}${row('每课时费率',amount(c.rate))}${row('费用预估',amount(c.fee))}</div>` +
    note('课时以教师签到为准，费用仅作预估。')) + coachExtras(api)
}
function honors() {
  return heading('2026 年荣誉榜',tag(data.honors.length+' 项')) + data.honors.map(h => card(
    row(tag(h.level || '未分级'),note((h.数据来源==='演示数据'?'演示 · ':'台账 · ')+esc(h.date||'')))+
    `<h3>${esc(h.name)}</h3>`+note(esc(h.recipient_name||h.recipient_org||h.issuer||'')))).join('')
}
function profile() {
  const c=clubOf({clubId:budgetClub}), clubs=myClubs()
  const user=heading(esc(personName(api)),tag(api.roles[role].label))
  if(teacher) return user+coachCard()+trainingCard()
  if(leader) return user+card(row('<h3>本社管理</h3>',link('负责人工作台','home')))+
    heading('2026 年预算',tag(data.clubs.length+' 家已录入','grey'))+
    card(selectClub('budgetClub','切换俱乐部',c.id)+
      `<div class="yl-roll">${row('年度额度',amount(c.limit))}${row('未结清预占',amount(c.reserved))}${row('已审实付',amount(c.spent))}${row('可用余额',`<b>${amount(c.available)}</b>`)}</div>`+
      button('create',icon('add')+'新建活动','soft'))+
    heading('我的活动',link('全部','events'))+data.events.map(orderRow).join('')
  return memberProfile(api,clubs)
}
function eventsPage(){
  if(leader) return heading('我的活动',refreshBtn()) + leaderActions() +
    (data.events.length ? data.events.map(orderRow).join('') : card(note('暂无活动申请，可新建活动或复刻往年方案。'))) + historyCard() + sampleRoster(api)
  return catalogue(api,filter)
}
function go(to,id='',mode){
  const back=!tabs[page]&&to===tab
  if(tabs[page]&&!tabs[to])returnTop=window.scrollY
  if(['home','year','events'].includes(to)&&!back)filter={mode:mode||'all',club:''}
  page=to
  selected=id
  if(tabs[to]) tab=to
  paint()
  window.scrollTo(0,back?returnTop:0)
}
function paint() {
  const expanded=['.mc-roster','.mc-point-log','.mc-mark-log'].filter(key=>host.querySelector(key+'[open]'))
  const sub=!tabs[page]
  const content = ({home,feed:()=>circle(api),year:()=>yearReview(api,filter),award:honors,events:eventsPage,me:profile,detail:activityDetail,recap:()=>recap(api,selected),form:applicationForm,library:historyLibrary})[page]()
  const header = sub ? `<button class="yl-back" data-go="${tab}">${icon('back')}返回</button>` : logo + '<h1>永联文体俱乐部</h1>'
  host.innerHTML = `<div class="yl${role==='M001'?' mc-member':''}" data-page="${page}">
    <header class="yl-header">${header}${api.roleButton()}</header>
    <main class="yl-main">${content}</main>
    ${sub?'':`<nav class="yl-nav">${Object.entries(tabs).map(([id,label])=>`<button data-go="${id}" ${id===tab?'aria-current="page"':''}>${icon(({home:'house',feed:'camera',year:'clock'})[id]||id,22)}${label}</button>`).join('')}</nav>`}
  </div>`
  for(const key of expanded)host.querySelector(key)?.setAttribute('open','')
  host.querySelector('.yl').onclick=click
  host.querySelector('.yl').oninput=updateForm
  if(page==='feed')bindCircle(host,api)
  if(teacher) bindCoach(host,api)
  if(leader && page==='detail'){
    bindAchievements(host,api,eventById(selected))
    bindEventFiles(host,api)
    if(settlement)bindSettlementFiles(host,api,settlement)
  }
  const extra=host.querySelector('[data-extra]')
  if(extra) extra.ontoggle=()=>{if(draft && extra.isConnected)draft.openExtras=extra.open}
}
async function click(event) {
  const btn=event.target.closest('[data-go],[data-do]')
  if (!btn || busy) return
  const notice=document.querySelector('#notice')
  if(notice) notice.hidden=true
  if (btn.dataset.go) return go(btn.dataset.go,btn.dataset.id,btn.dataset.mode)
  if(btn.dataset.do==='filter'){filter.mode=btn.dataset.mode;paint();window.scrollTo(0,0);return}
  const {do:action,id=selected,index}=btn.dataset
  if(action==='agenda')return showAgenda()
  if(action==='recentTraining'){
    if(filter.club){filter.club='';paint()}
    const section=host.querySelector('#mc-training')
    section.focus({preventScroll:true})
    return section.scrollIntoView({block:'start'})
  }
  if(role==='M001'){
    if(action==='coach')return location.assign('/ai.html?role=M001'+(activePerson(api)==='M001'?'':'&member='+encodeURIComponent(activePerson(api))))
    if(action==='daily')return api.openAttendance()
    if(action==='checkin')return api.openAttendance('training',Number(btn.dataset.session))
    if(action==='signActivity')return api.openAttendance('activity',id)
  }
  if(['create','copy','edit'].includes(action)) return startDraft(action)
  if(action==='history') return startDraft('copy')
  if(action==='reference') return startDraft('reference',id)
  if(page==='form' && editForm(action,index)) return
  let payload={}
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
    payload={id,actual,actuals,note:settlement.note,...settlementFields(settlement)}
  }
  if(['signup','cancel','end'].includes(action)) payload={id}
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
      budgetClub=draft.clubId
      draft=null
    }
    // A returned bill must use the stored attachment IDs, not upload the images again.
    if(action==='settle') settlement=null
    await api.refresh()
    if(action==='submit'||action==='settle') window.scrollTo(0,0)
    if(action==='end') focusBlock('[name="actual"]')
    if(role==='M001'&&action==='signup'){
      if(page==='detail')go('home')
      showAgenda(id)
    }
    const messages={'merit.attendance':payload.selected?'已确认到场，积分已更新':'已撤销到场，积分已更新',submit:'申请已提交，预算已预占',end:'活动已结束，请填写结算',settle:'结算单已提交审核',
      signup:result.status==='候补'?'已加入候补':'报名成功',cancel:'已取消',
      checkin:teacher?'教师签到成功，课时已记录':'会员签到成功',notify:'已发送演示站内通知',complete:'训练已完成，年度统计已更新'}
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
    page=tab=ctx.role==='M001'?({feed:'feed',recap:'year',year:'year',me:'me',events:'home'})[panel]||'home':
      ['events','recap'].includes(panel)?'events':'home'
    if(!Object.hasOwn(tabs,page))page=tab='home'
    filter={mode:panel==='recap'?'past':'all',club:''}
    returnTop=0
    budgetClub='C21'
    draft=settlement=selected=null
    window.scrollTo(0,0)
  }
  host=root
  api=ctx
  ;({role,data,esc,money}=ctx)
  leader=role==='M002'
  teacher=role==='M003'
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
const eventById = id => [...data.events,...showcase(data)].find(e=>e?.id===id)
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
    `<div class="yl-roll">${e.lines.map(l=>row(esc(l.category),amount(l.amount)+(l.actual!=null&&!editable?' · 实付 '+amount(l.actual):''))+(l.quote?priceInfo(l.quote)+note(l.quote.price==null?'原报价待询价':'参考 '+amount(l.quote.price)+' / '+esc(l.quote.unit||'次')):'')).join('')}</div>` +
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
      id:e.id,values:e.lines.map(l=>yuan(l.actual??(e.lines.length===1?e.actual:null))),
      note:e.note||'',attachments:[...(e.attachments||[])],award:e.award||'',recap:e.recap||'',
      participants:e.participants??'',performers:e.performers??''
    }
    action=bar(button('settle','提交结算'))
  }
  return heading('活动申请单',refreshBtn()) + head + issue + renderAchievements(api,e) + (approved?list:'') + budget +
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
    e.lines.map((l,i)=>field(actualName(i),esc(l.category)+' · 实付金额（元）<small>批复 '+amount(l.amount)+'</small>',
      settlement.values[i],decimal+` data-actual="${i}" placeholder="请输入实际支付金额"`)).join('')+
    `<div id="yl-diff">${billSummary(e)}</div>`+
    area('note',`超支说明 <small id="yl-required">${over?'必填':'选填'}</small>`,settlement.note,2,1000,'实付超过批复时请说明原因') +
    settlementExtras(settlement,field,area)+errorBox)
}

function startDraft(kind,referenceId){
  const edit=kind==='edit'?eventById(selected):null
  const from=kind==='copy'?data.history:kind==='reference'?data.histories?.find(h=>h.id===referenceId):null
  const other=from ? from.id!==data.history.id : budgetClub!=='C21'
  draft={
    ...baseFields(edit),clubId:edit?.clubId||from?.clubId||budgetClub,
    id:edit?.id,reference:edit?.reference||from?.id||'',
    name:edit?.name??(other?from?.name||'':'参加张家港市群众合唱大赛'),date:edit?.date??(from?'':'2026-12-24'),
    purpose:edit?.purpose??(other?'':'以赛促练，提升团员的合唱水平和舞台表现力。'),
    capacity:String(edit?.capacity??30),plan:edit?.plan??from?.plan??'',
    people:'',trips:'',missing:null,preview:null,
    lines:edit?edit.lines.map(l=>({category:l.category,value:yuan(l.amount),enabled:true,
      priceId:l.quote?.id,quantity:l.quantity,price:l.quote?.price,unit:l.quote?.unit,
      amount:l.quote?.price==null?null:l.quote.price*l.quantity})):
      (from?.lines?.length?from.lines:[{category:other?'':'保险费'}]).map(l=>({category:l.category,value:'',enabled:true}))
  }
  go('form',edit?.id)
}

function applicationForm(){
  const d=draft, h=data.histories?.find(h=>h.id===draft.reference)||data.history,club=clubOf(d)
  const caption=d.id?'修改活动申请':d.reference?'复刻活动':'活动申请'
  const sub=d.reference?`<div class="yl-reference"><b>参考 · ${esc(h.name)}</b>${note('原预算 '+amount(h.budget)+'　实付 '+amount(h.actual))}${note('复盘 · '+esc(h.review||'未填'))}${d.id?'':note('只带入方案和科目，请重新选择日期、确认报价。')}</div>`:''
  return heading(caption,tag('单一俱乐部出资')) + sub +
    card(selectClub('clubId','出资俱乐部',club.id)+
      field('name','活动名称',d.name,'maxlength="100" required') +
      `<div class="yl-pair">${field('date','活动日期',d.date,'type="date" required min="2026-01-01" max="2026-12-31"')}${field('capacity','报名名额（人）',d.capacity,'inputmode="numeric" maxlength="5" required')}</div>` +
      `<button class="yl-link" data-do="pickDate" ${d.date?'hidden':''}>选用 2026 年 12 月 24 日</button>
      <p id="yl-conflict" ${d.date===data.training.date&&!d.venueId?'':'hidden'}>演示排期冲突 · 当天 ${esc(data.training.time)} 已有合唱排练，请核对场地与时间。</p>`+
      area('purpose','活动目的',d.purpose,2,600,'用于起草活动方案')+applicationExtras(api,d,field,area)) +
    '<div class="yl-plan-side">'+planSection()+budgetSection()+'</div>'+
    bar(`<div class="yl-totals" aria-live="polite">${totalView()}</div>${button('submit',d.id?'重新提交':'提交申请')}`)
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

function budgetSection(){
  return heading('预算明细',tag('单位 · 元','grey')) +
    `<section id="yl-budget" class="yl-card">
      ${row(note('2026 年可用余额'),`<b id="ye-available">${amount(clubOf(draft).available)}</b>`)}
      ${draft.lines.map(lineEditor).join('')}
      <div class="yl-tools">${button('add',icon('add',16)+'添加科目','small soft')}
      <label class="yl-prices">查价目表<select aria-label="从价目表添加" name="price">
        <option value="">选择科目</option>
        ${data.prices.map((p,i)=>`<option value="${i}">${esc(p.project)} · ${esc(p.supplier||'供应商未填')} · ${esc(p.detail)} · ${p.price==null?'待询价':amount(p.price)+' / '+esc(p.unit)+'（'+esc(p.tag||'历史价')+'）'}${p.year?' · '+p.year+' 年额度 '+amount(p.limit):''}</option>`).join('')}
      </select></label></div>
      <details class="ye-more ye-price-list"><summary>供应商与历史报价 <small>${data.prices.length} 项</small></summary>
        ${data.prices.map((p,i)=>`<div>${row(`<b>${esc(p.project)}</b>`,tag(p.tag || (p.price==null?'待询价':'历史价'),'grey'))}
          ${note(esc(p.detail||'未填'))}${priceInfo(p)}
          ${row(note(p.price==null?'待询价':amount(p.price)+(p.unit?' / '+esc(p.unit):'')),`<button class="yl-link" data-do="price" data-index="${i}">加入预算</button>`)}
        </div>`).join('')}
      </details>
      ${note('仅勾选的科目计入预算。待询价的科目须补价后提交。')}
      ${errorBox}
    </section>`
}

function priceInfo(p){
  return note(esc([p.year && p.year+' 年',p.supplier,p.contract].filter(Boolean).join(' · ')||'供应商未填'))+
    (p.contract||p.limit!=null?note('年度合同额度 '+amount(p.limit)):'')
}
function lineEditor(line,i){
  const source=data.prices.find(p=>p.id===line.priceId)
  const quote=line.price!=null?`<div class="yl-quote">${note(esc(source?.tag||line.tag||'参考价')+' · '+esc(line.quantity)+esc(line.unit||'')+' × '+amount(line.price))}
    <button data-do="restore" data-index="${i}" title="恢复参考报价">重算 ${amount(line.amount)}</button></div>`:''
  return `<div class="yl-line" data-line="${i}">
    <div class="yl-editor">
      <input type="checkbox" name="enabled" aria-label="选择${esc(line.category)||'科目'+(i+1)}" ${line.enabled?'checked':''}>
      <input name="category" value="${esc(line.category)}" maxlength="60" aria-label="预算科目 ${i+1}" placeholder="预算科目">
      <input name="value" value="${esc(line.value)}" aria-label="预算金额 ${i+1}" ${decimal} placeholder="待询价">
      <button data-do="remove" aria-label="移除科目 ${i+1}" data-index="${i}">${icon('close',16)}</button>
    </div>
    ${quote}${source?priceInfo(source):''}
  </div>`
}
function totalView(){
  const rows=draft.lines.filter(l=>l.enabled)
  if(rows.some(l=>!cents(l.value))) return '<div>预算合计 <b>待询价</b></div><small>请补全已选科目的金额</small>'
  const sum=rows.reduce((n,l)=>n+(cents(l.value)||0),0)
  const diff=clubOf(draft).available-sum
  const message=(!rows.length?'请勾选科目':diff<0?'超出 '+amount(-diff):'提交后可用 '+amount(diff))
  return `<div>预算合计 <b>${amount(sum)}</b></div><small class="${diff<0?'yl-over':''}">${message}</small>`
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
  if(name==='slot' || name==='venueId')host.querySelector('#ye-venue')?.replaceChildren()
  const details=target?.closest('details')
  if(details) details.open=true
  const section=/投保人数|包车趟数/.test(text)?'.yl-questions':page==='form'?'#yl-budget':'.yl-card:has(#yl-diff)'
  if(target) target.closest('.yl-field').after(box)
  else host.querySelector(section)?.append(box)
  box.textContent=text
  box.hidden=false
  focusBlock(target?`[name="${name}"]`:'.yl-error[role="alert"]')
}
function applicationPayload(){
  const {name,date,capacity,purpose,lines,plan,reference,id}=draft
  if(!name.trim()) return showError('请填写活动名称','name')
  if(!date || !date.startsWith('2026-')) return showError('请选择 2026 年活动日期','date')
  if(!/^\d+$/.test(capacity)||Number(capacity)<1||Number(capacity)>10000) return showError('报名名额需为 1 到 10,000 的整数','capacity')
  const rows=[]
  for(const [i,line] of lines.entries()){
    if(!line.enabled) continue
    const val=cents(line.value)
    if(!line.category.trim()||!val){
      showError('请补全已勾选的科目和预算金额，金额须为正数并最多保留两位小数。')
      focusBlock(`[data-line="${i}"] [name="${!line.category.trim()?'category':'value'}"]`)
      return
    }
    rows.push({category:line.category,amount:val,priceId:line.priceId,quantity:line.quantity})
  }
  if(!rows.length) return showError('请至少勾选一个预算科目')
  if(!!draft.venueId!==!!draft.slot) return showError('场馆和预约时段请同时选择，或同时留空',draft.venueId?'slot':'venueId')
  return {id,reference,name,date,purpose,plan,capacity:Number(capacity),lines:rows,clubId:draft.clubId,...formFields(draft)}
}
function editForm(action,index){
  const d=draft
  switch(action){
    case 'pickDate': d.date='2026-12-24'; break
    case 'quantity': d.missing=['people','trips']; d.preview=null; break
    case 'add': return addLine({category:'',value:'',enabled:true})
    case 'price': return addPrice(index)
    case 'remove': d.lines.splice(Number(index),1); break
    case 'restore': d.lines[index].value=yuan(d.lines[index].amount); break
    case 'fill':
      if(d.missing.includes('people')) d.people='25'
      if(d.missing.includes('trips')) d.trips='1'
      break
    case 'dismiss': d.preview=null; break
    case 'adopt':
      d.lines=d.preview.lines.map(l=>({...l,value:yuan(l.amount),enabled:true}))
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
function addPrice(index){
  const p=data.prices[Number(index)]
  return addLine({category:p.project,value:yuan(p.price),enabled:true,unit:p.unit,quantity:1,price:p.price,amount:p.price,priceId:p.id})
}
function addLine(line){
  if(draft.lines.length>=30) {api.toast('最多添加 30 个预算科目');return true}
  draft.lines.push(line)
  paint()
  focusBlock(`[data-line="${draft.lines.length-1}"] [name="${line.category?'value':'category'}"]`)
  return true
}
function updateForm(event){
  const {name,value,checked}=event.target
  if(['home','year','events'].includes(page)&&name==='filterClub'){
    filter.club=value
    paint()
    return
  }
  if(name==='budgetClub'){
    budgetClub=value
    paint()
    return
  }
  if(page==='library'){
    const rows=host.querySelectorAll('.ye-library section')
    rows.forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(value.trim().toLowerCase()))
    host.querySelector('#ye-no-results').hidden=Array.from(rows).some(r=>!r.hidden)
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
  const line=event.target.closest('[data-line]')
  if(line){
    const row=draft.lines[line.dataset.line]
    row[name]=name==='enabled'?checked:value
    host.querySelector('.yl-totals').innerHTML=totalView()
    return
  }
  if(name==='price'){
    if(!value) return
    addPrice(value)
  } else if(name==='suggestion'){
    draft.preview.text=value
  } else {
    draft[name]=value
    if(name==='clubId'){
      host.querySelector('#ye-available').textContent=amount(clubOf(draft).available)
      host.querySelector('.yl-totals').innerHTML=totalView()
    }
    if(['venueId','slot','date'].includes(name)){
      host.querySelector('#ye-venue').innerHTML=venueNote(api,draft)
      host.querySelector('#yl-conflict').hidden=draft.date!==data.training.date || !!draft.venueId
    }
    if(name==='date'){
      const preset=host.querySelector('[data-do="pickDate"]')
      if(preset) preset.hidden=!!value
    }
  }
}


function historyLibrary(){
  const options=data.histories || [data.history]
  return heading('选择历史复刻',tag(options.length+' 场'))+
    field('historyQuery','查找历史活动','','type="search" placeholder="搜索名称、日期、俱乐部或编号"')+
    `<div class="ye-library">${options.map(h=>`<section class="yl-card">
      ${row(`<h3>${esc(h.name)}</h3>`,tag(h.source||'演示数据','grey'))}
      ${note(esc(h.date||'日期未填')+' · '+esc(h.id)+(h.clubId?' · '+esc(clubOf(h).name):''))}
      <div class="yl-history-sum">原预算 <b>${amount(h.budget)}</b>实付 <b>${amount(h.actual)}</b></div>
      ${note('复盘 · '+esc(h.review||'未填'))}
      ${row(note(h.lines?.length?esc(h.lines.map(l=>l.category).join('、')):'无原始科目，需补填'),`<button class="yl-btn small soft" data-do="reference" data-id="${esc(h.id)}">复刻</button>`)}
    </section>`).join('')}</div>
    <p class="yl-note" id="ye-no-results" hidden>没有匹配的历史活动。</p>`
}

