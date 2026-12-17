import {rosterButton,trainingSignup,bindRoster} from './session-roster.js'
import {totals} from './training-totals.js'
import {mountBooking,choice} from './booking.js'
import {requestCoachProof,viewCoachProof,confirmTrainingCancellation} from './coach-proof.js'

const admin='M004',lead='M002',member='M001'
const demoCoach='M003'
const sections={coaches:'教练库与月结',sessions:'训练排期与成本',trainingApply:'训练申请',trainingReview:'训练审批'}
const tabs={people:'教练名录',certs:'证书库',history:'对外授课',assessment:'年度考核',pay:'课时费核算',
  apply:'发起申请',requests:'训练申请',list:'训练场次',stats:'训练统计',schedule:'新增排期',person:'教练档案',detail:'场次详情',editing:'编辑档案',upload:'上传演示证书'}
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
const search=label=>`<input class="tr-search" type="search" data-tr-search placeholder="${label}" aria-label="${label}">`
const grid=(labels,rows)=>rows.length?`<div class="tr-grid"><table><thead><tr>${labels.map(l=>`<th>${l}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(r=>`<tr data-tr-row>${r.map((c,i)=>`<td data-label="${labels[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:empty('此范围暂无记录')
const sum=(rows,key)=>rows.reduce((n,r)=>n+(r[key]??0),0)
const labels=(h,id)=>h.clubs.find(c=>c.id===id)?.name||'未关联'
const byCoach=(h,id)=>h.coaches.find(c=>c.id===id)
const canEditCost=(role,t)=>role===admin||role===lead&&t.canViewRoster
const signSource=(byRole,isCoach)=>byRole===admin?'管理员模拟补录':
  isCoach?(byRole===lead?'负责人代签':'原教练签到'):'本人签到'
const proofButton=id=>next('viewProof','查看打卡照片',`data-id="${id}"`,'tr-link')
function view(ctx,ui){
  const {data,role,personId=role,esc,money}=ctx
  const hub=data.trainingHub
  const official=!!ctx.official
  const staff=role===admin
  const manager=staff||role===lead
  const clubs=role===lead?data.clubs.filter(c=>c.id===data.managedClubId):role===member?data.clubs.filter(c=>data.memberships.some(m=>m.person_id===personId&&m.club_id===c.id)):data.clubs
  const requests=!manager||official?[]:hub.requests.filter(r=>staff||r.applicant===role)
  const coaches=official ? hub.coaches.filter(c=>c.source==='台账导入').map(c=>({...c,
    active:false,edited:false,kind:'待确认',courses:[],rate:null,certificates:c.certificates.filter(f=>f.source==='台账导入')})) : hub.coaches
  const sessions=official?[]:hub.sessions.filter(t=>manager?
    canEditCost(role,t)||(t.notified&&t.requestId==null):t.notified&&t.roster.includes(personId))
  const cancelled=official?[]:(hub.cancelled||[])
  const statements=official||!staff?[]:hub.statements
  const certs=coaches.flatMap(c=>c.certificates.map(file=>({...file,person:c.id})))
  return {...hub,ui,ctx,role,personId,staff,manager,official,coaches,clubs,certs,statements,sessions,cancelled,requests,esc,money,
    club:id=>esc(labels({clubs},id)),person:id=>esc(coaches.find(c=>c.id===id)?.name||id)}
}
function monthFilters(h,team=true){
  const {ui,year,clubs,esc}=h
  return `<div class="tr-filters">
    <span>${year} 年</span>
    <select data-filter-month aria-label="统计月份">${option('','全年',ui.month)}
      ${Array.from({length:12},(_,i)=>option(i+1,`${i+1} 月`,ui.month)).join('')}</select>
    ${team?`<select data-filter-club aria-label="筛选俱乐部">${clubs.length>1?option('','全部俱乐部',ui.club):''}
      ${clubs.map(c=>option(c.id,esc(c.name),ui.club)).join('')}</select>`:''}
  </div>`
}
function profileLink(h,id){
  return next('person',h.person(id),`data-person="${id}"`,'tr-link')
}
function profiles(h){
  const {esc,coaches,lessons,certs,official,money}=h
  return stats([['可选教练',official?'未确认':coaches.filter(c=>c.active).length],['待确认档案',coaches.filter(c=>!c.active).length],
    ['证书记录',certs.length],['对外授课（课时）',sum(lessons,'hours')]])+
    leading('档案与可教课程',official?'':next('new','＋ 新建教练','','tr-main'))+
    note('匿名台账只作核对。确认教练类型、课程和费率后，才可用于演示排课。')+
    search('搜索档案、课程或证书')+
    `<div class="tr-cards">${coaches.map(c=>`<article data-tr-row class="tr-card">
      <div class="tr-line"><b>${esc(c.name)}</b>${c.active?badge(c.kind):source(c.candidate?'教练候选':'待确认')}</div>
      <p>${c.active?`${esc(c.courses.join('、'))} · ¥${money(c.rate)} / 课时`:c.clubIds.map(h.club).join('、')||'未关联俱乐部'}</p>
      <p>${source(c.edited?'演示数据':c.source)}　${!official&&c.active?(c.linked?'已绑会员':'未绑会员')+' · ':''}${c.certificates.length} 张证书 · ${c.history.length} 条授课</p>
      <span hidden>${c.certificates.map(f=>esc(f.name)).join(' ')}</span>
      <div class="tr-actions">${next('person','查看档案',`data-person="${c.id}"`)}
        ${official?'':next(c.active?'use':'editing',c.active?'选用排课':'确认资料',`data-person="${c.id}"`,'tr-accent')}</div>
    </article>`).join('')}</div>`
}
function certificates(h,selected=false){
  const {esc,certs,ui}=h
  const files=certs.filter(f=>!selected||f.person===ui.person).sort((a,b)=>Number(a.source==='台账导入')-Number(b.source==='台账导入'))
  return leading(`证书记录 · ${files.length}`,!selected||h.official?'':next('upload','上传演示证书'))+
    (!selected?search('搜索证书、发证单位或档案'):'')+
    grid(['证书名称','所属档案','发证单位','日期','来源'],files.map(f=>[
      esc(f.name),selected?h.person(f.person):profileLink(h,f.person),esc(f.issuer||'未填'),esc(f.issued||'未填'),
      f.source==='台账导入'?`持证情况 · 第 ${f.row} 行`:next('image','查看样本',`data-image="${f.id}"`,'tr-link')
    ]))
}
function teaching(h,selected=false){
  const {lessons,ui,esc}=h
  const rows=lessons.filter(r=>!selected||r.coaches.includes(ui.person))
  return leading(`对外授课 · ${rows.length} 条`)+
    note(selected?'多人授课展示整条台账课时，未拆分到个人。':`原台账共 ${sum(rows,'hours')} 课时。多人授课与跨期汇总每条只计一次，未纳入训练或课时费。`)+
    (!selected?search('搜索服务单位、俱乐部或档案'):'')+
    grid(['日期','服务单位 / 俱乐部','授课档案','课时','台账行'],rows.map(r=>[
      `${esc(r.date)}${r.summary?' · 汇总':''}`,`${esc(r.unit)}<br>${r.clubIds.map(h.club).join('、')}`,
      r.coaches.map(id=>selected?h.person(id):profileLink(h,id)).join('　'),r.hours,r.row
    ]))
}
function detail(h){
  const {ui,esc,official,money}=h
  const c=byCoach(h,ui.person)
  const actions=next('editing','编辑资料',`data-person="${c.id}"`)+(c.active?next('use','选用排课',`data-person="${c.id}"`,'tr-main'):'')
  return leading(esc(c.name),official?'':`<div class="tr-actions">${actions}</div>`)+
    note(`${source(c.source)} ${c.edited?source('演示数据'):''}　${c.kind}　${esc(c.courses.join('、')||'可教课程未确认')}${c.active?`　¥${money(c.rate)} / 课时`:''}`)+
    (c.active?stats([['完成场次',c.sessions],['授课课时',c.hours],['累计课时费（元）',money(c.fee)]]):'')+
    certificates(h,true)+teaching(h,true)
}
function coachAccount(h,c){
  if(c?.id===demoCoach)return note('已绑定会员 M003 · 陈老师')
  const {data,roles}=h.ctx
  const eligible=new Set(data.memberships.map(m=>m.person_id))
  const options=data.people.filter(p=>eligible.has(p.id)&&p.id!==demoCoach&&(p.id===member||!Object.hasOwn(roles,p.id)))
  const input=`<input name="memberId" list="tr-members" value="${h.esc(c?.memberId)}" placeholder="按姓名或编号搜索，留空不绑定" maxlength="30" autocomplete="off">
    <datalist id="tr-members">${options.map(p=>`<option value="${h.esc(p.id)}">${h.esc(p.name)}</option>`).join('')}</datalist>`
  return field('绑定会员编号（选填）',input+'<small>绑定的会员可查看此教练带队的活动和训练报名名单，包括历史场次。清空并保存可解除绑定。</small>',true)
}
function editProfile(h){
  const {esc,ui}=h
  const c=byCoach(h,ui.person)
  const number=(name,value,step='1')=>`<input name="${name}" type="number" min="0" step="${step}" value="${value??''}" placeholder="未设目标">`
  return leading(c?esc(c.name):'新建演示教练')+
    note('仅保存为本机演示资料。课时费以签到当天的费率为准，修改不追溯历史签到。')+
    `<form class="tr-form" data-form="profile">
      ${c?'':field('虚构称呼','<input name="name" placeholder="例如 李教练（演示）" required maxlength="24">',true)}
      ${coachAccount(h,c)}
      ${field('教练类型',`<select name="kind">${option('内部培养','内部培养',c?.kind)}${ui.person===demoCoach?'':option('外聘','外聘',c?.kind)}</select>`)}
      ${field('课时费率（元）',`<input name="rate" type="number" min="0" step="0.01" required placeholder="公益授课填 0" value="${c?.rate!=null?c.rate/100:''}">`)}
      ${field('可教课程（用顿号隔开）',`<input name="courses" required value="${esc(c?.courses.join('、')||'')}" placeholder="例如 合唱排练、声乐基础">`,true)}
      <div class="tr-full tr-pair" data-targets ${c?.kind==='外聘'?'hidden':''}>
        ${field('年度场次目标',number('targetSessions',c?.targetSessions))}
        ${field('年度课时目标',number('targetHours',c?.targetHours,'0.5'))}
      </div>
      <div class="tr-full tr-actions">${submit('保存教练档案')}</div>
    </form>`
}
function upload(h){
  return leading('为 '+h.person(h.ui.person)+' 录入证书')+note('只上传虚构演示样本。图片会在本机压缩，恢复样本时清除。')+
    `<form class="tr-form" data-form="certificate">
      ${field('证书名称','<input required maxlength="60" name="name" placeholder="例如 文体培训结业证">',true)}
      ${field('发证单位','<input maxlength="80" name="issuer">')}${field('发证日期','<input type="date" name="issued">')}
      ${field('演示样本图片','<input required type="file" name="photo" accept="image/jpeg,image/png,image/webp">',true)}
      <div class="tr-full tr-actions">${submit('保存证书样本')}</div>
    </form>`
}
function assessment(h){
  const rows=h.coaches.filter(c=>c.kind==='内部培养')
  const percent=(n,target)=>target?`<span>${n} / ${target} · ${Math.round(n/target*100)}%</span><progress max="${target}" value="${Math.min(n,target)}"></progress>`:'未设目标'
  return leading(`${h.year} 年内部教练考核`)+note('按已完成训练中的教练签到核算。两项目标分别计算完成率，未设置或目标为零时不计。')+
    grid(['内部教练','授课场次','授课课时','考核状态','操作'],rows.map(c=>[
      profileLink(h,c.id),percent(c.sessions,c.targetSessions),percent(c.hours,c.targetHours),
      !c.targetSessions||!c.targetHours?'目标未齐':c.sessions>=c.targetSessions&&c.hours>=c.targetHours?badge('已达标'):'进行中',
      next('editing','设置目标',`data-person="${c.id}"`)
    ]))
}
function bills(h){
  const {statements,ui,staff,money,esc}=h
  const rows=statements.filter(r=>!ui.month||Number(r.period.slice(-2))===Number(ui.month))
  const proofIds=new Set(h.sessions.filter(t=>t.coachProof).map(t=>t.id))
  const confirmButton=b=>{
    if(b.confirmedAt)return '确认时间　'+esc(b.confirmedAt)
    const pending=h.sessions.filter(t=>t.coachId===b.person&&t.date.startsWith(b.period)&&!t.completed)
    if(pending.length)return `<span>当月还有 ${pending.length} 场未完成，请先核对 ${esc(pending[0].date)} 的「${esc(pending[0].title)}」。</span>`
    return staff?next('confirm','核对并确认月结',`data-period="${b.period}" data-person="${b.person}" data-ids="${b.lineIds}"`,'tr-main'):'待管理员核对'
  }
  return leading('按签到核算课时费',monthFilters(h,false))+
    note('仅列已完成的训练。按场次签到课时乘当时费率，逐场取整到分后汇总。确认后锁定该教练当月排期和核算单，不触发支付。')+
    (rows.map(b=>`<section class="tr-box">
      ${leading(`${esc(b.period)}　${h.person(b.person)}`,b.confirmedAt?badge('已确认'):source('待核对'))}
      ${stats([['授课场次',b.lines.length],['授课课时',b.hours],['合计（元）',money(b.amount)]])}
      ${grid(['授课日期','训练场次','签到来源','教练凭证','课时','费率（元）','课时费（元）'],b.lines.map(l=>[
        l.date,esc(l.title),signSource(l.byRole,true),proofIds.has(l.sessionId)?proofButton(l.sessionId):'历史未上传',l.hours,money(l.rate),money(l.fee)
      ]))}
      <div class="tr-actions">${confirmButton(b)}</div>
    </section>`).join('')||empty('此范围暂无已完成的教练签到'))
}

const feeLabels={venueFee:'场地费',instructionFee:'指导费',otherCost:'其他费用'}
function costs(t={}){
  return `<div class="tr-full tr-costs">${Object.entries(feeLabels).map(([k,name])=>field(name+'（元）',
    `<input type="number" name="${k}" step="0.01" min="0" placeholder="未填" value="${t[k]==null?'':t[k]/100}">`)).join('')}</div>`
}
function courseChoice(h,id,selected){
  const courses=byCoach(h,id)?.courses||[]
  const course=selected&&!courses.includes(selected)?'':selected||courses[0]||''
  return choice('course','可教课程',courses,course)
}
function approvedEvents({data}){
  return data.events.filter(e=>e.clubId===data.managedClubId&&e.status==='报名中')
}
function linkedTeaching(h,eventId,initial={}){
  const events=approvedEvents(h.ctx)
  if(!eventId)return note(events.length?'日常活动可自主训练。选择对应活动后，可使用管理员指定的教练或授课单位。':
    '本俱乐部暂无可关联的活动，可直接申请日常训练。活动预算获批后，点击「刷新」即可选择活动并查看授课安排。')
  const event=events.find(e=>String(e.id)===eventId)
  if(!event)return note('原活动已不可选，请重新选择对应活动或日常活动。')
  if(!event.coachId&&!event.teachingUnit)return note('此活动未指定教练或授课单位，可直接申请无教练训练。')
  const label=event.coachId?'授课教练':'授课单位'
  const name=event.coachId?event.coachName||byCoach(h,event.coachId)?.name:event.teachingUnit
  const use=String(initial.useCoach)!=='false'
  const course=event.coachId?`<div data-linked-course ${use?'':'hidden'}>${courseChoice(h,event.coachId,initial.course)}</div>`:''
  return choice('useCoach',label,[{id:'true',name},{id:'false',name:'无教练'}],String(use))+course+
    '<p class="tr-sub">管理员已指定授课安排，也可选「无教练」。</p>'
}
function activityChoice(h,initial){
  const eventId=String(initial.eventId||'')
  const events=approvedEvents(h.ctx).map(e=>({id:e.id,name:`${e.name} · ${e.date}`}))
  return choice('eventId','对应活动',[{id:'',name:'日常活动'},...events],eventId)+
    `<div data-teaching aria-live="polite">${linkedTeaching(h,eventId,initial)}</div>`
}
function arrangement(h,t){
  const event=h.esc(t.eventName||'日常活动')
  const instructor=t.coachId?`教练 ${h.esc(t.coachName||byCoach(h,t.coachId)?.name||t.coachId)}${t.course?' · '+h.esc(t.course):''}`:
    t.teachingUnit?`授课单位 ${h.esc(t.teachingUnit)}`:'无教练'
  return `${event} · ${instructor}`
}
function adminTeaching(h,initial){
  const eligible=h.coaches.filter(c=>c.active)
  const chosen=initial.coachId||h.ui.person||demoCoach
  const id=eligible.some(c=>c.id===chosen)?chosen:initial.coachId?'':eligible[0]?.id||''
  const coachList=eligible.map(c=>({id:c.id,name:`${c.name} · ${c.kind}${c.linked?'':'（未绑会员）'}`}))
  return choice('coachId','授课教练',coachList,id)+
    (!eligible.length?note('暂无可用教练，请联系管理员完善教练档案。'):'')+
    courseChoice(h,id,initial.course)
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
        ${staff?adminTeaching(h,initial):activityChoice(h,initial)}
      </section>
      <section class="tr-block tr-time">
        <h3>训练安排</h3>
        <div class="tr-dates">
          ${field('首场日期',`<input required type="date" name="date" min="2026-07-01" max="2026-12-31" value="${esc(initial.date??'2026-12-22')}">`)}
          ${field('连续周数',`<input name="weeks" type="number" min="1" max="12" value="${esc(initial.weeks??1)}" required>`)}
          ${field('每场课时',`<input name="hours" type="number" min="0.5" max="24" step="0.5" value="${esc(initial.hours??2)}" required>`)}
        </div>
        <p class="tr-sub">每周一场，连续排课沿用同一场馆和时段。</p>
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
    const cancelled=h.cancelled.filter(t=>t.requestId===r.id).map(t=>t.date).sort()
    const state=r.status!=='已通过'?source(r.status):cancelled.length===r.weeks?source('已通过 · 全部取消'):
      badge(cancelled.length?`已通过 · 保留 ${r.weeks-cancelled.length} 场`:'已通过 · 已发布')
    const applicant=h.ctx.roles[r.applicant]?.name||r.applicant
    const note=r.note?`<p class="tr-opinion">${r.status==='已退回'?'退回原因':'审批意见'}　${esc(r.note)}</p>`:''
    const controls=staff&&r.status==='待审批'?`<div class="tr-decision">
      <input name="note" maxlength="500" aria-label="审批意见" placeholder="审批意见，退回时必填">
      <div class="tr-actions">${next('reject','退回')}${next('approve','通过并发布','','tr-main')}</div>
    </div>`:r.status==='已退回'&&!staff?`<div class="tr-actions">${next('resubmit','修改并重新提交','','tr-accent')}</div>`:''
    return `<article class="tr-box tr-request" data-request="${r.id}" data-version="${r.version}">
      ${leading(esc(r.title),state)}
      <p>${club(r.clubId)} · ${arrangement(h,r)}</p>
      <p class="tr-date">${esc(r.date)}　${esc(r.slot)}　${esc(r.location)}</p>
      <p>${r.weeks} 场 · 每场 ${r.hours} 课时${r.weeks>1?' · 每周一次，末场 '+esc(r.days.at(-1)):''}</p>
      ${cancelled.length?`<p class="tr-cancelled-info">已取消 · ${esc(cancelled.join('、'))}</p>`:''}
      ${staff&&Object.keys(feeLabels).some(k=>r[k]!=null)?`<p class="tr-request-fees">${costs.join('　')}</p>`:''}
      <small>#${r.id}　${esc(applicant)} 申请于 ${esc(r.submittedAt)}</small>
      ${note}${controls}
    </article>`
  }
  return leading(title,select)+
    (rows.length?`<div class="tr-requests">${rows.map(item).join('')}</div>`:empty(ui.club?'此俱乐部暂无训练申请':'暂未提交训练申请'))
}
function actionButtons(h,t){
  if(t.completed)return ''
  if(h.manager&&!t.notified)return next('notify','发送通知',`data-id="${t.id}"`,'tr-main')
  if(h.staff)return ''
  if(t.signs.some(r=>r.type==='member'&&r.person===h.personId))return badge('已签到')
  if(!h.manager&&!t.registered)return ''
  return next('checkin',h.manager?'训练签到':'会员签到',`data-id="${t.id}"`,'tr-main')
}
function proofPanel(h,t){
  const proof=t.coachProof
  const {esc,staff}=h
  if(proof){
    const by=h.ctx.data.people.find(p=>p.id===proof.by)?.name
    return `<div class="tr-proof tr-proof-saved">
      <div><b>教练签到凭证 · ${esc(proof.name)}</b>
        <p>负责人${by?' '+esc(by):''} 提交于 ${esc(proof.at)}</p></div>
      ${proofButton(t.id)}
    </div>`
  }
  if(!t.coachId&&!t.teachingUnit){
    if(t.completed||staff)return ''
    return `<div class="tr-proof"><div><b>自主训练</b><p>结束后将停止签到，无需上传教练凭证。</p></div>
      ${next('complete','结束训练',`data-id="${t.id}"`,'tr-main')}</div>`
  }
  let hint=t.teachingUnit?'请填写实际到场的教练姓名并上传打卡照片。单位授课不计入个人月结。':'由负责人核对教练姓名并上传打卡照片。'
  if(t.completed)hint='历史场次尚未上传。补传不改变课时和费用。'
  else if(staff)hint='等待负责人提交教练姓名和打卡照片。'
  const button=staff?'':t.completed?
    next('attachProof','补传教练凭证',`data-id="${t.id}"`,'tr-accent'):
    next('complete','结束训练并提交凭证',`data-id="${t.id}"`,'tr-main')
  return `<div class="tr-proof"><div><b>教练签到凭证</b><p>${hint}</p></div>${button}</div>`
}
const canCancel=(role,t)=>role===lead&&t&&!t.completed&&!t.teacher&&!t.coachProof
function cancelButton(h,t){
  return canCancel(h.role,t)?
    next('cancel','取消当天训练',`data-id="${t.id}"`,'tr-cancel'):''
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
  const {esc,club,manager,money}=h
  const costs=canEditCost(h.role,t)
  return `<section class="tr-box tr-session" data-session-id="${t.id}">
    <div class="tr-session-info">
      ${leading(esc(t.title),t.completed?badge('已完成'):t.notified?source('已通知'):source('待通知'))}
      <p class="tr-date">${esc(t.slot)} · ${t.hours} 课时 · ${esc(t.location)}</p>
      <p>${club(t.clubId)} · ${arrangement(h,t)}</p>
      ${manager?`<p>到场签到 ${t.attendances} 人${costs?'　成本 '+(t.cost==null?'未填':'¥'+money(t.cost)):''}</p>`:''}
    </div>
    ${manager?proofPanel(h,t):''}
    <div class="tr-actions">
      ${cancelButton(h,t)}
      ${rosterButton(t,'training')}${manager?'':trainingSignup(t)}
      ${manager?next('detail',costs?'签到与成本':'签到与凭证',`data-id="${t.id}"`):''}
      ${actionButtons(h,t)}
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
  const t=sessions.find(r=>r.id===ui.id)
  if(!t){
    const cancelled=h.cancelled.find(r=>r.id===ui.id)
    return cancelled?cancelledCard(h,cancelled):empty('此场次已不存在，请刷新')
  }
  const people=new Map(h.ctx.data.people.map(p=>[p.id,p.name]))
  const name=id=>esc(people.get(id)||id)
  const signed=new Set(t.signs.filter(r=>r.type==='member').map(r=>r.person))
  const eligible=t.roster.filter(id=>!signed.has(id)&&(t.id!==1||id===member))
  const canEdit=canEditCost(h.role,t)
  return leading(esc(t.title),t.completed?badge('已完成'):`<div class="tr-actions">${cancelButton(h,t)}${actionButtons(h,t)}</div>`)+
    note(`${t.date} ${esc(t.slot)} · ${esc(t.location)} · ${club(t.clubId)} · ${arrangement(h,t)}　${t.notified?'已发送模拟站内通知':t.completed?'未发送通知':'待通知'}`)+
    stats([['到场签到',t.attendances],...(t.coachId?[['教练签到课时',t.teacher?t.hours:'未签到']]:[]),...(canEdit?[['成本（元）',money(t.cost)]]:[])])+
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
    (canEdit?leading('本场成本')+note('三项填齐后计入统计，无费用请填 0。指导费单列，确认月结不会重复计入训练成本。')+
    `<form class="tr-form" data-form="cost">
      ${costs(t)}
      <div class="tr-full tr-actions">
        ${t.instructionEstimate!=null?next('estimate',`按教练签到填入指导费 ¥${money(t.instructionEstimate)}`,`data-fee="${t.instructionEstimate}"`):''}
        ${submit('保存成本')}
      </div>
    </form>`:'')
}
function trainingStats(h){
  const {ui,official,history,rows,club,money}=h
  const dataset=[...history,...(official?[]:rows)].filter(r=>(!ui.month||Number(ui.month)===r.month)&&(!ui.club||r.club_id===ui.club))
  const heading=leading('按月与俱乐部汇总',monthFilters(h))
  if(!dataset.length)return heading+empty('此范围尚未填报训练数据')
  const all=totals(dataset)
  const lines=new Map()
  const showCost=t=>money(t.cost)+(t.cost!=null&&t.missing?'（部分）':'')
  for(const r of dataset){
    const key=`${r.month}-${r.club_id}`
    if(!lines.has(key))lines.set(key,[])
    lines.get(key).push(r)
  }
  return heading+stats([['训练次数',all.sessions],['课时',all.hours],['参训人次',digits(all.attendances)],['去重人数',digits(all.people)],['已填成本（元）',money(all.cost)]])+
    note(`上半年台账只提供人次，缺名单时不推算去重人数。下半年按已完成场次的到场签到去重。${all.missing?`当前有 ${all.missing} 条记录成本未填齐。`:'成本已填齐。'}`)+
    grid(['月份','俱乐部','次数','课时','参训人次','去重人数','成本（元）','来源'],[...lines.values()].sort((a,b)=>a[0].month-b[0].month).map(group=>{
      const t=totals(group),first=group[0]
      return [first.month+' 月',club(first.club_id),t.sessions,t.hours,t.attendances,digits(t.people),showCost(t),
        first.source_row?`训练次数统计 · 第 ${first.source_row} 行`:source('演示数据')]
    }))
}

const pages={people:profiles,certs:certificates,history:teaching,assessment,pay:bills,list,stats:trainingStats,schedule,apply:schedule,requests,
  person:detail,detail:sessionDetail,editing:editProfile,upload}
function toMoney(value){
  if(value==null||value==='')return null
  if(!/^\d+(?:\.\d{1,2})?$/.test(value))throw Error('请填写非负金额，最多保留两位小数')
  const [yuan,fraction='']=value.split('.')
  return Number(yuan)*100+Number(fraction.padEnd(2,'0'))
}
function amounts(fields) {
  return Object.fromEntries(Object.keys(feeLabels).map(k=>[k,toMoney(fields[k])]))
}
async function sampleImage(file){
  if(!file||file.size>8*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('请选择 8 MB 以内的虚构图片样本')
  const bitmap=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  const factor=Math.min(1,1200/Math.max(bitmap.width,bitmap.height))
  canvas.width=bitmap.width*factor
  canvas.height=bitmap.height*factor
  const g=canvas.getContext('2d')
  g.fillStyle='#fff'
  g.fillRect(0,0,canvas.width,canvas.height)
  g.drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  const image=canvas.toDataURL('image/jpeg',.77)
  if(image.length>900000)throw Error('压缩后仍过大，请选择更小的演示样本')
  return image
}
export function openTraining(ctx,section,focusSession){
  const staff=ctx.role===admin
  const manager=staff||ctx.role===lead
  const coachLibrary=section==='coaches'&&staff
  const readOnly=ctx.official
  const choices=coachLibrary?(readOnly?['people','certs','history']:['people','certs','history','assessment','pay']):
    readOnly?['stats']:staff?['list','stats','requests','schedule']:manager?['apply','requests','list']:['list']
  const initial=readOnly?choices[0]:section==='sessions'?'list':
    section==='trainingReview'&&staff?'requests':choices[0]
  const ui={tab:initial,person:null,month:'',day:'',club:'',id:null,requestId:null}
  const dialog=document.createElement('dialog')
  dialog.className='tr-panel'
  const title=staff?sections[section]:manager?(section==='sessions'?'训练场次':'训练申请'):'我的训练'
  dialog.setAttribute('aria-label',title)
  document.body.append(dialog)
  bindRoster(dialog,{...ctx,refresh:async()=>{
    ctx.data=await ctx.fresh()
    show()
    await ctx.refresh()
  }})
  const q=selector=>dialog.querySelector(selector)
  let busy=false,redirecting=false
  const stack=[]
  function show(message='',draft=null){
    const h=view(ctx,ui)
    h.draft=draft
    const wide=section==='trainingReview'||section==='trainingApply'||(section==='sessions'&&manager)||ui.tab==='apply'||ui.tab==='schedule'
    dialog.classList.toggle('tr-application',wide)
    const tabTitle=t=>t==='requests'?(staff?'训练审批':'我的申请'):tabs[t]
    dialog.innerHTML=`<div class="tr-head">${wide?next('close',staff?'‹ 返回年度看板':'‹ 返回工作台','','tr-return'):''}<div><small>2026 年 · ${readOnly?'仅台账':'本机演示'}</small><h2>${title}</h2></div>
      <div>${next('refresh','刷新')}${wide?'':next('close','×','aria-label="关闭"','tr-x')}</div></div>
      <nav>${stack.length?next('back','‹ 返回')+`<b>${tabs[ui.tab]}</b>`:
        choices.map(t=>next('tab',tabTitle(t),`data-tab="${t}"`,t===ui.tab?'tr-active':'')).join('')}</nav>
      <div class="tr-result" role="status" ${message?'':'hidden'}>${ctx.esc(message)}</div>
      <div class="tr-body">${pages[ui.tab](h)}
        ${readOnly?note('仅台账模式下只显示导入记录。管理演示数据请切回「含演示数据」。'):''}
        <p hidden class="tr-empty" data-empty>没有匹配的记录</p>
      </div>`
    bindBooking(h)
    if(ui.query&&q('[data-tr-search]')){
      q('[data-tr-search]').value=ui.query
      filter(ui.query)
    }
    if(ui.scroll)q('.tr-body').scrollTop=ui.scroll
  }
  function bindBooking(h){
    const form=q('.tr-plan')
    if(!form)return
    const initial=h.draft||h.requests.find(r=>r.id===ui.requestId)||{}
    if(!h.staff)form.addEventListener('input',({target})=>{
      if(target.name==='eventId')q('[data-teaching]').innerHTML=linkedTeaching(h,target.value)
      if(target.name==='useCoach'&&q('[data-linked-course]'))q('[data-linked-course]').hidden=target.value!=='true'
    })
    if(h.draft&&h.staff)for(const key of Object.keys(feeLabels))form.elements.namedItem(key).value=initial[key]
    mountBooking(form,ctx,{venueId:initial.venueId||'',slot:initial.slot||''})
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
      show('场次已刷新，已保留填写内容',Object.fromEntries(new FormData(form)))
      return
    }
    if(!choices.includes(ui.tab)){
      stack.length=0
      Object.assign(ui,{tab:initial,requestId:null,query:'',scroll:0})
    }
    show('已刷新')
  }
  function filter(value){
    ui.query=value
    let matches=0
    for(const row of dialog.querySelectorAll('[data-tr-row]')){
      const selected=row.textContent.toLowerCase().includes(value.trim().toLowerCase())
      row.hidden=!selected
      if(selected)matches++
    }
    q('[data-empty]').hidden=matches>0
  }
  function go(tab,params={},nested=true){
    if(nested)stack.push({...ui,scroll:q('.tr-body').scrollTop})
    else stack.length=0
    Object.assign(ui,{tab,person:null,requestId:null,query:'',scroll:0},params)
    show()
  }
  function message(text){
    const box=q('.tr-result')
    box.textContent=text
    box.hidden=false
    box.classList.add('tr-error')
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
    show(notice)
  }
  async function coachProof(action,sessionId){
    const h=view(ctx,ui)
    const t=h.sessions.find(r=>r.id===sessionId)
    if(!t||!manager)throw Error('未找到本场训练，请刷新')
    if(action==='viewProof')return viewCoachProof(ctx,{kind:'training',id:t.id,title:t.title})
    if(ctx.role!==lead)throw Error('请由负责人完成本场训练')
    const attach=action==='attachProof'
    async function finish(coachProof){
      await ctx.act('training.'+action,{sessionId,...(coachProof?{coachProof}:{})})
      // 已提交成功，读取失败时不引导重复提交。保留详情内尚未保存的费用。
      const costForm=q('[data-form=cost]')
      const costs=costForm&&new FormData(costForm)
      try{await fresh()}catch{
        message('提交成功。暂时无法获取最新记录，请刷新查看。')
        return
      }
      ui.scroll=q('.tr-body').scrollTop
      show(attach?'凭证已补传，原课时与费用保持不变':t.coachId?'训练已完成，计入教练授课 '+t.hours+' 课时':
        t.teachingUnit?'训练已完成，已保存单位授课凭证':'训练已完成')
      if(costs)for(const [key,value] of costs)q('[data-form=cost]').elements.namedItem(key).value=value
    }
    if(!t.coachId&&!t.teachingUnit){
      if(attach||t.completed)throw Error('请确认场次状态')
      if(window.confirm(`确认结束「${t.title}」？\n${t.date} ${t.slot}，已签到 ${t.attendances} 人。结束后将停止签到。`))await finish()
      return
    }
    const expectedName=t.coachName||byCoach(h,t.coachId)?.name
    if(t.coachId&&!expectedName)throw Error('未找到排课教练，请刷新后核对场次')
    await requestCoachProof(ctx,{
      title:t.title,when:[t.date+' '+t.slot,t.teachingUnit].filter(Boolean).join(' · '),
      ...(t.coachId?{expectedName}:{}),
      submitLabel:attach?'补传教练凭证':'结束训练并提交凭证',
      onSubmit:finish
    })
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
    document.removeEventListener('yl-revision',syncMemberList)
    dialog.remove()
    if(!redirecting)ctx.refresh().catch(e=>ctx.toast(e.message))
  })
  dialog.addEventListener('input',e=>{
    if(e.target.name&&e.target.closest('.tr-plan'))q('.tr-result').hidden=true
    if(e.target.matches('[data-tr-search]'))filter(e.target.value)
  })
  dialog.addEventListener('change',e=>{
    const input=e.target
    if(input.matches('[data-filter-month],[data-filter-club],[data-filter-day]')){
      ui[input.hasAttribute('data-filter-day')?'day':input.hasAttribute('data-filter-month')?'month':'club']=input.value
      ui.scroll=0
      show()
    }
    if(input.name==='coachId')q('[data-choice=course]').outerHTML=courseChoice(view(ctx,ui),input.value)
    if(input.name==='kind')q('[data-targets]').hidden=input.value==='外聘'
  })
  dialog.addEventListener('click',async e=>{
    if(busy)return
    if(e.target===dialog){
      const box=dialog.getBoundingClientRect()
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close()
      return
    }
    const button=e.target.closest('[data-tr]')
    if(!button)return
    const {tr,person,period,ids,tab}=button.dataset
    const sessionId=Number(button.dataset.id)
    switch(tr){
      case 'close':dialog.close();break
      case 'refresh':task(refreshPage);break
      case 'allDays':ui.day='';ui.scroll=0;show();break
      case 'cancel':task(()=>cancelSession(sessionId));break
      case 'back':Object.assign(ui,stack.pop());show();break
      case 'tab':if(tab!==ui.tab||!q('.tr-plan'))go(tab,{},false);break
      case 'new':go('editing');break
      case 'editing':case 'person':go(tr,{person});break
      case 'detail':go('detail',{id:sessionId});break
      case 'upload':go('upload',{person:ui.person});break
      case 'use':go('schedule',{person});break
      case 'estimate':q('[name=instructionFee]').value=Number(button.dataset.fee)/100;break
      case 'image':task(async()=>{
        const {image}=await ctx.act('viewCertificate',{id:Number(button.dataset.image)})
        const viewer=document.createElement('dialog')
        viewer.className='tr-viewer'
        const file=document.createElement('img')
        file.src=image
        file.alt='虚构演示证书'
        const close=document.createElement('button')
        close.className='tr-btn'
        close.textContent='关闭预览'
        close.addEventListener('click',()=>viewer.close())
        viewer.addEventListener('close',()=>viewer.remove())
        viewer.append(file,close)
        document.body.append(viewer)
        viewer.showModal()
      });break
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
        redirecting=true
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
      case 'confirm':
        if(button.dataset.checked!=='true'){
          button.dataset.checked='true'
          button.textContent='确认锁定本月核算单'
        }else task(()=>save('training.confirm',{person,period,lineIds:ids},'本月核算单已确认，未触发支付'))
        break
    }
  })
  dialog.addEventListener('submit',e=>{
    e.preventDefault()
    const form=e.target
    const values=Object.fromEntries(new FormData(form))
    if(form.matches('.tr-plan')){
      if(!staff&&values.eventId&&!approvedEvents(ctx).some(event=>String(event.id)===values.eventId)){
        message('请重新选择对应活动或日常活动。')
        q('[data-choice=eventId]').scrollIntoView({block:'center'})
        return
      }
      if(staff&&(!values.clubId||!values.coachId||!values.course)){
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
        case 'profile':
          await save('training.profile',{...values,id:ui.person,rate:toMoney(values.rate),
            courses:values.courses.split(/[、，,]/).map(s=>s.trim()).filter(Boolean),
            targetSessions:number(values.targetSessions),targetHours:number(values.targetHours)},
          '教练档案已保存',result=>{
            if(stack.at(-1)?.tab==='person')stack.pop()
            Object.assign(ui,{tab:'person',person:result.id,scroll:0})
          })
          break
        case 'certificate':
          await save('training.certificate',{id:ui.person,name:values.name,issued:values.issued,issuer:values.issuer,
            image:await sampleImage(values.photo)},'虚构证书样本已保存',()=>Object.assign(ui,stack.pop()))
          break
        case 'cost':await save('training.cost',{sessionId:ui.id,...amounts(values)},'本场费用已保存');break
        case 'apply':{
          const existing=ctx.data.trainingHub.requests.find(r=>r.id===ui.requestId)
          const {title,clubId,eventId,venueId,slot,date,course}=values
          const useCoach=values.useCoach==='true'
          await save('training.apply',{title,clubId,eventId,useCoach,...(useCoach&&course?{course}:{}),
            venueId,slot,date,hours:number(values.hours),weeks:number(values.weeks),
            requestId:ui.requestId,version:existing?.version},'训练申请已提交，等待管理员审批',()=>{
              stack.length=0
              Object.assign(ui,{tab:'requests',club:'',month:'',requestId:null,scroll:0,query:''})
            })
          break
        }
        case 'schedule':
          await save('training.schedule',{...values,...amounts(values),hours:number(values.hours),weeks:number(values.weeks),notify:!!values.notify},
            `已保存 ${values.weeks} 场训练${values.notify?'，并发送模拟站内通知':''}`,()=>{
              if(!coachLibrary)stack.length=0
              Object.assign(ui,{tab:'list',club:values.clubId,month:'',scroll:0,query:''})
            })
          break
      }
    })
  })
  show()
  dialog.showModal()
  if(!manager&&Number.isSafeInteger(focusSession)){
    const target=q(`[data-session-id="${focusSession}"]`)
    if(target){
      target.tabIndex=-1
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'center'})
    }
  }
}
