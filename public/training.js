const admin='M004',teacher='M003',member='M001'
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
function view(ctx,ui){
  const {data,role,personId=role,esc,money}=ctx
  const hub=data.trainingHub
  const official=!!ctx.official
  const staff=role===admin
  const manager=staff||role==='M002'
  const clubs=role===member?data.clubs.filter(c=>data.memberships.some(m=>m.person_id===personId&&m.club_id===c.id)):data.clubs
  const requests=!manager||official?[]:hub.requests.filter(r=>staff||r.applicant===role)
  const coaches=official ? hub.coaches.filter(c=>c.source==='台账导入').map(c=>({...c,
    active:false,edited:false,kind:'待确认',courses:[],rate:null,certificates:c.certificates.filter(f=>f.source==='台账导入')})) : hub.coaches
  const sessions=official?[]:hub.sessions.filter(t=>staff||(
    manager?(t.clubId==='C21'||t.applicant===role):t.notified&&(role===teacher?t.coachId===role:t.roster.includes(personId))
  ))
  const statements=official?[]:hub.statements.filter(b=>staff||b.person===role)
  const certs=coaches.flatMap(c=>c.certificates.map(file=>({...file,person:c.id})))
  return {...hub,ui,ctx,role,personId,staff,manager,official,coaches,clubs,certs,statements,sessions,requests,esc,money,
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
      <p>${source(c.edited?'演示数据':c.source)}　${c.certificates.length} 张证书 · ${c.history.length} 条授课</p>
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
function editProfile(h){
  const {esc,ui}=h
  const c=byCoach(h,ui.person)
  const number=(name,value,step='1')=>`<input name="${name}" type="number" min="0" step="${step}" value="${value??''}" placeholder="未设目标">`
  return leading(c?esc(c.name):'新建演示教练')+
    note('仅保存为本机演示资料。课时费以签到当天的费率为准，修改不追溯历史签到。')+
    `<form class="tr-form" data-form="profile">
      ${c?'':field('虚构称呼','<input name="name" placeholder="例如 李教练（演示）" required maxlength="24">',true)}
      ${field('教练类型',`<select name="kind">${option('内部培养','内部培养',c?.kind)}${ui.person===teacher?'':option('外聘','外聘',c?.kind)}</select>`)}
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
  return leading(`${h.year} 年内部教练考核`)+note('按已完成训练中的教师签到核算。两项目标分别计算完成率，未设置或目标为零时不计。')+
    grid(['内部教练','授课场次','教师课时','考核状态','操作'],rows.map(c=>[
      profileLink(h,c.id),percent(c.sessions,c.targetSessions),percent(c.hours,c.targetHours),
      !c.targetSessions||!c.targetHours?'目标未齐':c.sessions>=c.targetSessions&&c.hours>=c.targetHours?badge('已达标'):'进行中',
      next('editing','设置目标',`data-person="${c.id}"`)
    ]))
}
function bills(h){
  const {statements,ui,staff,money,esc}=h
  const rows=statements.filter(r=>!ui.month||Number(r.period.slice(-2))===Number(ui.month))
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
      ${stats([['授课场次',b.lines.length],['教师课时',b.hours],['合计（元）',money(b.amount)]])}
      ${grid(['授课日期','训练场次','签到来源','课时','费率（元）','课时费（元）'],b.lines.map(l=>[
        l.date,esc(l.title),l.byRole===admin?'管理员模拟补录':'教师签到',l.hours,money(l.rate),money(l.fee)
      ]))}
      <div class="tr-actions">${confirmButton(b)}</div>
    </section>`).join('')||empty('此范围暂无已完成的教师签到'))
}

