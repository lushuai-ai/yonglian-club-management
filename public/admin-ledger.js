import {activitySchedule,reviewedEvents,yearOf,monthRange} from './leader-schedule.js'
import {ledgerWorkbook} from './ledger-xlsx.js'
import {OUTREACH,ACTIVITY_TYPES,ACTIVITY_LEVELS,HONOR_LEVELS} from './activity-types.js'

const year='2026'
const clubIds=e=>e.club_ids||[e.clubId]
const members=e=>e.participant_count??e.participants
const performers=e=>e.performer_count??e.performers
const cost=e=>e.status==='已结算'||e.status==='已归档'?e.actual:null
const nameOf=(clubs,id)=>clubs.find(c=>c.id===id)?.name||id
const teams=(clubs,e)=>clubIds(e).map(id=>nameOf(clubs,id)).join('、')
const type=e=>e.isSample?'体验场':e.activityType||e.activity_type
const joint=e=>clubIds(e).length>1
export const ledgerStatus=e=>e.settlementStatus||(['报名中','待结算','结算待审','结算退回'].includes(e.status)?'待结算':
  e.status==='已结算'?'已结算':'已结束')

function dates(e){
  const start=e.date||e.start_date,end=e.endDate||e.end_date
  const date=start||e.date_raw||String(e.year||'')
  if(e.isTeachingRecord)return [date,end&&end!==start?'至 '+end:'',e.time].filter(Boolean).join(' ')
  if(!start)return date
  return start+(e.startTime?' '+e.startTime:'')+(end&&end!==start?' 至 '+end+(e.endTime?' '+e.endTime:''):
    e.endTime?(e.startTime?'–':' 至 ')+e.endTime:'')
}

export function ledgerModel(data,official=false,now=Date.now()){
  const archives=[...data.archives,...(data.priorArchives||[])].filter(a=>!official||a.数据来源!=='演示数据')
  const events=official?{past:[]}:activitySchedule(data,now)
  const linked=Map.groupBy([...(data.honors||[]),...(data.otherYearHonors||[])]
    .filter(h=>h.activity_id&&(!official||h.数据来源!=='演示数据')),h=>h.activity_id)
  const ledger=reviewedEvents({archives,outreach:data.outreach},{events}).map(e=>{
    const honors=(linked.get(e.id)||[]).map(h=>{
      const club=(h.club_ids||[]).map(id=>nameOf(data.clubs,id)).join('、')
      const winner=h.recipient_name||h.recipient_org||h.recipient_ids?.join('、')||club
      const recipient=joint(e)&&club&&winner!==club?club+' · '+winner:winner
      return {...h,recipient}
    })
    return {...e,honors}
  })
  // A historical teaching summary may cover several sessions of an existing event.
  const annual=ledger.filter(e=>yearOf(e)===year&&!e.isTeachingRecord)
  return {ledger,annual,nextChange:events.nextChange}
}

function awardSummary(e){
  const text=e.award?.trim()
  return text&&!(e.honors||[]).some(h=>h.name===text||h.shortName===text)?text:''
}

const grade=h=>h.level?.trim()||'未分级'
function awardText(e){
  const awards=(e.honors||[]).map(h=>[h.name,h.recipient,grade(h),h.date,h.issuer].filter(Boolean).join(' · '))
  return [...awards,awardSummary(e)].filter(Boolean).join('；')
}

function awardLine(e,esc,icon){
  const summary=awardSummary(e)
  if(!e.honors?.length&&!summary)return ''
  const groups=Map.groupBy(e.honors||[],h=>JSON.stringify([h.recipient,grade(h)]))
  const lines=[...groups.values()].map(awards=>`<span class="ya-award-group">
    <span class="ya-honor-level">${esc(grade(awards[0]))}</span>
    ${awards[0].recipient?`<span class="ya-recipient">${esc(awards[0].recipient)}</span>`:''}
    <span>${awards.map(h=>esc(h.shortName||h.name)).join('、')}</span></span>`)
  if(summary)lines.push(`<span>${esc(summary)}</span>`)
  return `<span class="ya-awards">
    <span class="ya-award-label">${icon('honor',16)}${e.honors?.length?'活动荣誉 '+e.honors.length+' 项':'获奖情况'}</span>
    <span class="ya-award-list">${lines.join('')}</span>
  </span>`
}

const textFilters={organizer:'主办组织',implementer:'开展单位',handler:'经办人',location:'活动地点',
  serviceUnit:'服务单位',lecturers:'授课或交流人员',attendees:'参加人员',purpose:'活动目的'}
