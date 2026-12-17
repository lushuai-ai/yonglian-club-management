import {settlementFields,settlementExtras,bindSettlementFiles} from './event-extra.js'
import {feePanel,monthOptions,activityFees} from './lesson-fees.js'

const clubsOf=e=>e.club_ids||[e.clubId]
const teamNames=(vm,e)=>clubsOf(e).map(id=>vm.clubs.find(c=>c.id===id)?.name||id).join('、')
const dates=e=>e.date||(e.start_date&&e.end_date&&e.start_date!==e.end_date?e.start_date+' 至 '+e.end_date:e.date_raw||e.start_date)
const standalone=e=>e.isSample||e.status==='已归档'

export function settlementPanel(vm,view,helpers){
  const {filter,club='',message,period}=view
  const {segments,facts,nothing,icon}=helpers
  const {official,settlement,clubs,stats,ctx:{money,esc}}=vm
  const account=clubs.find(c=>c.id===club)||stats
  const inClub=e=>!club||clubsOf(e).includes(club)
  const pending=settlement.filter(inClub)
  const settled=vm.settled.filter(inClub)
  const done=filter==='1'
  const controls=`<div class="ys-tools">
    ${segments([['0','待结算 '+pending.length],['1','已结算 '+settled.length],['fees','课时费结算']],'filter',filter)}
    <div class="ys-filters">
    ${filter==='fees'&&!official?monthOptions(vm.ctx.data.trainingHub,period):''}
    <select data-settlement-club aria-label="结算俱乐部"><option value="">全部俱乐部</option>
      ${clubs.map(c=>`<option value="${esc(c.id)}" ${club===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}
    </select></div>
  </div>`
  const header=controls+(message?`<p class="ys-success" role="status">${esc(message)}</p>`:'')
  if(official&&filter==='fees')return controls+nothing('仅台账模式下无法办理结算。请切换到「含演示数据」。')
  if(filter==='fees')return header+feePanel(vm,view,helpers)
  const amounts=[['年度额度',account.limit],['当前预占',account.reserved],['预算内已结算金额',account.spent],['可用余额',account.available]]
  const summary=official?'<p class="yd-muted-box">仅台账模式可查看明细。办理结算请切换到「含演示数据」。</p>':
    facts(amounts.map(([key,n])=>[key,n==null?'未填':'¥'+money(n)]))
  const detail=done||official
  const list=(done?settled:pending).map(e=>`<button class="yd-order ys-entry" data-open="${detail?'event':'settle'}" data-id="${esc(e.id)}">
    <div><b>${esc(e.name)}</b><span class="yd-tag ${done?'yd-ok':'yd-hot'}">${done?'已结算':'待结算'}</span></div>
    <p>${esc(teamNames(vm,e))} · ${esc(dates(e))} · ${esc(e.id)}</p>
    <div><span>${e.isSample?'体验场 · 零费用':e.status==='已归档'?(e.budget==null?'预算未填':'原预算 ¥'+money(e.budget)):'批复 ¥'+money(e.budget)}</span>
      ${done?`<span>已结算 ¥${money(e.actual)}</span>`:standalone(e)?'<span>无预算预占</span>':`<span>${e.lines.length} 项费用</span>`}
      <strong>${detail?'查看明细':'办理结算'} ${icon('right',16)}</strong></div>
  </button>`).join('')
  const empty=done?'暂无已结算活动。':'暂无待结算活动。负责人结束签到或活动到达结束时间后自动列入。'
  const archived=settled.filter(e=>e.status==='已归档')
  const note=done&&archived.length?`<p class="yd-muted-box">已登记台账实付 ¥${money(archived.reduce((n,e)=>n+e.actual,0))}，不扣减年度预算。联合活动按整场统计。</p>`:''
  return header+summary+note+(list||nothing(empty))
}

const yuan=value=>value==null?'':String(value/100)
function cents(raw){
  if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw.trim()))return null
  const [whole,fraction='']=raw.trim().split('.')
  return Number(whole)*100+Number(fraction.padEnd(2,'0'))
}

export function settlementForm(vm,view,{nothing}){
  const {esc,money}=vm.ctx
  const e=vm.settlement.find(r=>r.id===view.id)
  if(!e||vm.official)return nothing('该活动当前无法结算，请返回列表刷新。')
  if(standalone(e)){
    const joint=clubsOf(e).length>1
    return `<div class="yd-intro">${esc(teamNames(vm,e))} · ${esc(dates(e))} · ${esc(e.id)}<h2>${esc(e.name)}</h2></div>
      <form class="ys-form ys-archive"><div>
        <h3>${e.isSample?'体验场结算':'登记活动实付'}</h3>
        <p class="yd-muted-box">${e.isSample?'体验场无预算支出，请确认零费用结算。':
          (e.budget==null?'原预算未填。':'原预算 ¥'+money(e.budget)+'。')+'本活动没有预占单，登记实付不扣减年度预算。'+
          (joint?'联合活动只登记一次，请填写整场实付总额。':'')}</p>
        <label>实付总额（元）<input name="actual" inputmode="decimal" maxlength="11" required
          ${e.isSample?'readonly value="0"':'placeholder="请输入实付总额，无费用填 0"'}></label>
        <label>结算说明<textarea name="note" rows="3" maxlength="1000" placeholder="可填写费用构成及核对依据"></textarea></label>
        <div role="alert" class="yd-danger"></div>
        <button type="submit" class="yd-primary" data-do="settle">确认结算</button>
      </div></form>`
  }
  const club=vm.clubs.find(c=>c.id===e.clubId)
  const bill=view.bill={id:e.id,attachments:[...(e.attachments||[])],award:e.award||'',recap:e.recap||'',
    participants:e.participants??'',performers:e.performers??''}
  const field=(name,label,value,attrs)=>`<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`
  const area=(name,label,value,rows,max,placeholder)=>`<label>${label}<textarea name="${name}" rows="${rows}" maxlength="${max}" placeholder="${placeholder}">${esc(value)}</textarea></label>`
  const lines=e.lines.map((line,i)=>{
    const actual=line.covered?0:line.actual??(e.lines.length===1?e.actual:null)
    const supplier=line.supplier||line.quote?.supplier
    return `<div class="ys-line">
      <div><b>${esc(line.category)}</b>${supplier?`<small>${esc(supplier)}</small>`:''}</div>
      <span>${line.covered?'外部承担':'¥'+money(line.amount)}</span>
      <input data-actual="${i}" aria-label="${esc(line.category)}实付金额（元）" inputmode="decimal" maxlength="11"
        value="${yuan(actual)}" ${line.covered?'readonly':''} placeholder="请输入金额">
    </div>`
  }).join('')
  return `<div class="yd-intro">${esc(e.clubName)} · ${esc(e.date)} · ${esc(e.id)}<h2>${esc(e.name)}</h2></div>
    <div class="ys-form">
      <div>
        <div class="ys-tools"><h3>按科目录入实付金额</h3><button class="yd-secondary" data-fill-budget>按批复金额填入空项</button></div>
        <div class="ys-lines">
          <div class="ys-line"><span>费用科目</span><span>批复金额</span><span>实付金额（元）</span></div>
          ${lines}
        </div>
        ${activityFees(vm.ctx,e)}
        ${area('note','结算说明',e.note||'',2,1000,'实付超过批复金额时，请填写超支原因')}
        ${settlementExtras(bill,field,area)}
      </div>
      <section class="ys-total">
        <h3>${esc(e.clubName)} · 结算预览</h3>
        <dl>
          <div><dt>当前可用余额</dt><dd>¥${money(club.available)}</dd></div>
          <div><dt>本单释放预占</dt><dd>¥${money(e.budget)}</dd></div>
          <div><dt>实付合计</dt><dd data-actual-total></dd></div>
          <div><dt>结算后可用余额</dt><dd data-available></dd></div>
        </dl>
        <p data-delta aria-live="polite"></p>
        <p>确认后直接计入该俱乐部的已结算金额。</p>
        <div role="alert" class="yd-danger"></div>
        <button class="yd-primary" data-do="settle">确认结算</button>
      </section>
    </div>`
}

export function bindSettlement(dialog,vm,view,commit){
  const form=dialog.querySelector('.ys-form')
  if(!form)return
  const {money}=vm.ctx
  const e=vm.settlement.find(r=>r.id===view.id)
  if(!e||vm.official)return
  const club=vm.clubs.find(c=>c.id===e.clubId)
  const {bill}=view
  const q=selector=>form.querySelector(selector)
  const inputs=[...form.querySelectorAll('[data-actual]')]
  const alert=q('[role=alert]')
  const error=(text,field)=>{
    alert.textContent=text
    if(field){
      field.setCustomValidity(text)
      field.reportValidity()
      field.setCustomValidity('')
    }else alert.scrollIntoView({block:'nearest'})
  }
  if(standalone(e)){
    form.onsubmit=async ev=>{
      ev.preventDefault()
      const field=q('[name=actual]'),actual=cents(field.value)
      if(actual==null)return error('请填写非负金额，最多保留两位小数。',field)
      await commit({id:e.id,actual,note:q('[name=note]').value.trim()},error)
    }
    return
  }
  function preview(){
    const actuals=inputs.map(input=>cents(input.value))
    const actual=actuals.includes(null)?null:actuals.reduce((a,b)=>a+b,0)
    const valid=actual!=null&&actual<=9999999999
    const delta=valid?e.budget-actual:null
    q('[data-actual-total]').textContent=valid?'¥'+money(actual):'—'
    q('[data-available]').textContent=valid?'¥'+money(club.available+delta):'—'
    q('[data-delta]').classList.toggle('yd-danger',delta<0)
    q('[data-delta]').textContent=!valid?'请逐项填写实际支付金额，无费用填 0。':
      delta<0?'超出批复 ¥'+money(-delta)+'，请填写超支说明。':delta>0?'余额将回补 ¥'+money(delta)+'。':'实付与批复一致，余额不变。'
    return {actuals,actual}
  }
  form.oninput=()=>{alert.textContent='';preview()}
  const fee=q('[data-fill-fee]')
  if(fee)fee.onclick=()=>{
    const input=inputs[Number(fee.dataset.fillFee)]
    if(input.readOnly)return
    const value=Number(fee.dataset.cents)
    if(input.value.trim()&&cents(input.value)!==value&&!window.confirm('用本活动的签到金额替换已填写的实付金额？'))return
    input.value=yuan(value)
    alert.textContent=''
    preview()
    input.focus()
  }
  q('[data-fill-budget]').onclick=()=>{
    inputs.forEach((el,i)=>{if(!el.readOnly&&!el.value.trim())el.value=yuan(e.lines[i].amount)})
    alert.textContent=''
    preview()
  }
  bindSettlementFiles(form,{...vm.ctx,toast:error},bill)
  q('[data-do=settle]').onclick=async()=>{
    if(bill.loading)return
    const {actuals,actual}=preview()
    const note=q('[name=note]').value.trim()
    if(actual==null)return error('请逐项填写非负金额，最多保留两位小数。',inputs[actuals.indexOf(null)])
    if(actual>9999999999)return error('实付合计超过支持范围。')
    if(actual>e.budget&&!note)return error('请填写超支说明。',q('[name=note]'))
    for(const name of ['participants','performers','award','recap']){
      const input=q('[name='+name+']')
      if(!input.validity.valid){
        input.closest('details').open=true
        return error('请填写有效的参与人数和演员人数。',input)
      }
      bill[name]=input.value
    }
    await commit({id:e.id,actuals,actual,note,...settlementFields(bill)},error)
  }
  preview()
}
