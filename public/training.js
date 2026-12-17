import {rosterButton,trainingSignup,bindRoster} from './session-roster.js'
import {trainingDetail} from './member.js'
import {totals,trainingRecords} from './training-totals.js'
import {mountBooking,choice} from './booking.js'
import {finishLabel,finishTraining,viewCoachProof,confirmTrainingCancellation} from './coach-proof.js'

const admin='M004',lead='M002',member='M001'
const demoCoach='M003'
const sections={sessions:'训练管理',trainingApply:'训练申请',trainingReview:'训练审批'}
const tabs={apply:'发起申请',requests:'训练申请',list:'训练场次',stats:'训练统计',schedule:'新增排期',person:'教练档案',detail:'场次详情',editing:'编辑档案'}
const source=name=>`<span class="tr-chip ${name==='演示数据'?'tr-demo':''}">${name}</span>`
const empty=msg=>`<p class="tr-empty">${msg}</p>`
const note=msg=>`<p class="tr-note">${msg}</p>`
const badge=msg=>`<span class="tr-chip tr-good">${msg}</span>`
const next=(name,label,extra='',cls='')=>`<button type="button" data-tr="${name}" class="tr-btn ${cls}" ${extra}>${label}</button>`
const field=(label,body,full=false)=>`<label class="${full?'tr-full':''}">${label}${body}</label>`
const option=(value,label,selected)=>`<option value="${value}" ${String(value)===String(selected)?'selected':''}>${label}</option>`
const submit=label=>`<button class="tr-btn tr-main" type="submit">${label}</button>`
const digits=n=>n==null?'未填':n.toLocaleString('zh-CN')
const stats=pairs=>`<div class="tr-stats">${pairs.map(([title,n])=>`<div><small>${title}</small><strong>${n}</strong></div>`).join('')}</div>`
const leading=(title,tools='')=>`<div class="tr-line"><h3>${title}</h3>${tools}</div>`
const grid=(labels,rows)=>rows.length?`<div class="tr-grid"><table><thead><tr>${labels.map(l=>`<th>${l}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(r=>`<tr>${r.map((c,i)=>`<td data-label="${labels[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:empty('此范围暂无记录')
const labels=(h,id)=>h.clubs.find(c=>c.id===id)?.name||'未关联'
const byCoach=(h,id)=>h.coaches.find(c=>c.id===id)
const signSource=(byRole,isCoach)=>byRole===admin?'管理员模拟补录':
  isCoach?(byRole===lead?'负责人代签':'原教练签到'):'本人签到'
const proofButton=id=>next('viewProof','查看打卡照片',`data-id="${id}"`,'tr-link')
function view(ctx,ui){
  const {data,role,personId=role,esc,money}=ctx
  const hub=data.trainingHub
  const official=!!ctx.official
  const staff=role===admin
  const manager=staff||role===lead
  const clubs=role===lead?data.clubs.filter(c=>c.id===data.managedClubId):role===member?data.clubs.filter(c=>
    data.memberships.some(m=>m.person_id===personId&&m.club_id===c.id)||
    hub.sessions.some(t=>t.outsideClub&&t.clubId===c.id)||hub.cancelled?.some(t=>t.clubId===c.id)):data.clubs
  const requests=!manager||official?[]:hub.requests.filter(r=>staff||r.applicant===role)
  const coaches=official ? hub.coaches.filter(c=>c.source==='台账导入').map(c=>({...c,
    active:false,edited:false,kind:'待确认',courses:[],rate:null})) : hub.coaches
  const sessions=official?[]:hub.sessions.filter(t=>manager?
    staff||t.canViewRoster||(t.notified&&t.requestId==null):t.notified&&(t.roster.includes(personId)||t.outsideClub))
  const cancelled=official?[]:(hub.cancelled||[])
  return {...hub,ui,ctx,role,personId,staff,manager,official,coaches,clubs,sessions,cancelled,requests,esc,money,
    club:id=>esc(labels({clubs},id)),person:id=>esc(coaches.find(c=>c.id===id)?.name||id)}
}
function monthFilters(h){
  const {ui,year,clubs,esc}=h
  return `<div class="tr-filters">
    <span>${year} 年</span>
    <select data-filter-month aria-label="统计月份">${option('','全年',ui.month)}
      ${Array.from({length:12},(_,i)=>option(i+1,`${i+1} 月`,ui.month)).join('')}</select>
    <select data-filter-club aria-label="筛选俱乐部">${clubs.length>1?option('','全部俱乐部',ui.club):''}
      ${clubs.map(c=>option(c.id,esc(c.name),ui.club)).join('')}</select>
  </div>`
}
function coachStats(h,c){
  return stats([['完成场次',c.sessions],['授课课时',c.hours],['课时费参考合计（元）',h.money(c.fee)]])+
    note('参考金额按已完成场次的签到课时和当时费率计算。已列入活动预算的课时费，请在「结算处理」中随活动结算。')
}
function detail(h){
  const {ui,esc,official,money}=h
  const c=byCoach(h,ui.person)
  if(!c)return empty('未找到教练档案，请刷新后重试')
  const actions=next('editing','编辑资料',`data-person="${c.id}"`)+(c.active?next('use','选用排课',`data-person="${c.id}"`,'tr-main'):'')
  return leading(esc(c.name),official?'':`<div class="tr-actions">${actions}</div>`)+
    note(`${source(c.source)} ${c.edited&&c.source!=='演示数据'?source('演示数据'):''}　${c.kind}　${esc(c.courses.join('、')||'可教课程未确认')}${c.active?`　¥${money(c.rate)} / 课时`:''}`)+
    (c.active?coachStats(h,c):'')
}
function coachAccount(h,c){
  if(c?.id===demoCoach)return note('已绑定会员 M003 · 陈老师')
  const {data,roles=data.roles}=h.ctx
  const eligible=new Set(data.memberships.map(m=>m.person_id))
  const options=data.people.filter(p=>eligible.has(p.id)&&p.id!==demoCoach&&(p.id===member||!Object.hasOwn(roles,p.id)))
  const input=`<input name="memberId" list="tr-members" value="${h.esc(c?.memberId||'')}" placeholder="按姓名或编号搜索，留空不绑定" maxlength="30" autocomplete="off">
    <datalist id="tr-members">${options.map(p=>`<option value="${h.esc(p.id)}">${h.esc(p.name)}</option>`).join('')}</datalist>`
  return field('绑定会员编号（选填）',input+'<small>绑定的会员可查看此教练带队的训练报名名单，包括历史场次。清空并保存可解除绑定。</small>',true)
}
function editProfile(h){
  const {esc,ui}=h
  const c=byCoach(h,ui.person)
  if(ui.person&&!c)return empty('未找到教练档案，请刷新后重试')
  return `<form class="tr-form" data-form="profile">
      ${field('姓名',`<input name="name" value="${esc(c?.name||'')}" placeholder="例如 李教练" required maxlength="24" ${c?'readonly':''}>`)}
      ${field('预估报价（元/课时）',`<input name="rate" type="number" min="0" step="0.01" required placeholder="公益授课填 0" value="${c?.rate!=null?c.rate/100:''}">`)}
      <details class="tr-full tr-coach-settings">
        <summary>排课与会员绑定</summary>
        ${field('教练类型',`<select name="kind">${option('内部培养','内部培养',c?.kind)}${option('外聘','外聘',c?.kind)}</select>`)}
        ${field('可教课程（用顿号隔开）',`<input name="courses" required value="${esc(c?.courses.join('、')||'教练指导')}" placeholder="例如 合唱排练、声乐基础">`)}
        ${coachAccount(h,c)}
      </details>
      ${c?.active?`<details class="tr-full tr-coach-settings"><summary>授课统计</summary>${coachStats(h,c)}</details>`:''}
      <p class="tr-full tr-sub">课时费按签到当天的报价计算。修改报价不影响历史签到。</p>
      <div class="tr-full tr-actions">${submit('保存教练档案')}</div>
    </form>`
}

const feeLabels={venueFee:'场地费',instructionFee:'指导费',otherCost:'其他费用'}
function costs(t={}){
  return `<div class="tr-full tr-costs">${Object.entries(feeLabels).map(([k,name])=>field(name+'（元）',
    `<input type="number" name="${k}" step="0.01" min="0" placeholder="未填" value="${t[k]==null?'':t[k]/100}">`)).join('')}</div>`
}
function courseChoice(h,id,selected){
  const courses=(h.availableCoaches??h.coaches).find(c=>c.id===id)?.courses||[]
  const course=selected&&!courses.includes(selected)?'':selected||courses[0]||''
  return choice('course','可教课程',courses,course)
}
function approvedEvents({data}){
  return data.events.filter(e=>e.clubId===data.managedClubId&&e.status==='报名中')
}
function teachingFields(h,mode,initial={}){
  if(mode==='coach')return coachChoice(h,initial)
  if(mode==='unit')return field('授课单位名称',`<input name="teachingUnit" required maxlength="80" placeholder="填写授课单位全称" value="${h.esc(initial.teachingUnit||'')}">`)
  return ''
}
function activityChoice(h,initial){
  const eventId=String(initial.eventId||'')
  const events=approvedEvents(h.ctx).map(e=>({id:e.id,name:`${e.name} · ${e.date}`}))
  const mode=initial.teachingMode||(initial.coachId?'coach':initial.teachingUnit?'unit':'none')
  const modes=[{id:'none',name:'自主训练'},{id:'coach',name:'指定教练'},{id:'unit',name:'授课单位'}]
  return choice('eventId','对应活动',[{id:'',name:'日常活动'},...events],eventId)+
    `<div data-teaching>${choice('teachingMode','训练方式',modes,mode)}
      <div data-instructor aria-live="polite">${teachingFields(h,mode,initial)}</div></div>`
}
function arrangement(h,t){
  const event=h.esc(t.eventName||'日常活动')
  const instructor=t.coachId?`教练 ${h.esc(t.coachName||byCoach(h,t.coachId)?.name||t.coachId)}${t.course?' · '+h.esc(t.course):''}`:
    t.teachingUnit?`授课单位 ${h.esc(t.teachingUnit)}`:'自主训练'
  return `${event} · ${instructor}`
}
function coachChoice(h,initial){
  const eligible=h.availableCoaches??h.coaches.filter(c=>c.active)
  const chosen=initial.coachId||h.ui.person||demoCoach
  const id=eligible.some(c=>c.id===chosen)?chosen:initial.coachId?'':eligible[0]?.id||''
  const coachList=eligible.map(c=>({id:c.id,name:h.staff?`${c.name} · ${c.kind}${c.linked?'':'（未绑会员）'}`:c.name}))
  return choice('coachId','授课教练',coachList,id)+
    (!eligible.length?note('暂无可用教练，请联系管理员完善教练档案。'):'')+
    courseChoice(h,id,initial.course)
}
const trainingSlots=plan=>plan.slots??(plan.slot?[plan.slot]:[])
function dateControls(initial,esc){
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  const date=initial.date??(today<'2026-07-01'?'2026-07-01':today>'2026-12-31'?'2026-12-31':today)
  const endDate=initial.endDate??initial.days?.at(-1)??date
  const frequency=initial.frequency??(initial.weeks>1?'weekly':'daily')
  return `<div class="tr-line tr-when">
      <h3>训练安排</h3>
      <select name="frequency" aria-label="重复方式" hidden>
        ${option('daily','每天',frequency)}${option('weekly','每周',frequency)}
      </select>
      <span class="tr-chip" data-count aria-live="polite"></span>
    </div>
    <div class="tr-dates">
      ${field('开始日期',`<input required type="date" name="date" min="2026-07-01" max="2026-12-31" value="${esc(date)}">`)}
      ${field('结束日期',`<input required type="date" name="endDate" min="2026-07-01" max="2026-12-31" value="${esc(endDate)}">`)}
      ${field('每场课时',`<input name="hours" type="number" min="0.5" max="24" step="0.5" value="${esc(initial.hours??2)}" required>`)}
    </div>
    <div class="tr-times">训练时间 <output data-times aria-label="已选训练时段"></output></div>`
}
function coachSuggestion(initial,esc){
  return `<fieldset class="tr-suggestion">
    <legend>建议培训教练 <small>选填</small></legend>
    <div>
      ${field('教练姓名',`<input name="suggestedCoachName" maxlength="60" placeholder="填写姓名" value="${esc(initial.suggestedCoachName??'')}">`)}
      ${field('所在单位',`<input name="suggestedCoachUnit" maxlength="80" placeholder="填写单位名称" value="${esc(initial.suggestedCoachUnit??'')}">`)}
    </div>
    <small>仅供管理员审批时参考，不会自动指定授课教练。</small>
  </fieldset>`
}
function schedule(h){
  const {esc,clubs,ui,staff,draft}=h
  const request=h.requests.find(r=>r.id===ui.requestId)
  const initial=draft||request||{}
  const title=staff?'新增训练排期':request?`修改申请 · #${request.id}`:'申请训练场次'
  return (request?note(`上次退回原因　${esc(request.note)}`):'')+
    `<form class="tr-form tr-plan" data-form="${staff?'schedule':'apply'}">
      <section class="tr-block tr-basics">
        ${leading(title,source('演示数据'))}
        ${field('训练名称',`<input name="title" maxlength="60" required placeholder="例如 周二常规排练" value="${esc(initial.title??'')}">`)}
        ${h.staff?choice('clubId','俱乐部',clubs,initial.clubId||ui.club||'C21'):`<input type="hidden" name="clubId" value="${esc(h.ctx.data.managedClubId)}"><p>申请俱乐部　<strong>${h.club(h.ctx.data.managedClubId)}</strong></p>`}
        ${staff?coachChoice(h,initial):activityChoice(h,initial)}
        <label class="tr-check tr-trial"><input type="checkbox" name="allowTrial" ${initial.allowTrial===false?'':'checked'}>允许其他俱乐部会员报名体验</label>
        ${staff?'':coachSuggestion(initial,esc)}
      </section>
      <section class="tr-block tr-time">
        ${dateControls(initial,esc)}
        <div class="tr-full" data-booking></div>
      </section>
      ${staff?`<section class="tr-block tr-fees">
        <h3>每场费用</h3>
        ${costs(request)}
        <p class="tr-sub">三项填齐后计入训练成本。没有费用的项目请填 0。</p>
      </section>`:''}
      <div class="tr-full tr-actions">
        ${staff?`<label class="tr-check"><input type="checkbox" name="notify" ${!draft||draft.notify?'checked':''}> 同时发送每场的模拟站内通知</label>`:
          '<p class="tr-sub">审批通过后自动排课并通知本队会员。</p>'}
        ${submit(staff?'保存排期':request?'重新提交训练申请':'提交训练申请')}
      </div>
    </form>`
}
function requests(h){
  const {requests,staff,esc,money,club,ui}=h
  const pending=requests.filter(r=>r.status==='待审批').length
  const rows=requests.filter(r=>!ui.club||r.clubId===ui.club)
    .sort((a,b)=>Number(b.status==='待审批')-Number(a.status==='待审批'))
  const select=`<select data-filter-club aria-label="筛选俱乐部">${option('','全部俱乐部',ui.club)}${h.clubs.map(c=>option(c.id,esc(c.name),ui.club)).join('')}</select>`
  const title=staff?`待审批 ${pending} 单`:`我的申请 · ${requests.length} 单`
  const item=r=>{
    const costs=Object.entries(feeLabels).map(([field,label])=>label+' '+(r[field]==null?'未填':`¥${money(r[field])}`))
    const cancelled=h.cancelled.filter(t=>t.requestId===r.id).map(t=>t.date+' '+t.slot).sort()
    const slots=trainingSlots(r)
    const count=r.days.length*slots.length
    const last=r.endDate||r.days.at(-1)
    const period=r.date===last?r.date:r.date+' 至 '+last
    const repeat=r.frequency==='daily'?'每天':'每周'+'日一二三四五六'[new Date(r.date).getUTCDay()]
    const state=r.status!=='已通过'?source(r.status):cancelled.length===count?source('已通过 · 全部取消'):
      badge(cancelled.length?`已通过 · 保留 ${count-cancelled.length} 场`:'已通过 · 已发布')
    const applicant=h.ctx.roles[r.applicant]?.name||r.applicant
    const suggestion=[r.suggestedCoachName,r.suggestedCoachUnit&&`所在单位 ${r.suggestedCoachUnit}`].filter(Boolean).join(' · ')
    const note=r.note?`<p class="tr-opinion">${r.status==='已退回'?'退回原因':'审批意见'}　${esc(r.note)}</p>`:''
    const controls=staff&&r.status==='待审批'?`<div class="tr-decision">
      <input name="note" maxlength="500" aria-label="审批意见" placeholder="审批意见，退回时必填">
      <div class="tr-actions">${next('reject','退回')}${next('approve','通过并发布','','tr-main')}</div>
    </div>`:r.status==='已退回'&&!staff?`<div class="tr-actions">${next('resubmit','修改并重新提交','','tr-accent')}</div>`:''
    return `<article class="tr-box tr-request" data-request="${r.id}" data-version="${r.version}">
      ${leading(esc(r.title),state)}
      <p>${club(r.clubId)} · ${arrangement(h,r)}</p>
      ${suggestion?`<p class="tr-suggestion-info"><b>建议培训教练</b> ${esc(suggestion)}</p>`:''}
      <p class="tr-date">${esc(period)}　${esc(slots.join('、'))}　${esc(r.location)}</p>
      <p>${count} 场 · 每场 ${r.hours} 课时${r.date!==last?' · '+repeat:''}${last!==r.days.at(-1)?' · 末场 '+esc(r.days.at(-1)):''}</p>
      <p>申请时的报名范围 · ${r.allowTrial===false?'仅本队会员':'本队会员及其他俱乐部体验会员'}</p>
      ${cancelled.length?`<p class="tr-cancelled-info">已取消 · ${esc(cancelled.join('、'))}</p>`:''}
      ${staff&&Object.keys(feeLabels).some(k=>r[k]!=null)?`<p class="tr-request-fees">${costs.join('　')}</p>`:''}
      <small>#${r.id}　${esc(applicant)} 申请于 ${esc(r.submittedAt)}</small>
      ${note}${controls}
    </article>`
  }
  return leading(title,staff?select:'')+
    (rows.length?`<div class="tr-requests">${rows.map(item).join('')}</div>`:empty(ui.club?'此俱乐部暂无训练申请':'暂未提交训练申请'))
}
function actionButtons(h,t){
  if(t.completed)return ''
  if(h.manager&&!t.notified)return next('notify','发送通知',`data-id="${t.id}"`,'tr-main')
  if(h.staff)return ''
  if(t.signs.some(r=>r.type==='member'&&r.person===h.personId))return badge('已签到')
  if(!h.manager&&!t.registered)return ''
  return next('checkin','训练签到',`data-id="${t.id}"`,'tr-main')
}
function proofAction(h,t){
  if(t.coachProof)return proofButton(t.id)
  if(h.staff||(t.completed&&!t.teacher))return ''
  const label=finishLabel(t,h.ui.tab==='list'?'<wbr>':'')
  return next(t.completed?'attachProof':'complete',label,`data-id="${t.id}"`,t.completed?'tr-accent':'tr-main')
}
function proofPanel(h,t){
  const proof=t.coachProof
  const {esc,staff}=h
  const button=proofAction(h,t)
  if(proof){
    const by=h.ctx.data.people.find(p=>p.id===proof.by)?.name
    return `<div class="tr-proof tr-proof-saved">
      <div><b>教练签到凭证 · ${esc(proof.name)}</b>
        <p>负责人${by?' '+esc(by):''} 提交于 ${esc(proof.at)}</p></div>
      ${button}
    </div>`
  }
  if(!t.coachId&&!t.teachingUnit){
    if(t.completed||staff)return ''
    return `<div class="tr-proof"><div><b>自主训练</b><p>结束后将停止签到，无需上传教练凭证。</p></div>
      ${button}</div>`
  }
  let hint=t.teachingUnit?'请填写实际到场的教练姓名并上传打卡照片。':'由负责人核对教练姓名并上传打卡照片。'
  if(t.completed)hint='本场尚未上传打卡照片，补传不改变已记录的课时。'
  else if(staff)hint='等待负责人提交教练姓名和打卡照片。'
  return `<div class="tr-proof"><div><b>教练签到凭证</b><p>${hint}</p></div>${button}</div>`
}
const canCancel=(role,t)=>role===lead&&t&&!t.completed&&!t.teacher&&!t.coachProof
function cancelButton(h,t){
  return canCancel(h.role,t)?
    next('cancel',h.ui.tab==='list'?'取消<wbr>本场训练':'取消本场训练',`data-id="${t.id}"`,'tr-cancel'):''
}
function cancelledCard(h,t){
  const info=h.manager?(t.notified?'已发送取消通知':'原场次未通知会员'):'本场训练已取消，无需前往。'
  return `<section class="tr-box tr-cancelled" data-cancelled-id="${t.id}">
    ${leading(h.esc(t.title),source('已取消'))}
    <p>${h.ui.tab==='detail'?h.esc(t.date)+'　':''}${h.esc(t.slot)} · ${h.esc(t.location)} · ${h.club(t.clubId)}</p>
    <p class="tr-cancelled-info">${info}　${h.esc(t.cancelledAt)}</p>
  </section>`
}
function sessionCard(h,t){
  if(t.cancelledAt)return cancelledCard(h,t)
  const {esc,club,manager,money,staff}=h
  const overview=h.role===lead
  const detail=next('detail',staff?'签到与成本':'场次详情',`data-id="${t.id}"`,staff?'':'tr-link')
  return `<section class="tr-box tr-session${overview?' tr-overview':''}" data-session-id="${t.id}">
    <div class="tr-session-info">
      ${leading(esc(t.title),t.completed?badge('已完成'):t.outsideClub?source('跨队体验'):t.notified?source('已通知'):source('待通知'))}
      <p class="tr-date">${esc(t.slot)} · ${t.hours} 课时 · ${esc(t.location)}</p>
      <p>${club(t.clubId)} · ${arrangement(h,t)}</p>
      ${manager?`<p>${overview?'已报名 '+t.signupCount+' 人　':''}到场签到 ${t.attendances} 人${staff?'　成本 '+(t.cost==null?'未填':'¥'+money(t.cost)):detail}</p>`:''}
    </div>
    ${staff?proofPanel(h,t):''}
    <div class="tr-actions${overview?' tr-quick':''}">
      ${rosterButton(t,'training',overview)}${staff?detail:overview?'':trainingSignup(t)+detail}
      ${actionButtons(h,t)}${overview?cancelButton(h,t)+proofAction(h,t):''}
    </div>
  </section>`
}
function dateFilter(h){
  return `<div class="tr-filters">
    ${next('allDays','全部日期',`aria-pressed="${!h.ui.day}"`,h.ui.day?'':'tr-active')}
    <input type="date" data-filter-day min="${h.year}-01-01" max="${h.year}-12-31" aria-label="按日期筛选训练场次" value="${h.esc(h.ui.day)}">
  </div>`
}
function list(h){
  const {ui,role}=h
  const rows=[...h.sessions,...h.cancelled].filter(t=>role===lead?
    !ui.day||t.date===ui.day:(!ui.month||Number(t.date.slice(5,7))===Number(ui.month))&&(!ui.club||t.clubId===ui.club))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.slot.localeCompare(b.slot)||a.id-b.id)
  const days=new Map()
  for(const t of rows){
    if(!days.has(t.date))days.set(t.date,[])
    days.get(t.date).push(t)
  }
  const count=rows.filter(t=>!t.cancelledAt).length
  const header=leading(`训练场次 · ${count} 场`,role===lead?dateFilter(h):monthFilters(h))
  const byDay=([date,items])=>{
    const weekday='日一二三四五六'[new Date(date).getUTCDay()]
    const n=items.filter(t=>!t.cancelledAt).length
    return `<section class="tr-day" data-day="${date}">
      <div class="tr-day-title"><time datetime="${date}">${date}　周${weekday}</time>
        <small>${n} 场${n===items.length?'':` · 已取消 ${items.length-n} 场`}</small></div>
      <div class="tr-sessions">${items.map(t=>sessionCard(h,t)).join('')}</div>
    </section>`
  }
  return header+(days.size?[...days].map(byDay).join(''):empty(ui.day?'当天暂无训练场次':'此范围暂无训练场次'))
}
function sessionDetail(h){
  const {sessions,ui,esc,staff,person,money,club}=h
  if(h.role===member)return `<div class="yl tr-member-view">${trainingDetail(h.ctx,ui.id)}</div>`
  const t=sessions.find(r=>r.id===ui.id)
  if(!t){
    const cancelled=h.cancelled.find(r=>r.id===ui.id)
    return cancelled?cancelledCard(h,cancelled):empty('此场次已不存在，请刷新')
  }
  const people=new Map(h.ctx.data.people.map(p=>[p.id,p.name]))
  const name=id=>esc(people.get(id)||id)
  const signed=new Set(t.signs.filter(r=>r.type==='member').map(r=>r.person))
  const eligible=t.roster.filter(id=>!signed.has(id)&&(t.id!==1||id===member))
  const roster=rosterButton(t,'training')
  const coach=staff&&byCoach(h,t.coachId)?next('person','教练档案',`data-person="${esc(t.coachId)}"`):''
  const metrics=[['到场签到',t.attendances]]
  if(h.role===lead)metrics.unshift(['已报名',t.signupCount])
  if(t.coachId)metrics.push(['教练签到课时',t.teacher?t.hours:'未签到'])
  if(staff)metrics.push(['成本（元）',money(t.cost)])
  return leading(esc(t.title),`<div class="tr-actions">${coach}${roster}${t.completed?badge('已完成'):actionButtons(h,t)+cancelButton(h,t)}</div>`)+
    note(`${t.date} ${esc(t.slot)} · ${esc(t.location)} · ${club(t.clubId)} · ${arrangement(h,t)}　${t.notified?'已发送模拟站内通知':t.completed?'未发送通知':'待通知'}`)+
    stats(metrics)+
    proofPanel(h,t)+
    leading('签到明细')+
    grid(['身份','人员','签到时间','来源'],t.signs.map(r=>[r.type==='teacher'?'教练':r.byRole===lead?'负责人':'会员',
      r.type==='teacher'?person(r.person):name(r.person),esc(r.signedAt||'历史演示'),signSource(r.byRole,r.type==='teacher')]))+
    (staff&&t.notified&&!t.completed&&eligible.length?`<div class="tr-box">
      <b>管理员模拟补录会员</b>
      <p>用于其他演示名单，记录补录来源。本人已签到时不重复计算。</p>
      <div class="tr-actions">
        <select data-roster aria-label="选择补录会员">${eligible.map(id=>option(esc(id),name(id))).join('')}</select>
        ${next('record','补录会员签到',`data-id="${t.id}"`)}
      </div>
    </div>`:'')+
    (staff?leading('本场成本')+note('三项填齐后计入训练成本，无费用请填 0。指导费仅供统计，活动预算内的课时费随活动结算。')+
    `<form class="tr-form" data-form="cost">
      ${costs(t)}
      <div class="tr-full tr-actions">
        ${t.instructionEstimate!=null?next('estimate',`按教练签到填入指导费 ¥${money(t.instructionEstimate)}`,`data-fee="${t.instructionEstimate}"`):''}
        ${submit('保存成本')}
      </div>
    </form>`:'')
}
function trainingStats(h){
  const {ui,official,club,money,esc,clubs,sessions}=h
  const monthRows=trainingRecords(h,{official,month:ui.month})
  const rows=ui.club?trainingRecords(h,{official,month:ui.month,club:ui.club}):monthRows
  const all=totals(rows)
  const cost=t=>t.cost==null?'未填':money(t.cost)+(t.missing?'（部分）':'')
  const scope=ui.club?club(ui.club):'全部俱乐部'
  const period=ui.month?ui.month+' 月':'全年'
  const metrics=[['训练次数',digits(all.sessions)],['课时',digits(all.hours)],['参训人次',digits(all.attendances)],
    ['去重人数',digits(all.people)],['已填成本（元）',cost(all)]]
  const teamRow=(id,name,records)=>{
    const t=totals(records)
    return `<button type="button" data-tr="statsClub" data-club="${esc(id)}" aria-pressed="${ui.club===id}">
      <span>${id?`<small>${esc(id)}</small>`:''}${esc(name)}</span><span>${digits(t.sessions)}</span><span>${digits(t.hours)}</span><span>${digits(t.attendances)}</span>
    </button>`
  }
  const teams=teamRow('','全部俱乐部',monthRows)+clubs.map(c=>teamRow(c.id,c.name,monthRows.filter(r=>r.club_id===c.id))).join('')
  const byId=new Map(sessions.map(t=>[t.id,t]))
  const recordLink=r=>{
    if(r.source_row!=null)return `<span class="ts-source">台账 · 第 ${esc(r.source_row)} 行</span>`
    const t=byId.get(r.sessionId)
    if(!t)return source('演示数据')
    return `<div class="ts-session">${source('演示数据')}<strong>${esc(t.title)}</strong>
      <small>${esc(t.date)} · ${esc(t.slot)}</small>${next('detail','场次详情 ›',`data-id="${t.id}"`,'tr-link')}</div>`
  }
  // Keep one total per club and month, with a link for every completed session.
  const groups=new Map()
  for(const r of rows){
    const key=`${r.month}-${r.club_id}`
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(r)
  }
  const lines=[...groups.values()].sort(([a],[b])=>a.month-b.month||a.club_id.localeCompare(b.club_id)).map(group=>{
    const t=totals(group),r=group[0]
    return [next('statsMonth',r.month+' 月',`data-month="${r.month}"`,'tr-link'),
      `<div class="ts-record"><b>${club(r.club_id)}</b>${group.map(recordLink).join('')}</div>`,
      digits(t.sessions),digits(t.hours),digits(t.attendances),digits(t.people),cost(t)]
  })
  const description=official?'仅展示 1–6 月台账。':'1–6 月取自台账，7–12 月仅统计已完成场次。'
  return `<div class="ts-heading">
      <div><h3>${scope} · ${period}</h3>${source(official?'仅台账':'含演示数据')}</div>
      <div>${monthFilters(h)}${next('resetStats','重置')}</div>
    </div>
    <dl class="ts-metrics" data-stats-summary>${metrics.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <p class="ts-note">${description}${all.people==null?'缺少签到名单，无法统计去重人数。':''}${all.missing?`${all.missing} 条明细未填成本，不按 0 元计算。`:''}</p>
    <div class="ts-columns">
      <section class="ts-clubs">
        <h3>全部俱乐部 <small>${clubs.length} 家 · ${period}</small></h3>
        <div class="ts-team-list">
          <div class="ts-labels"><span>俱乐部</span><span>次数</span><span>课时</span><span>人次</span></div>
          ${teams}
        </div>
      </section>
      <section class="ts-detail">
        <h3>${scope} <small>${period} · 训练明细</small></h3>
        ${lines.length?grid(['月份','俱乐部与来源','次数','课时','参训人次','去重人数','成本（元）'],lines):empty(`${scope} · ${period} 暂无训练数据`)}
      </section>
    </div>`
}