const trialScope=e=>e.allowTrial==null?'':e.allowTrial?'允许跨会体验':'限本俱乐部'
const locationOf=e=>[e.venueName,e.location].filter(Boolean).join(' · ')
const valueOf=(e,key)=>key==='location'?locationOf(e):e[key]
const matches=(value,q)=>String(value??'').toLowerCase().includes(q)
const normalized=value=>String(value??'').trim().toLowerCase()

function overlaps(e,from,to){
  if(!from&&!to)return true
  const start=e.date||e.start_date
  const end=e.endDate||e.end_date||start
  if(start)return (!from||end>=from)&&(!to||start<=to)
  // The source has both “1月-2月” and “4-5月”. Compare month precision only.
  const range=monthRange(e.date_raw)
  if(!range)return false
  const month=m=>range[1]+'-'+m.padStart(2,'0')
  return (!from||month(range[3]||range[2])>=from.slice(0,7))&&(!to||month(range[2])<=to.slice(0,7))
}

export function ledgerRows({ledger,clubs},filters={}){
  const {period=year,club,activityType,level,honorLevel,status,from,to,scope}=filters
  if(from&&to&&from>to)return []
  const query=normalized(filters.query)
  const hours=normalized(filters.teachingHours)
  const fields=Object.keys(textFilters)
  const terms=fields.map(k=>[k,normalized(filters[k])]).filter(([,q])=>q)
  // Keep one activity per row. Search, cards and export see only the matching awards.
  const rows=honorLevel?ledger.flatMap(e=>{
    const honors=(e.honors||[]).filter(h=>grade(h)===honorLevel&&
      (!club||!h.club_ids?.length||h.club_ids.includes(club)))
    return honors.length?[{...e,honors,award:null}]:[]
  }):ledger
  return rows.filter(e=>(period==='all'||yearOf(e)===period)&&(!club||clubIds(e).includes(club))&&
    (!activityType||type(e)===activityType)&&(!level||e.level===level)&&(!status||ledgerStatus(e)===status)&&
    (!hours||e.teachingHours===Number(hours))&&
    (!scope||trialScope(e)===scope)&&overlaps(e,from,to)&&terms.every(([k,q])=>matches(valueOf(e,k),q))&&
    (!query||[e.id,e.name,teams(clubs,e),...clubIds(e),type(e),e.level,dates(e),ledgerStatus(e),
      ...fields.map(k=>valueOf(e,k)),e.plan,awardText(e),e.review_note,e.recap,e.teachingHours,
      ...(e.lines||[]).map(l=>l.category)].some(v=>matches(v,query))))
}

export function sheetRows(clubs,rows){
  const yuan=n=>n==null?null:n/100
  return [['活动编号','活动名称','活动日期','参与俱乐部','活动类型','活动级别','主办组织','活动地点',
    '参与人数','参演人数','申请预算（元）','已结算金额（元）','状态','活动复盘',
    '服务单位','授课或交流人员','授课课时','开展单位','经办人','参加人员','报名名额','报名截止（北京时间）','报名范围',
    '计划参与人数','计划演员人数','活动目的','活动方案','荣誉级别','获奖情况','原表行号'],
    ...rows.map(e=>[e.id,e.name,dates(e),teams(clubs,e),type(e),e.level,e.organizer,locationOf(e),
      members(e),performers(e),e.isSample?null:yuan(e.budget),yuan(cost(e)),ledgerStatus(e),e.review_note||e.recap,
      e.serviceUnit,e.lecturers,e.teachingHours,e.implementer,e.handler,e.attendees,e.capacity,e.deadline?.replace('T',' '),
      trialScope(e),e.plannedParticipants,e.plannedPerformers,e.purpose,e.plan,
      [...new Set((e.honors||[]).map(grade))].join('、')||null,awardText(e)||null,e.source_row])]
}

