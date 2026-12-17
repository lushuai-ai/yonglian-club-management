import {viewCoachProof} from './coach-proof.js'

// Only explicit tuition categories qualify. A general labour subsidy may cover other work.
const feeItem=line=>/^(?:(?:教练|教师|老师|培训)?(?:课时费|授课费|讲课费|指导费)|教练费|教练指导)$/.test(line.category.replace(/\s/g,''))
const total=lines=>lines.some(l=>l.fee==null)?null:lines.reduce((n,l)=>n+l.fee,0)
const coachName=(hub,id)=>hub.coaches.find(c=>c.id===id)?.name||id
const proof=t=>t?.coachProof?`<button type="button" class="yd-textbtn" data-fee-proof="${t.id}">查看打卡照片</button>`:'历史未上传'

export function showFeeProof(ctx,id){
  const t=ctx.data.trainingHub.sessions.find(row=>row.id===Number(id))
  if(t?.coachProof)return viewCoachProof(ctx,{kind:'training',id:t.id,title:t.title})
}

export function monthOptions(hub,period){
  const months=[...new Set(hub.statements.map(b=>b.period))].sort().reverse()
  return `<select data-fee-month aria-label="课时费月份"><option value="">全部月份</option>${months.map(m=>
    `<option value="${m}" ${m===period?'selected':''}>${m}</option>`).join('')}</select>`
}

export function feePanel(vm,{club,period},{table,nothing}){
  const {esc,money,data:{trainingHub:hub}}=vm.ctx
  const sessions=new Map(hub.sessions.map(t=>[t.id,t]))
  const amount=n=>n==null?'未填':'¥'+money(n)
  function activity(l){
    const e=l.eventId&&vm.events.find(e=>e.id===l.eventId&&e.clubId===l.clubId)
    if(!e)return esc(l.eventName||'未关联活动')
    const settle=e.status==='待结算'
    return `${esc(e.name)}<br><button class="yd-textbtn" data-open="${settle?'settle':'event'}" data-id="${esc(e.id)}">${settle?'办理结算':esc(e.status)+' · 查看活动'} ›</button>`
  }
  function action(b,lines){
    if(b.confirmedAt)return '核对时间　'+esc(b.confirmedAt)
    if(lines.length!==b.lines.length)return '该教练本月还在其他俱乐部授课。请选择全部俱乐部后核对整月课时。'
    const pending=hub.sessions.filter(t=>t.coachId===b.person&&t.date.startsWith(b.period)&&!t.completed)
    if(pending.length)return `当月还有 ${pending.length} 场未结课，请先核对 ${esc(pending[0].date)} ${esc(pending[0].title)}。`
    if(b.amount==null)return '缺少签到时费率，暂不能确认。'
    return `<button class="yd-secondary" data-confirm-hours="${esc(b.person)}" data-period="${b.period}">确认本月课时</button>`
  }
  const cards=hub.statements.map(b=>{
    if(period&&b.period!==period)return ''
    const lines=b.lines.filter(l=>!club||l.clubId===club)
    if(!lines.length)return ''
    const hours=lines.reduce((sum,l)=>sum+l.hours,0)
    const rows=lines.map(l=>{
      const t=sessions.get(l.sessionId)
      const source=l.byRole==='M004'?'管理员补录':l.byRole==='M002'?'负责人代签':'教练签到'
      return [esc(l.title)+`<small>${l.date}　${esc(t?.slot||'')}</small>`,
        esc(vm.clubs.find(c=>c.id===l.clubId)?.name||l.clubId),activity(l),source+'<br>'+proof(t),
        l.hours,amount(l.rate),`<b>${amount(l.fee)}</b>`]
    })
    return `<section class="ys-bill">
      <div class="ys-tools"><h3>${esc(coachName(hub,b.person))}　${b.period} <span class="yd-tag ${b.confirmedAt?'yd-ok':'yd-hot'}">${b.confirmedAt?'已核对':'待核对'}</span></h3>
        <div>${lines.length} 场 · ${hours} 课时　<strong>${amount(total(lines))}</strong></div></div>
      ${table(['训练场次','俱乐部','关联活动','签到与凭证','课时','费率（元/课时）','课时费（元）'],rows)}
      <footer>${action(b,lines)}</footer>
    </section>`
  }).join('')
  return `<p class="yd-muted-box">课时费按已结课场次的签到课时和当时费率计算。确认课时会锁定该教练当月排期。实付金额随关联活动结算，只扣一次预算。</p>`+
    (cards||nothing('当前范围暂无已结课的教练签到。'))
}

// An activity may span several months and a coach may teach at several clubs.
// Only the original approved expense inputs contribute to the payment.
export function activityFees(ctx,event){
  const {esc,money,data}=ctx
  const hub=data?.trainingHub
  if(!hub||!event.id)return ''
  const linked=row=>row.eventId===event.id&&row.clubId===event.clubId
  const sessions=hub.sessions.filter(linked)
  const rows=hub.statements.flatMap(b=>b.lines.filter(linked).map(l=>({...l,person:b.person})))
  const items=event.lines.filter(feeItem)
  if(!rows.length&&!items.length)return ''
  if(!rows.length)return '<p class="yd-muted-box">本活动暂无已结课的教练签到，请按批复科目核实课时费。</p>'
  const fee=total(rows)
  const detail=rows.map(l=>{
    const t=sessions.find(t=>t.id===l.sessionId)
    const formula=l.fee==null?'费率未填':`¥${money(l.rate)} = ¥${money(l.fee)}`
    return `<li>${l.date} · ${esc(l.title)} · ${esc(coachName(hub,l.person))}　${l.hours} 课时 × ${formula}　${proof(t)}</li>`
  }).join('')
  const incomplete=sessions.some(t=>t.teachingUnit||t.coachId&&(!t.completed||!t.teacher))
  const quote=items[0]?.quote
  const matched=!quote?.guidance||quote.coachId&&rows.every(l=>l.person===quote.coachId)
  const fill=items.length===1&&!items[0].covered&&fee!=null&&!incomplete&&matched
  const action=fill?`<button type="button" class="yd-secondary" data-fill-fee="${event.lines.indexOf(items[0])}" data-cents="${fee}">填入「${esc(items[0].category)}」实付金额</button>`:
    `<small>${incomplete?'另有单位授课或未完成签到、结课的场次。':''}请按批复科目逐项核实实付金额。</small>`
  return `<div class="ys-fees"><div class="ys-tools"><b>本活动课时费 · ${rows.length} 场　${fee==null?'待核实':'¥'+money(fee)}</b>${action}</div>
    <details><summary>核对签到明细</summary><ul>${detail}</ul></details></div>`
}