const pages={list,stats:trainingStats,schedule,apply:schedule,requests,
  person:detail,detail:sessionDetail,editing:editProfile}
function toMoney(value){
  if(value==null||value==='')return null
  if(!/^\d+(?:\.\d{1,2})?$/.test(value))throw Error('请填写非负金额，最多保留两位小数')
  const [yuan,fraction='']=value.split('.')
  return Number(yuan)*100+Number(fraction.padEnd(2,'0'))
}
function amounts(fields) {
  return Object.fromEntries(Object.keys(feeLabels).map(k=>[k,toMoney(fields[k])]))
}
function formValues(form){
  const fields=new FormData(form)
  const values=Object.fromEntries(fields)
  if(form.matches('.tr-plan'))values.slots=fields.getAll('slots')
  if(form.elements.allowTrial)values.allowTrial=form.elements.allowTrial.checked
  return values
}
export function trainingMenu({role,official},section){
  if(!Object.hasOwn(sections,section))return null
  if(role===lead){
    if(section==='sessions')return {title:'训练排期',initial:'list',choices:[]}
    return {title:'训练申请',initial:'apply',choices:['apply','requests']}
  }
  if(role!==admin)return {title:'我的训练',initial:'list',choices:['list']}
  const choices=official?['stats']:['list','stats','requests','schedule']
  return {title:sections[section],initial:section==='trainingReview'&&!official?'requests':choices[0],choices}
}
export function openTraining(ctx,section,options){
  const menu=trainingMenu(ctx,section)
  if(menu)openPanel(ctx,{section,...menu},options)
}
export function openCoachProfile(ctx,person){
  if(ctx.role!==admin)throw Error('仅管理员可维护教练档案')
  if(ctx.official&&!person)throw Error('请切回「含演示数据」后新增教练')
  if(person&&!byCoach(view(ctx,{}),person))throw Error('未找到教练档案，请刷新后重试')
  openPanel(ctx,{title:person?'教练档案':'新增教练',initial:ctx.official?'person':'editing',choices:[],person})
}
function openPanel(ctx,{section,choices,initial,title,person=null},{session,request,statsClub,statsMonth,statsUrl}={}){
  const focusSession=Number(session),focusRequest=Number(request)
  const staff=ctx.role===admin
  const manager=staff||ctx.role===lead
  const readOnly=ctx.official
  const leadSchedule=ctx.role===lead&&section==='sessions'
  const showRequest=section==='trainingApply'&&Number.isSafeInteger(focusRequest)&&choices.includes('requests')
  const showStats=staff&&section==='sessions'&&(statsMonth!==undefined||statsClub!==undefined)
  const month=Number(statsMonth)
  const ui={tab:showRequest?'requests':showStats?'stats':initial,person,
    month:showStats&&Number.isInteger(month)&&month>=1&&month<=12?String(month):'',
    day:'',club:showStats&&ctx.data.clubs.some(c=>c.id===statsClub)?statsClub:'',id:null,requestId:null}
  const dialog=document.createElement('dialog')
  dialog.className=section?'tr-panel':'tr-panel tr-coach-profile'
  document.body.append(dialog)
  bindRoster(dialog,{...ctx,refresh:async()=>{
    ctx.data=await ctx.fresh()
    show()
    await ctx.refresh()
  }})
  const q=selector=>dialog.querySelector(selector)
  let busy=false,refreshOnClose=!!section
  const stack=[]
  function updateStatsUrl(closing=false){
    if(!statsUrl)return
    if(closing)statsUrl.searchParams.delete('panel')
    for(const key of ['month','club']){
      if(closing||!ui[key])statsUrl.searchParams.delete(key)
      else statsUrl.searchParams.set(key,ui[key])
    }
    history.replaceState(history.state,'',statsUrl)
  }
  function selectStats(filters){
    Object.assign(ui,filters,{scroll:0})
    show()
  }
  function show(message='',draft=null){
    const h=view(ctx,ui)
    h.draft=draft
    const wide=section==='trainingReview'||section==='trainingApply'||(section==='sessions'&&manager)||ui.tab==='apply'||ui.tab==='schedule'
    dialog.classList.toggle('tr-application',wide)
    dialog.classList.toggle('tr-statistics',ui.tab==='stats')
    const teamScroll=q('.ts-team-list')?.scrollTop
    const tabTitle=t=>t==='requests'?(staff?'训练审批':'我的申请'):tabs[t]
    const navigation=stack.length&&!leadSchedule?next('back','‹ 返回')+`<b>${tabs[ui.tab]}</b>`:
      choices.map(t=>next('tab',tabTitle(t),`data-tab="${t}"`,t===ui.tab?'tr-active':'')).join('')
    const inSession=leadSchedule&&ui.tab==='detail'
    const pageTitle=inSession?tabs.detail:title
    const back=inSession?next('back','‹ 返回排期','','tr-return'):next('close',staff?'‹ 返回年度看板':'‹ 返回工作台','','tr-return')
    dialog.setAttribute('aria-label',pageTitle)
    dialog.innerHTML=`<div class="tr-head">${wide?back:''}<div><small>2026 年 · ${readOnly?'仅台账':'本机演示'}</small><h2>${pageTitle}</h2></div>
      <div>${ui.tab==='editing'?'':next('refresh','刷新')}${wide?'':next('close','×','aria-label="关闭"','tr-x')}</div></div>
      ${navigation?`<nav>${navigation}</nav>`:''}
      <div class="tr-result" role="status" ${message?'':'hidden'}>${ctx.esc(message)}</div>
      <div class="tr-body">${pages[ui.tab](h)}
        ${readOnly&&ui.tab!=='stats'?note('仅台账模式下只显示导入记录。管理演示数据请切回「含演示数据」。'):''}
      </div>`
    bindBooking(h)
    if(ui.tab==='stats'){
      updateStatsUrl()
      const list=q('.ts-team-list'),selected=q('.ts-team-list [aria-pressed=true]')
      if(list&&selected){
        list.scrollTop=teamScroll||0
        const top=selected.offsetTop-list.firstElementChild.offsetHeight
        if(top<list.scrollTop||selected.offsetTop+selected.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=top
      }
    }
    if(ui.scroll)q('.tr-body').scrollTop=ui.scroll
  }
  function bindBooking(h){
    const form=q('.tr-plan')
    if(!form)return
    const initial=h.draft||h.requests.find(r=>r.id===ui.requestId)||{}
    if(!h.staff)form.addEventListener('input',({target})=>{
      if(target.name==='teachingMode')q('[data-instructor]').innerHTML=teachingFields(h,target.value)
    })
    if(h.draft&&h.staff)for(const key of Object.keys(feeLabels))form.elements.namedItem(key).value=initial[key]
    mountBooking(form,ctx,{venueId:initial.venueId,slots:trainingSlots(initial)})
  }
  async function refreshPage(){
    const form=q('.tr-plan')
    const version=ui.requestId&&ctx.data.trainingHub.requests.find(r=>r.id===ui.requestId)?.version
    await fresh()
    if(form){
      if(ui.requestId&&ctx.data.trainingHub.requests.find(r=>r.id===ui.requestId)?.version!==version){
        stack.length=0
        Object.assign(ui,{tab:'requests',requestId:null,club:'',scroll:0})
        show('申请状态已更新，请查看最新记录。')
        return
      }
      ui.scroll=q('.tr-body').scrollTop
      show('场次已刷新，已保留填写内容',formValues(form))
      return
    }
    if(!leadSchedule&&!choices.includes(ui.tab)){
      stack.length=0
      Object.assign(ui,{tab:initial,requestId:null,scroll:0})
    }
    show('已刷新')
  }
  function go(tab,params={},nested=true){
    if(nested)stack.push({...ui,scroll:q('.tr-body').scrollTop})
    else stack.length=0
    Object.assign(ui,{tab,person:null,requestId:null,scroll:0},params)
    show()
  }
  function message(text,error=true){
    const box=q('.tr-result')
    box.textContent=text
    box.hidden=false
    box.classList.toggle('tr-error',error)
  }
  async function task(run){
    if(busy)return
    busy=true
    dialog.setAttribute('aria-busy','true')
    try{await run()}
    catch(e){message(e.message)}
    finally{busy=false;dialog.removeAttribute('aria-busy')}
  }
  async function fresh(){
    ctx={...ctx,data:await ctx.fresh()}
  }
  async function save(action,payload,notice,navigate){
    const result=await ctx.act(action,payload)
    await fresh()
    if(navigate)navigate(result)
    else ui.scroll=q('.tr-body').scrollTop
    show(typeof notice==='function'?notice(result):notice)
  }
  async function coachProof(action,sessionId){
    const h=view(ctx,ui)
    const t=h.sessions.find(r=>r.id===sessionId)
    if(!t||!manager)throw Error('未找到本场训练，请刷新')
    if(action==='viewProof')return viewCoachProof(ctx,{kind:'training',id:t.id,title:t.title})
    const notice=await finishTraining(ctx,t)
    if(!notice)return
    try{await fresh()}catch{
      message('提交成功。暂时无法获取最新记录，请刷新查看。')
      return
    }
    ui.scroll=q('.tr-body').scrollTop
    show(notice)
  }
  async function cancelSession(sessionId){
    const t=ctx.data.trainingHub.sessions.find(item=>item.id===sessionId)
    if(!canCancel(ctx.role,t))throw Error('该场次不能取消，请刷新后重试')
    if(!confirmTrainingCancellation(t))return
    const result=await ctx.act('training.cancel',{sessionId})
    if(ui.tab==='detail')Object.assign(ui,stack.pop())
    else ui.scroll=q('.tr-body').scrollTop
    await fresh()
    show(`${t.date} ${t.slot} 已取消，本场场地已释放。${result.noticeCount?`已通知 ${result.noticeCount} 名会员。`:''}`)
  }
  // The outer page defers refresh while a dialog is open. Keep member notices current here.
  async function syncMemberList({detail}){
    if(busy||!dialog.open||detail===ctx.data.revision)return
    const previous=ctx.data
    try{
      const data=await ctx.fresh()
      if(!dialog.open||busy||previous!==ctx.data)return
      const original=new Set(previous.trainingHub.cancelled?.map(t=>t.id))
      const cancelled=data.trainingHub.cancelled?.find(t=>!original.has(t.id))
      ctx.data=data
      ui.scroll=q('.tr-body').scrollTop
      show(cancelled?`训练取消通知 · ${cancelled.date} ${cancelled.slot}「${cancelled.title}」已取消，无需前往。`:'')
    }catch{
      // The next revision check retries automatically.
    }
  }
  if(ctx.role===member)document.addEventListener('yl-revision',syncMemberList)
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault()})
  dialog.addEventListener('close',()=>{
    updateStatsUrl(true)
    document.removeEventListener('yl-revision',syncMemberList)
    dialog.remove()
    if(refreshOnClose)ctx.refresh().catch(e=>ctx.toast(e.message))
  })
  dialog.addEventListener('input',e=>{
    if(e.target.name&&e.target.closest('.tr-plan'))q('.tr-result').hidden=true
  })
  dialog.addEventListener('change',e=>{
    const input=e.target
    if(input.matches('[data-filter-month],[data-filter-club],[data-filter-day]')){
      const key=input.hasAttribute('data-filter-day')?'day':input.hasAttribute('data-filter-month')?'month':'club'
      ui[key]=input.value
      ui.scroll=0
      show()
      q(`[data-filter-${key}]`)?.focus({preventScroll:true})
    }
    if(input.name==='coachId')q('[data-choice=course]').outerHTML=courseChoice(view(ctx,ui),input.value)
  })
  dialog.addEventListener('click',async e=>{
    if(busy)return
    if(e.target===dialog){
      const box=dialog.getBoundingClientRect()
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close()
      return
    }
    const button=e.target.closest('[data-tr]')||e.target.closest('[data-do="checkin"]')
    if(!button)return
    const {tr=button.dataset.do,person,tab}=button.dataset
    const sessionId=Number(button.dataset.id??button.dataset.session)
    switch(tr){
      case 'close':dialog.close();break
      case 'refresh':task(refreshPage);break
      case 'resetStats':selectStats({club:'',month:''});break
      case 'statsClub':selectStats({club:button.dataset.club});break
      case 'statsMonth':selectStats({month:button.dataset.month});break
      case 'allDays':ui.day='';ui.scroll=0;show();break
      case 'cancel':task(()=>cancelSession(sessionId));break
      case 'back':Object.assign(ui,stack.pop());show();break
      case 'tab':if(tab!==ui.tab||!q('.tr-plan'))go(tab,{},false);break
      case 'editing':case 'person':go(tr,{person});break
      case 'detail':go('detail',{id:sessionId});break
      case 'use':go('schedule',{person});break
      case 'estimate':q('[name=instructionFee]').value=Number(button.dataset.fee)/100;break
      case 'approve':case 'reject':case 'resubmit':{
        const card=button.closest('[data-request]')
        const requestId=Number(card.dataset.request),version=Number(card.dataset.version)
        if(tr==='resubmit'){go('apply',{requestId});break}
        const input=card.querySelector('[name=note]')
        const note=input.value.trim(),approve=tr==='approve'
        if(!approve&&!note){message('请填写退回原因');input.focus();break}
        task(()=>save('training.review',{requestId,version,approve,note},approve?'审批通过，已发布训练并发送站内通知':'已退回负责人修改'))
        break
      }
      case 'complete':case 'attachProof':case 'viewProof':
        task(()=>coachProof(tr,sessionId))
        break
      case 'checkin':
        if(ctx.role!==member&&ctx.role!==lead)break
        if(leadSchedule){
          // Keep the current day and position while the sign-in dialog is open.
          task(()=>ctx.openAttendance('training',sessionId,{
            ...ctx,
            refresh:async()=>{
              ui.scroll=q('.tr-body').scrollTop
              await fresh()
              show()
            },
            toast:text=>message(text,false)
          }))
          break
        }
        refreshOnClose=false
        dialog.close()
        try{await ctx.openAttendance('training',sessionId)}
        catch(e){ctx.toast(e.message)}
        break
      case 'notify':
        task(()=>save('training.notify',{sessionId},'已发送本机模拟站内通知'))
        break
      case 'record':
        task(()=>save('training.record',{sessionId,type:'member',person:q('[data-roster]').value},'已登记管理员模拟补录'))
        break
    }
  })
  dialog.addEventListener('submit',e=>{
    e.preventDefault()
    const form=e.target
    const values=formValues(form)
    if(form.matches('.tr-plan')){
      if(!staff&&values.eventId&&!approvedEvents(ctx).some(event=>String(event.id)===values.eventId)){
        message('请重新选择对应活动或日常活动。')
        q('[data-choice=eventId]').scrollIntoView({block:'center'})
        return
      }
      if((staff||values.teachingMode==='coach')&&(!values.clubId||!values.coachId||!values.course)){
        message('请选择俱乐部、教练和可教课程。')
        q('.tr-basics').scrollIntoView({block:'center'})
        return
      }
      const booking=form.querySelector('[data-booking]')
      if(booking.dataset.ready!=='true'){
        message(booking.dataset.message||'请选择可预约的场馆和训练时段。')
        booking.scrollIntoView({block:'center'})
        return
      }
    }
    const number=v=>v==null||v===''?null:Number(v)
    task(async()=>{
      switch(form.dataset.form){
        case 'profile':{
          if(!staff||readOnly)return
          const payload={...values,id:ui.person,rate:toMoney(values.rate),
            courses:values.courses.split(/[、，,]/).map(s=>s.trim()).filter(Boolean)}
          if(section){
            await save('training.profile',payload,'教练档案已保存',()=>Object.assign(ui,stack.pop()))
          }else{
            await ctx.act('training.profile',payload)
            refreshOnClose=true
            dialog.close()
          }
          break
        }
        case 'cost':await save('training.cost',{sessionId:ui.id,...amounts(values)},'本场费用已保存');break
        case 'apply':{
          const existing=ctx.data.trainingHub.requests.find(r=>r.id===ui.requestId)
          const {title,clubId,eventId,venueId,slots,date,endDate,frequency,coachId,course,teachingUnit}=values
          await save('training.apply',{title,clubId,eventId,coachId,course,teachingUnit,
            suggestedCoachName:values.suggestedCoachName,suggestedCoachUnit:values.suggestedCoachUnit,
            venueId,slots,date,endDate,frequency,hours:number(values.hours),allowTrial:values.allowTrial,
            requestId:ui.requestId,version:existing?.version},'训练申请已提交，等待管理员审批',()=>{
              stack.length=0
              Object.assign(ui,{tab:'requests',club:'',month:'',requestId:null,scroll:0})
            })
          break
        }
        case 'schedule':
          await save('training.schedule',{...values,...amounts(values),hours:number(values.hours),notify:!!values.notify},
            ({ids})=>`已保存 ${ids.length} 场训练${values.notify?'，并发送模拟站内通知':''}`,()=>{
              stack.length=0
              Object.assign(ui,{tab:'list',club:values.clubId,month:'',scroll:0})
            })
          break
      }
    })
  })
  show()
  dialog.showModal()
  if(leadSchedule&&Number.isSafeInteger(focusSession))go('detail',{id:focusSession})
  if(showRequest||(!manager&&Number.isSafeInteger(focusSession))){
    const target=q(showRequest?`.tr-request[data-request="${focusRequest}"]`:`[data-session-id="${focusSession}"]`)
    if(target){
      target.tabIndex=-1
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'center'})
    }
  }
}