function download(vm,view,rows){
  const data=ledgerWorkbook(sheetRows(vm.clubs,rows))
  const url=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
  const a=document.createElement('a')
  a.href=url
  const scope=view.club?nameOf(vm.clubs,view.club):'全部俱乐部'
  const category=view.activityType?'-'+view.activityType.replace(/[\\/:*?"<>|]/g,'_'):''
  a.download=`活动台账-${view.period==='all'?'全部年份':(view.period||year)+'年'}-${scope}${category}.xlsx`
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

const option=(esc,value,text,current)=>`<option value="${esc(value)}"${value===current?' selected':''}>${esc(text)}</option>`
function clubOptions({clubs,ctx:{esc}},club){
  return clubs.map(c=>option(esc,c.id,c.name,club)).join('')
}

function results(vm,rows,{facts,icon,nothing,stateTag}){
  const {ctx:{esc,money},clubs}=vm
  const outreach=rows.filter(e=>type(e)===OUTREACH)
  const filled=outreach.filter(e=>e.teachingHours!=null)
  const hours=filled.reduce((total,e)=>total+e.teachingHours,0)
  const stats=facts([['台账记录',rows.length+' 条'],['已结束活动',rows.filter(e=>!e.isTeachingRecord).length+' 场'],
    ['参与俱乐部',new Set(rows.flatMap(clubIds)).size+' 家'],
    ['联合活动',rows.filter(joint).length+' 场'],[OUTREACH,outreach.length+' 条'],
    ['已填授课课时',filled.length?hours.toLocaleString('zh-CN',{maximumFractionDigits:6})+' 课时':'—']])
  return stats+(rows.map(e=>{
    const details=[type(e),e.level,e.serviceUnit&&e.serviceUnit!==e.name&&e.serviceUnit,
      e.teachingHours!=null&&e.teachingHours+' 课时',e.lecturers,e.location,
      members(e)!=null&&(joint(e)?'全场 ':'')+members(e)+' 人参与',cost(e)!=null&&'已结算 ¥'+money(cost(e))].filter(Boolean)
    return `<button class="yd-order" data-open="event" data-id="${esc(e.id)}">
      <div><b>${esc(e.name)}</b>${e.photoReport?'<span class="yd-tag yd-photo">照片报备</span>':''}${stateTag(ledgerStatus(e))}</div>
      <p>${esc(dates(e))}${e.isTeachingRecord&&!e.start_date?' · 跨月汇总':''}　${joint(e)?'<span class="ya-joint">联合活动</span> ':''}${esc(teams(clubs,e))}</p>
      <div><span>${esc([e.id,...details].join(' · '))}</span><strong>查看详情 ${icon('right',16)}</strong></div>
      ${awardLine(e,esc,icon)}
    </button>`
  }).join('')||nothing('没有符合条件的记录，请调整筛选条件。'))
}

const advanced=['from','to','scope','teachingHours',...Object.keys(textFilters)]
const advancedLabel=view=>{
  const n=advanced.filter(key=>normalized(view[key])).length
  return '更多筛选'+(n?' · '+n:'')
}

export function ledgerPanel(vm,view,helpers){
  const {ctx:{esc},ledger}=vm
  const {icon}=helpers
  const years=[...new Set([year,...ledger.map(yearOf).filter(Boolean)])].sort().reverse()
  const rows=ledgerRows(vm,view)
  const select=(name,key,label,list)=>`<select name="${name}" data-ledger-${key} aria-label="筛选${label}">
    <option value="">全部${label}</option>${[...new Set(list.filter(Boolean))].map(v=>option(esc,v,v,view[name])).join('')}</select>`
  return `<div class="ya-toolbar">
    <div class="ya-top">
      <label class="yd-search">${icon('search',18)}<input name="query" type="search" maxlength="100" value="${esc(view.query)}"
        aria-label="搜索活动台账" placeholder="搜索活动、编号、俱乐部、荣誉或获奖对象"></label>
      <button class="yd-primary" data-open="ledgerAdd">${icon('plus',17)}新增台账</button>
      <button class="yd-secondary" data-export-ledger title="导出当前筛选结果" ${rows.length?'':'disabled'}>${icon('download',17)}导出 Excel</button>
    </div>
    <div class="ya-basic">
      <select name="period" data-ledger-year aria-label="台账年份"><option value="all">全部年份</option>
        ${years.map(y=>option(esc,y,y+' 年',view.period||year)).join('')}</select>
      <select name="club" data-ledger-club aria-label="筛选俱乐部"><option value="">全部俱乐部</option>${clubOptions(vm,view.club)}</select>
      ${select('honorLevel','honor-level','荣誉级别',[...HONOR_LEVELS,'未分级',...ledger.flatMap(e=>(e.honors||[]).map(grade))])}
      ${select('activityType','type','活动类型',[...ACTIVITY_TYPES,...ledger.map(type)])}
      ${select('level','level','活动级别',[...ACTIVITY_LEVELS,...ledger.map(e=>e.level)])}
      ${select('status','status','状态',ledger.map(ledgerStatus))}
      <button class="yd-secondary" data-ledger-more aria-expanded="${!!view.more}" aria-controls="ya-more"><span>${advancedLabel(view)}</span>${icon('down',15)}</button>
      <button class="yd-textbtn" data-ledger-reset>重置</button>
    </div>
    <div id="ya-more" class="ya-advanced" ${view.more?'':'hidden'}>
      <label>起始日期<input name="from" type="date" value="${esc(view.from)}"></label>
      <label>截止日期<input name="to" type="date" value="${esc(view.to)}"></label>
      ${Object.entries(textFilters).map(([key,label])=>`<label>${label}<input name="${key}" type="search" maxlength="160" placeholder="输入关键词" value="${esc(view[key])}"></label>`).join('')}
      <label>报名范围${select('scope','scope','范围',['允许跨会体验','限本俱乐部'])}</label>
      <label>授课课时<input name="teachingHours" type="number" min="0" step="any" inputmode="decimal" placeholder="按课时数筛选" value="${esc(view.teachingHours)}"></label>
    </div>
    <p role="alert" class="yd-danger" ${view.from&&view.to&&view.from>view.to?'':'hidden'}>截止日期不能早于起始日期。</p>
  </div>
  ${view.message?`<p class="ya-success" role="status">${esc(view.message)}</p>`:''}
  <p class="ya-note">活动结束后自动归档，联合活动只算一场。历史授课单独按条统计，课时不计入训练或课时费结算。</p>
  <div class="ya-results">${results(vm,rows,helpers)}</div>`
}

export function bindLedger(dialog,vm,view,helpers){
  const bar=dialog.querySelector('.ya-toolbar')
  const q=selector=>bar.querySelector(selector)
  const button=q('[data-export-ledger]')
  const fields=bar.querySelectorAll('[name]')
  const more=q('[data-ledger-more]')
  const update=()=>{
    for(const input of fields)view[input.name]=input.value
    view.message=''
    dialog.querySelector('.ya-success')?.remove()
    more.querySelector('span').textContent=advancedLabel(view)
    q('[role=alert]').hidden=!(view.from&&view.to&&view.from>view.to)
    const rows=ledgerRows(vm,view)
    button.disabled=!rows.length
    dialog.querySelector('.ya-results').innerHTML=results(vm,rows,helpers)
  }
  bar.oninput=update
  more.onclick=()=>{
    view.more=!view.more
    more.setAttribute('aria-expanded',String(view.more))
    q('#ya-more').hidden=!view.more
  }
  q('[data-ledger-reset]').onclick=()=>{
    for(const input of fields)input.value=input.name==='period'?year:''
    update()
  }
  button.onclick=()=>download(vm,view,ledgerRows(vm,view))
}

export function archiveDetail(vm,e,{block,facts,stateTag,linkedRecords}){
  const {esc,money}=vm.ctx
  const pairs=[['活动时间',dates(e)],['活动类型',type(e)],['活动级别',e.level],['主办组织',e.organizer],
    ['开展单位',e.implementer],['经办人',e.handler],['活动地点',locationOf(e)],['参与人数',members(e)],['参演人数',performers(e)],
    ['服务单位',e.serviceUnit],['授课或交流人员',e.lecturers],['授课课时',e.teachingHours],
    ['授课记录原表',e.isTeachingRecord?'第 '+e.source_row+' 行'+(!e.start_date?' · 跨月汇总':''):null],
    ['申请预算（元）',!e.isSample&&e.budget!=null?money(e.budget):null],['实付（元）',cost(e)!=null?money(cost(e)):null]]
  const recap=e.review_note||e.recap
  return `<div class="yd-intro">${stateTag(ledgerStatus(e))}　${esc(e.id)}<h2>${esc(e.name)}</h2>${esc(teams(vm.clubs,e))}</div>
    <div class="ya-detail">${facts(pairs.filter(([,v])=>v!=null&&v!=='').map(([k,v])=>[k,esc(v)]))}</div>
    ${e.settledAt?block('结算记录',`<p>${esc(e.settledAt)}　${esc(e.settlementNote||'')}</p>`):''}
    ${!vm.official&&vm.settlement?.some(r=>r.id===e.id)?`<button class="yd-textbtn" data-open="settle" data-id="${esc(e.id)}">办理结算 ›</button>`:''}
    ${e.purpose?block('活动介绍',esc(e.purpose)):''}
    ${recap?block('活动复盘',`<p class="yd-pre">${esc(recap)}</p>`):''}
    ${awardSummary(e)?block('获奖情况',`<p>${esc(awardSummary(e))}</p>${e.awardSource?`<p class="ya-note">${esc(e.awardSource)}</p>`:''}`):''}
    ${linkedRecords(vm,e.id)}`
}

export function ledgerForm(vm,view,{icon}){
  const {esc}=vm.ctx
  const choices=items=>items.map(v=>option(esc,v,v)).join('')
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  const date=`type="date" min="1900-01-01" max="${today}"`
  const count='type="number" min="0" max="1000000" step="1" placeholder="未统计可留空"'
  return `<form class="ya-form">
    <h2>补录已结束的活动</h2>
    <p class="ya-note">保存后同步到所选俱乐部的活动回顾。本年度活动可登记实付金额，不占用年度预算。</p>
    <label>活动名称 <em>*</em><input name="name" maxlength="100" required placeholder="填写活动全称"></label>
    <div class="ya-clubs">
      <div>参与俱乐部 <em>*</em><button type="button" class="yd-textbtn" data-more-club>${icon('plus',15)}添加联合俱乐部</button></div>
      <div class="ya-picker"><select name="clubIds" aria-label="参与俱乐部" required>
        <option value="">选择俱乐部</option>${clubOptions(vm,view.club)}</select></div>
    </div>
    <div class="ya-fields">
      <label>开始日期 <em>*</em><input name="date" ${date} required></label>
      <label>结束日期 <small>单日可留空</small><input name="endDate" ${date}></label>
      <label>活动类型<select name="activityType"><option value="">请选择活动类型</option>${choices(ACTIVITY_TYPES)}</select></label>
      <label>活动级别<select name="level"><option value="">请选择活动级别</option>${choices(ACTIVITY_LEVELS)}</select></label>
    </div>
    <fieldset class="ya-outreach" hidden disabled>
      <legend>对外服务信息（选填）</legend>
      <div class="ya-fields">
        <label>服务单位<input name="serviceUnit" maxlength="160"></label>
        <label>授课课时<input name="teachingHours" type="number" step="any" min="0" max="1000000" placeholder="仅交流可留空"></label>
      </div>
      <label>授课或交流人员<textarea name="lecturers" rows="2" maxlength="1200" placeholder="多人可用顿号分隔"></textarea></label>
    </fieldset>
    <div class="ya-fields">
      <label>主办组织<input name="organizer" maxlength="160"></label>
      <label>活动地点<input name="location" maxlength="160"></label>
      <label>开展单位<input name="implementer" maxlength="160"></label>
      <label>经办人<input name="handler" maxlength="40"></label>
      <label>参与人数<input name="participants" ${count}></label>
      <label>参演人数<input name="performers" ${count}></label>
    </div>
    <label>活动复盘<textarea name="recap" rows="3" maxlength="1000" placeholder="记录活动内容、成果或需要改进的地方"></textarea></label>
    <p role="alert" class="yd-danger"></p>
    <footer><button type="button" class="yd-secondary" data-back>取消</button><button type="submit" class="yd-primary">保存台账</button></footer>
  </form>`
}

export function bindLedgerForm(dialog,save){
  const form=dialog.querySelector('.ya-form')
  const more=form.querySelector('[data-more-club]')
  const group=form.querySelector('.ya-clubs')
  const first=group.querySelector('select')
  const sync=()=>{
    const selected=new Set(new FormData(form).getAll('clubIds'))
    for(const select of group.querySelectorAll('select')){
      for(const option of select.options)option.disabled=!!option.value&&option.value!==select.value&&selected.has(option.value)
    }
    more.disabled=group.querySelectorAll('select').length>=first.options.length-1
  }
  group.onchange=sync
  more.onclick=()=>{
    const row=first.parentElement.cloneNode(true)
    const select=row.querySelector('select')
    select.value=''
    select.setAttribute('aria-label','联合俱乐部')
    const remove=document.createElement('button')
    remove.type='button'
    remove.textContent='移除'
    remove.className='yd-textbtn'
    remove.onclick=()=>{row.remove();sync()}
    row.append(remove)
    group.append(row)
    sync()
    select.focus()
  }
  const inputs=form.elements
  const outreach=form.querySelector('.ya-outreach')
  inputs.activityType.onchange=()=>{outreach.hidden=outreach.disabled=inputs.activityType.value!==OUTREACH}
  inputs.date.onchange=()=>{inputs.endDate.min=inputs.date.value||'1900-01-01'}
  form.oninput=()=>{form.querySelector('[role=alert]').textContent=''}
  form.onsubmit=event=>{
    event.preventDefault()
    const fields=new FormData(form)
    const payload={...Object.fromEntries(fields),clubIds:fields.getAll('clubIds')}
    for(const name of ['participants','performers'])payload[name]=payload[name]===''?null:Number(payload[name])
    if(fields.has('teachingHours'))payload.teachingHours=payload.teachingHours===''?null:Number(payload.teachingHours)
    save(payload,form)
  }
}