const feeLabels={venueFee:'场地费',instructionFee:'指导费',otherCost:'其他费用'}
function costs(t={}){
  return `<div class="tr-full tr-costs">${Object.entries(feeLabels).map(([k,name])=>field(name+'（元）',
    `<input type="number" name="${k}" step="0.01" min="0" placeholder="未填" value="${t[k]==null?'':t[k]/100}">`)).join('')}</div>`
}
function courseOptions(h,id,selected){
  return byCoach(h,id)?.courses.map(name=>option(h.esc(name),h.esc(name),h.esc(selected))).join('')||''
}
function schedule(h){
  const {esc,clubs,ui,coaches,staff}=h
  const request=h.requests.find(r=>r.id===ui.requestId)
  const eligible=coaches.filter(c=>c.active)
  const initial=request||{}
  const id=initial.coachId||ui.person||teacher
  const {slots,venues}=h.ctx.data.leisure
  const title=staff?'新增训练排期':request?`修改申请 · #${request.id}`:'申请训练场次'
  return leading(title,source('演示数据'))+
    (request?note(`上次退回原因　${esc(initial.note)}`):'')+
    note(staff?'每隔七天安排一场，仅校验本机排期。':'审批通过后自动排课，并向对应俱乐部的会员和教练发送站内通知。')+
    `<form class="tr-form" data-form="${staff?'schedule':'apply'}">
      ${field('俱乐部',`<select name="clubId">${clubs.map(c=>option(c.id,esc(c.name),initial.clubId||ui.club||'C21')).join('')}</select>`)}
      ${field('训练名称',`<input name="title" maxlength="60" required placeholder="例如 周二常规排练" value="${esc(initial.title)}">`)}
      ${field('从教练库选人',`<select name="coachId" required>${eligible.map(c=>option(c.id,`${esc(c.name)} · ${c.kind}`,id)).join('')}</select>`)}
      ${field('可教课程',`<select name="course" required>${courseOptions(h,id,initial.course)}</select>`)}
      ${field('首场日期',`<input required type="date" name="date" min="2026-07-01" max="2026-12-31" value="${esc(initial.date||'2026-12-22')}">`)}
      <div class="tr-pair">
        ${field('连续周数',`<input name="weeks" type="number" min="1" max="12" value="${initial.weeks||1}" required>`)}
        ${field('每场课时',`<input name="hours" type="number" min="0.5" max="24" step="0.5" value="${initial.hours||2}" required>`)}
      </div>
      ${field('训练地点',`<select name="venueId">${venues.map(v=>option(v.id,esc(v.name),initial.venueId)).join('')}</select>`)}
      ${field('训练时段',`<select name="slot">${slots.map(s=>option(s,s,initial.slot||'18:00–19:30')).join('')}</select>`)}
      ${costs(initial)}
      <p class="tr-full tr-sub">每周一场，费用按场填写，三项填齐后计入训练成本。此处只核对本机排期，实际订场请使用场地预约。</p>
      <div class="tr-full tr-actions">
        ${staff?'<label class="tr-check"><input type="checkbox" name="notify" checked> 同时发送每场的模拟站内通知</label>':''}
        ${submit(staff?'保存排期':request?'重新提交训练申请':'提交训练申请')}
      </div>
    </form>`
}
function requests(h){
  const {requests,staff,esc,money,club,person,ui}=h
  const pending=requests.filter(r=>r.status==='待审批').length
  const rows=requests.filter(r=>!ui.club||r.clubId===ui.club)
    .sort((a,b)=>Number(b.status==='待审批')-Number(a.status==='待审批'))
  const select=`<select data-filter-club aria-label="筛选俱乐部">${option('','全部俱乐部',ui.club)}${h.clubs.map(c=>option(c.id,esc(c.name),ui.club)).join('')}</select>`
  const title=staff?`待审批 ${pending} 单`:`我的申请 · ${requests.length} 单`
  const item=r=>{
    const costs=Object.entries(feeLabels).map(([field,label])=>label+' '+(r[field]==null?'未填':`¥${money(r[field])}`))
    const state=r.status==='已通过'?badge('已通过 · 已发布'):source(r.status)
    const applicant=h.ctx.roles[r.applicant]?.name||r.applicant
    const note=r.note?`<p class="tr-opinion">${r.status==='已退回'?'退回原因':'审批意见'}　${esc(r.note)}</p>`:''
    const controls=staff&&r.status==='待审批'?`<div class="tr-decision">
      <input name="note" maxlength="500" aria-label="审批意见" placeholder="审批意见，退回时必填">
      <div class="tr-actions">${next('reject','退回')}${next('approve','通过并发布','','tr-main')}</div>
    </div>`:r.status==='已退回'&&!staff?`<div class="tr-actions">${next('resubmit','修改并重新提交','','tr-accent')}</div>`:''
    return `<article class="tr-box tr-request" data-request="${r.id}" data-version="${r.version}">
      ${leading(esc(r.title),state)}
      <p>${club(r.clubId)} · ${person(r.coachId)} · ${esc(r.course)}</p>
      <p class="tr-date">${esc(r.date)}　${esc(r.slot)}　${esc(r.location)}</p>
      <p>${r.weeks} 场 · 每场 ${r.hours} 课时${r.weeks>1?' · 每周一次，末场 '+esc(r.days.at(-1)):''}</p>
      <p class="tr-request-fees">${costs.join('　')}</p>
      <small>#${r.id}　${esc(applicant)} 申请于 ${esc(r.submittedAt)}</small>
      ${note}${controls}
    </article>`
  }
  return leading(title,select)+
    (rows.length?`<div class="tr-requests">${rows.map(item).join('')}</div>`:empty(ui.club?'此俱乐部暂无训练申请':'暂未提交训练申请'))
}
function actionButtons(h,t){
  if(t.completed)return ''
  if(h.manager)return t.notified?next('complete','完成本场',`data-id="${t.id}"`,'tr-main'):next('notify','发送通知',`data-id="${t.id}"`,'tr-main')
  const coach=h.role===teacher
  if(coach?t.teacher:t.signs.some(r=>r.type==='member'&&r.person===h.personId))return badge('已签到')
  return next('checkin',coach?`教师签到 · ${t.hours} 课时`:'会员签到',`data-id="${t.id}"`,'tr-main')
}
function list(h){
  const {esc,club,person,ui,manager,sessions,money}=h
  const rows=sessions.filter(t=>(!ui.month||Number(t.date.slice(5,7))===Number(ui.month))&&(!ui.club||t.clubId===ui.club))
    .sort((a,b)=>Number(a.completed)-Number(b.completed)||b.id-a.id)
  return leading(`训练场次 · ${rows.length}`,monthFilters(h,h.role!==teacher))+
    note('模拟站内通知只在本机显示。每日签到与教师签到均不计入会员参训人次。')+
    (rows.map(t=>`<section class="tr-box">
      ${leading(esc(t.title),t.completed?badge('已完成'):t.notified?source('已通知'):source('待通知'))}
      <p class="tr-date">${t.date}　${esc(t.slot)} · ${t.hours} 课时</p>
      <p>${club(t.clubId)} · ${esc(t.course)} · ${person(t.coachId)}</p>
      <p>${esc(t.location)}</p>
      ${manager?`<p>会员 ${t.attendances} 人　教师${t.teacher?'已':'未'}签到　成本 ${t.cost==null?'未填':'¥'+money(t.cost)}</p>`:''}
      <div class="tr-actions">
        ${manager?next('detail','签到与成本',`data-id="${t.id}"`):''}
        ${actionButtons(h,t)}
      </div>
    </section>`).join('')||empty('此范围暂无训练场次'))
}
function sessionDetail(h){
  const {sessions,ui,esc,staff,person,money,club}=h
  const t=sessions.find(r=>r.id===ui.id)
  if(!t)return empty('此场次已不存在，请刷新')
  const people=new Map(h.ctx.data.people.map(p=>[p.id,p.name]))
  const name=id=>esc(people.get(id)||id)
  const signed=new Set(t.signs.filter(r=>r.type==='member').map(r=>r.person))
  const eligible=t.roster.filter(id=>!signed.has(id))
  return leading(esc(t.title),t.completed?badge('已完成'):actionButtons(h,t))+
    note(`${t.date} ${esc(t.slot)} · ${esc(t.location)} · ${club(t.clubId)} · ${person(t.coachId)}　${t.notified?'已发送模拟站内通知':'待通知'}`)+
    stats([['会员签到',t.attendances],['教师签到课时',t.teacher?t.hours:'未签到'],['成本（元）',money(t.cost)]])+
    leading('签到明细')+
    grid(['身份','人员','签到时间','来源'],t.signs.map(r=>[r.type==='teacher'?'教师':'会员',
      r.type==='teacher'?person(r.person):name(r.person),esc(r.signedAt||'历史演示'),r.byRole===admin?'管理员模拟补录':'本人签到']))+
    (staff&&t.notified&&!t.completed?`<div class="tr-box">
      <b>管理员模拟补录</b>
      <p>用于其他演示名单，记录补录来源。本人已签到时不重复计算。</p>
      <div class="tr-actions">
        ${!t.teacher?next('record','补录教师签到',`data-type="teacher" data-person="${t.coachId}" data-id="${t.id}"`):''}
        ${eligible.length?`<select data-roster aria-label="选择补录会员">${eligible.map(id=>option(esc(id),name(id))).join('')}</select>`+
          next('record','补录会员签到',`data-type="member" data-id="${t.id}"`):''}
      </div>
    </div>`:'')+
    leading('本场成本')+note('三项填齐后计入统计，无费用请填 0。指导费单列，确认月结不会重复计入训练成本。')+
    `<form class="tr-form" data-form="cost">
      ${costs(t)}
      <div class="tr-full tr-actions">
        ${t.instructionEstimate!=null?next('estimate',`按教师签到填入指导费 ¥${money(t.instructionEstimate)}`,`data-fee="${t.instructionEstimate}"`):''}
        ${submit('保存成本')}
      </div>
    </form>`
}
function totals(rows){
  return {sessions:sum(rows,'sessions'),hours:sum(rows,'hours'),attendances:sum(rows,'attendances'),
    people:rows.some(r=>!r.memberIds)?null:new Set(rows.flatMap(r=>r.memberIds)).size,
    cost:rows.some(r=>r.cost!=null)?sum(rows,'cost'):null,missing:rows.filter(r=>r.cost==null).length}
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
    note(`上半年台账只提供人次，缺名单时不推算去重人数。下半年按已完成场次的会员签到去重。${all.missing?`当前有 ${all.missing} 条记录成本未填齐。`:'成本已填齐。'}`)+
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
export function openTraining(ctx,section){
  const staff=ctx.role===admin
  const manager=staff||ctx.role==='M002'
  const coachLibrary=section==='coaches'&&staff
  const readOnly=ctx.official
  const choices=coachLibrary?(readOnly?['people','certs','history']:['people','certs','history','assessment','pay']):
    readOnly?['stats']:manager?['list','stats','requests',staff?'schedule':'apply']:ctx.role===teacher?['list','pay']:['list']
  const initial=readOnly?choices[0]:section==='trainingApply'&&ctx.role==='M002'?'apply':
    section==='trainingReview'&&staff?'requests':choices[0]
  const ui={tab:initial,person:null,month:'',club:'',id:null,requestId:null}
  const dialog=document.createElement('dialog')
  dialog.className='tr-panel'+(section==='trainingReview'||section==='trainingApply'?' tr-application':'')
  dialog.setAttribute('aria-label',manager?sections[section]:'我的训练')
  document.body.append(dialog)
  const q=selector=>dialog.querySelector(selector)
  let busy=false,redirecting=false
  const stack=[]
  function show(message=''){
    const h=view(ctx,ui)
    const title=manager?sections[section]:'我的训练'
    const wide=dialog.classList.contains('tr-application')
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
    if(ui.query&&q('[data-tr-search]')){
      q('[data-tr-search]').value=ui.query
      filter(ui.query)
    }
    if(ui.scroll)q('.tr-body').scrollTop=ui.scroll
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
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault()})
  dialog.addEventListener('close',()=>{
    dialog.remove()
    if(!redirecting)ctx.refresh().catch(e=>ctx.toast(e.message))
  })
  dialog.addEventListener('input',e=>{
    if(e.target.matches('[data-tr-search]'))filter(e.target.value)
  })
  dialog.addEventListener('change',e=>{
    const input=e.target
    if(input.matches('[data-filter-month],[data-filter-club]')){
      ui[input.hasAttribute('data-filter-month')?'month':'club']=input.value
      ui.scroll=0
      show()
    }
    if(input.name==='coachId')q('[name=course]').innerHTML=courseOptions(view(ctx,ui),input.value)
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
    const {tr,person,type,period,ids,tab}=button.dataset
    const sessionId=Number(button.dataset.id)
    switch(tr){
      case 'close':dialog.close();break
      case 'refresh':task(async()=>{await fresh();if(!choices.includes(ui.tab)){stack.length=0;Object.assign(ui,{tab:initial,requestId:null,query:'',scroll:0})}show('已刷新')});break
      case 'back':Object.assign(ui,stack.pop());show();break
      case 'tab':go(tab,{},false);break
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
      case 'notify':case 'complete':case 'checkin':
        if(tr==='checkin'&&ctx.role===member){
          redirecting=true
          dialog.close()
          try{await ctx.openAttendance('training',sessionId)}
          catch(e){ctx.toast(e.message)}
          break
        }
        task(()=>save(tr==='checkin'?tr:'training.'+tr,{sessionId},
          {notify:'已发送本机模拟站内通知',complete:'训练已完成，年度统计已更新',checkin:'签到已记录'}[tr]))
        break
      case 'record':
        task(()=>save('training.record',{sessionId,type,person:person||q('[data-roster]').value},'已登记管理员模拟补录'))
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
          await save('training.apply',{...values,...amounts(values),hours:number(values.hours),weeks:number(values.weeks),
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
}
