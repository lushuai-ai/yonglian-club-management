// Prices and subtotals are integer fen on the wire. Keep editable strings while typing.
const presets=[
  ['报名费','人'],['保险费','人'],['补给费','批'],['交通费','趟'],['住宿费','间夜'],['餐饮费','人次'],
  ['体检费','人'],['活动物资','批'],['安保费','人/天'],['保洁费','次'],['人员补贴','人/天'],['不可预估','项'],
  ['教练指导','课时']
]
const aliases=[
  /报名|参赛费/,/保险|投保|意外险/,/补给|补给品|饮用水|矿泉水|能量棒/,/交通|包车|用车|客运|高铁|大巴|车票/,
  /住宿|酒店|宾馆|客房/,/餐饮|午餐|晚餐|用餐|餐费|盒饭|工作餐/,/体检|健康检查/,
  /物资|器材|装备|队服|服装|拔河服|拔河鞋|运动服|演出服|球衣|球鞋|奖品|奖牌/,
  /安保|保安|秩序维护/,/保洁|清洁|清扫/,/补贴|劳务费|人员补助|志愿者补助/,/不可预估|预备费/,
  /教练指导|课时费|授课费|讲课费|教练费|指导费/
]
const clean=s=>String(s||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase()
const guidance=name=>clean(name)==='教练指导'
const family=s=>aliases.findIndex(re=>re.test(s))
const blank=(category='',unit='')=>({category,unit,quantity:'1',value:'',remark:'',supplier:'',covered:false})
const unused=l=>!l.category&&!l.unit&&!l.value&&!l.supplier&&!l.remark&&!l.covered&&l.quantity==='1'
function draftLines(rows,prices=[]){
  if(!rows?.length)return [blank()]
  return rows.map(l=>{
    const quote=l.quote||prices.find(p=>p.id===l.priceId)
    if(l.covered)return {...blank(l.category,l.unit||''),quantity:String(l.quantityExpression||l.quantity||''),covered:true,remark:l.remark||''}
    const count=l.quantity||1
    // Legacy records can have a negotiated line total that differs from the quote.
    const price=l.unitPrice??l.price??(l.amount%count===0?l.amount/count:l.amount)
    const lump=l.amount!=null&&l.unitPrice==null&&l.price==null&&l.amount%count!==0
    return {...blank(l.category,lump?'项':l.unit||quote?.unit||(guidance(l.category)?'课时':'项')),
      quantity:lump?'1':String(l.quantityExpression||count),
      supplier:l.supplier||quote?.supplier||'',supplierId:l.supplierId??quote?.supplierId,priceId:quote?.id,remark:l.remark||'',
      freeGuidance:quote?.guidance===true&&quote.price===0,value:price==null?'':String(price/100)}
  })
}

function countOf(raw){
  const expression=raw.trim().replace(/\s/g,'').replace(/[xX*×＊]/g,'×').replace(/(人|天|次|件|间|晚|趟|课时)(?=×|$)/g,'')
  if(!/^\d+(?:\.\d{1,3})?(?:×\d+(?:\.\d{1,3})?)*$/.test(expression))return null
  const count=expression.split('×').reduce((n,v)=>n*Number(v),1)
  const scaled=Math.round(count*1000)
  if(scaled<=0||scaled>1e9||Math.abs(count*1000-scaled)>1e-6)return null
  return {quantity:scaled/1000,quantityExpression:expression.includes('×')?expression:undefined}
}

function calculate(l,cents){
  const count=countOf(l.quantity)
  const unitPrice=l.covered?0:cents(l.value)
  const free=guidance(l.category)&&l.freeGuidance&&l.priceId&&unitPrice===0&&l.value.trim()!==''
  if(!count&&(!l.covered||l.quantity.trim()))return {error:'数量须为正数，最多三位小数，支持 2×4 这样的写法',field:'quantity'}
  if(!l.covered&&!l.unit.trim())return {error:'请填写计价单位',field:'unit'}
  if(!l.covered&&!free&&!unitPrice)return {error:'请填写单价，金额须为正数且最多两位小数',field:'value'}
  const amount=l.covered?0:Math.round(unitPrice*Math.round(count.quantity*1000)/1000)
  if(!l.covered&&!free&&(!amount||amount>9999999999))return {error:'请核对数量和单价，小计应在 0.01 至 99,999,999.99 元之间',field:'value'}
  return {...count,unitPrice,amount}
}
function budgetPayload(lines,cents){
  const rows=[]
  for(const [i,l] of lines.entries()){
    if(unused(l))continue
    const cost=calculate(l,cents)
    if(!l.category.trim())return {i,error:'请填写费用名称',field:'category'}
    if(cost.error)return {i,...cost}
    if(l.covered&&!l.remark.trim())return {i,error:'请在备注中填写承担费用的单位',field:'remark'}
    rows.push({...cost,category:guidance(l.category)?'教练指导':l.category.trim(),unit:l.unit.trim(),remark:l.remark.trim(),
      supplier:l.covered?'':l.supplier.trim(),supplierId:l.covered?undefined:l.supplierId,
      priceId:l.covered?undefined:l.priceId,covered:l.covered})
  }
  return rows.length?{rows}:{error:'请先选择预算科目，或添加一项自定义费用'}
}
function budgetTotal(lines,cents,money,available){
  const values=lines.filter(l=>!unused(l)).map(l=>calculate(l,cents))
  const sum=values.reduce((n,v)=>n+(v.amount||0),0)
  const remaining=available-sum
  const missing=values.filter(v=>v.error).length
  const label=!values.length?'请选择预算科目':remaining<0?'超出 ¥'+money(-remaining):
    missing?`${missing} 项待补全，暂未计入`:'提交后可用 ¥'+money(remaining)
  return `<div>${missing?'已填小计':'预算合计'} <b>¥${money(sum)}</b></div><small class="${remaining<0?'yl-over':''}">${label}</small>`
}

// A guidance quote can be pending or free. A pending rate must be estimated before submission.
const priced=p=>clean(p?.supplier)&&clean(p.unit)&&Number.isSafeInteger(p.price)&&p.price>0
const guidanceQuote=p=>p?.guidance===true&&p.active!==false&&p.id&&p.supplierId&&clean(p.supplier)&&
  (p.price==null||Number.isSafeInteger(p.price)&&p.price>=0)
const quoteUnit=p=>p.unit||(p.guidance?'课时':'')
// Match service names, not incidental words in descriptions or supplier names.
function recommend(prices,name,unit){
  const key=clean(name)
  if(!key)return []
  if(guidance(key))return prices.filter(guidanceQuote)
  const group=family(key)
  return prices.map(p=>{
    const project=clean(p.project)
    if(!project||!priced(p))return null
    const exact=project===key
    const contains=Math.min(project.length,key.length)>=2&&(project.includes(key)||key.includes(project))
    const category=group>=0&&group===family(project)&&(key==='课时费'||[key,key+'费'].includes(presets[group][0]))
    if(!exact&&!contains&&!category)return null
    const score=(exact?6:contains?4:2)+(p.unit===unit?3:0)-(p.tag==='样表参考'?1:0)
    return {p,score}
  }).filter(Boolean).sort((a,b)=>b.score-a.score).map(r=>r.p)
}
function quoteText(p,money){
  return [p.supplier,'¥'+money(p.price)+'/'+quoteUnit(p),p.tag==='样表参考'&&p.tag].filter(Boolean).join(' · ')
}
function offer(l,{data,esc,money}){
  if(!clean(l.category))return '<span>按费用名称匹配报价</span>'
  const matches=lookupRows(data,l,'')
  const selected=matches.find(p=>p.id===l.priceId)
  if(l.supplierId&&!data.suppliers?.some(s=>s.id===l.supplierId&&s.active!==false&&s.name===l.supplier&&(!guidance(l.category)||s.guidance)))
    return `<button type="button" data-pb-lookup class="pb-stale">${esc(l.supplier)} · 档案已变更，请重新选择</button>`
  if(l.priceId&&!selected)return '<button type="button" data-pb-lookup class="pb-stale">原报价不再适用，请重新选择</button>'
  if(l.supplier&&!selected)return `<span>已填 · ${esc(l.supplier)}</span>`
  if(guidance(l.category)){
    if(!selected)return matches.length?'<button type="button" data-pb-lookup>从供应商库选择指导人员</button>':'<span>暂无指导人员，可手填预估单价</span>'
    if(selected.price==null)return `<span>已选 · ${esc(selected.supplier)}${l.value?'':' · 请填写预估单价'}</span>`
  }
  const best=selected||matches[0]
  if(!best)return '<span>暂无匹配报价，可手填</span>'
  const desc=quoteText(best,money)
  if(!selected&&((l.unit&&best.unit&&best.unit!==l.unit)||best.tag==='样表参考'&&best.project!==l.category)){
    return `<button type="button" data-pb-lookup>查看推荐 · ${esc(best.project)} · ${esc(desc)}${matches.length>1?' 等 '+matches.length+' 项':''}</button>`
  }
  const current=selected&&l.value.trim()&&best.price===Math.round(Number(l.value)*100)&&quoteUnit(best)===l.unit
  const label=current?'已选':selected?'恢复':'推荐'
  return `<button type="button" data-pb-offer="${esc(best.id)}" title="${esc([best.project,best.detail].filter(Boolean).join(' · '))}"${current?' disabled':''}>${label} · ${esc(desc)}</button>`
}

function subtotal(l,ctx,cents){
  if(l.covered)return '不计入'
  const v=calculate(l,cents)
  if(v.error)return '—'
  return '¥'+ctx.money(v.amount)+(v.quantityExpression?`<small>共 ${v.quantity} ${ctx.esc(l.unit)}</small>`:'')
}
function lookupButton(l,i){
  const coach=guidance(l.category)
  return `<button type="button" data-pb-lookup ${l.covered?'disabled':''} aria-haspopup="dialog" aria-label="${coach?'选择教练':'选择供应商报价'} ${i+1}">${coach?'选教练':'选报价'}</button>`
}
function budgetRow(l,i,ctx,cents){
  const {esc}=ctx
  const input=(key,title,placeholder,max,extra='')=>`<input name="${key}" value="${esc(key==='value'&&l.covered?'':l[key])}" aria-label="${title} ${i+1}" placeholder="${placeholder}" maxlength="${max}" autocomplete="off" ${extra}>`
  return `<div class="pb-row" data-line="${i}">
    <div class="pb-item"><span class="pb-label">费用名称</span>
      ${input('category','费用名称','填写费用名称',60)}
      <label class="pb-covered"><input type="checkbox" name="covered" ${l.covered?'checked':''}>外部承担</label></div>
    <div class="pb-qty"><span class="pb-label">数量</span>${input('quantity','数量','如 2×4',48)}</div>
    <div class="pb-unit"><span class="pb-label">单位</span>${input('unit','单位','人/天',12)}</div>
    <div class="pb-price"><span class="pb-label">单价（元）</span>
      <div class="pb-in">${input('value','单价',l.covered?'—':'待询价',11,`inputmode="decimal" ${l.covered?'disabled':''}`)}
      ${lookupButton(l,i)}</div>
      <div class="pb-offer" ${l.covered?'hidden':''}>${offer(l,ctx)}</div>
    </div>
    <div class="pb-amount"><span class="pb-label">小计（元）</span><output>${subtotal(l,ctx,cents)}</output></div>
    <div class="pb-remark"><span class="pb-label">备注</span>
      <textarea rows="2" name="remark" maxlength="500" aria-label="备注 ${i+1}" placeholder="${l.covered?'填写承担单位':'用途、规格等'}">${esc(l.remark)}</textarea></div>
    <button type="button" data-pb-remove aria-label="移除费用 ${i+1}">×</button>
  </div>`
}
function budgetEditor(ctx,draft,cents,available){
  const {money}=ctx
  return `<section id="yl-budget" class="yl-card">
    <div class="pb-head"><h2>预算明细</h2><span>本队可用余额 <b>¥${money(available)}</b></span></div>
    <div class="pb-presets">${presets.map(([name],i)=>`<button type="button" data-pb-add="${i}"><span>＋</span>${name}</button>`).join('')}
      <button type="button" data-pb-add="custom"><span>＋</span>自定义费用</button></div>
    <p class="yl-note">点击科目添加明细，同一科目可以添加多次。数量可填 2×4，表示 2 人共 4 天。</p>
    <div class="pb-headings" aria-hidden="true"><span>费用名称</span><span>数量</span><span>单位</span><span>单价（元）</span><span>小计（元）</span><span>备注</span></div>
    <div data-pb-lines>${draft.lines.map((l,i)=>budgetRow(l,i,ctx,cents)).join('')}</div>
    <div class="pb-footer"><span class="yl-note">外部承担的费用不计入本队预算</span></div>
    <p class="yl-error" role="alert" hidden></p>
  </section>`
}
function selectQuote(line,choice){
  if(guidance(clean(line.category)||choice?.project)){
    if(!guidanceQuote(choice))return false
  }else{
    if(!priced(choice))return false
    if(choice.id&&clean(line.category)&&!recommend([choice],line.category,line.unit).length)return false
  }
  if(choice.project&&(!clean(line.category)||line.category==='活动物资'&&family(choice.project)===family(line.category)))line.category=choice.project
  Object.assign(line,{supplier:choice.supplier,supplierId:choice.supplierId,priceId:choice.id,
    freeGuidance:choice.guidance===true&&choice.price===0,unit:quoteUnit(choice),value:choice.price==null?'':String(choice.price/100)})
  return true
}

function lookupRows(data,line,query){
  // A blank custom line takes its category from the selected project. Search can
  // narrow the current category but never bring another service into it.
  let rows=clean(line.category)?recommend(data.prices,line.category,line.unit):
    data.prices.filter(p=>priced(p)&&clean(p.project)&&(!guidance(p.project)||guidanceQuote(p)))
  if(guidance(line.category)){
    const active=new Set((data.suppliers||[]).filter(s=>s.guidance===true&&s.active!==false).map(s=>s.id))
    rows=rows.filter(p=>active.has(p.supplierId))
  }
  const term=clean(query)
  return term?rows.filter(p=>[p.supplier,p.project,p.detail].some(v=>clean(v).includes(term))):rows
}

async function lookup(ctx,line,apply,cents){
  const {esc,money,data}=ctx
  const coach=guidance(line.category)
  const dialog=document.createElement('dialog')
  dialog.className='pb-dialog'
  dialog.setAttribute('aria-labelledby','pb-dialog-title')
  dialog.innerHTML=`<header><h2 id="pb-dialog-title">${esc(line.category.trim()||'自定义费用')} · ${coach?'选择教练':'选择供应商报价'}</h2>
    <button type="button" aria-label="关闭" data-close>×</button></header>
    <div class="pb-tools"><input type="search" placeholder="${coach?'搜索教练或指导项目':'搜索供应商或服务项目'}" aria-label="${coach?'搜索教练':'搜索供应商报价'}">
      ${coach?'<p>仅列出带「指导」标签的供应商。待询价时，选好教练后请填写预估单价。</p>':''}
      <p role="status"></p></div>
    <div class="pb-options"><p>正在加载报价…</p></div>
    ${coach?'':`<details class="pb-manual"><summary>手填供应商和单价</summary>
      <form>
        ${clean(line.category)?'':'<label class="pb-manual-project">费用名称<input name="project" maxlength="60" required></label>'}
        <label>供应商<input name="supplier" required maxlength="80" placeholder="供应商名称" value="${esc(line.priceId?'':line.supplier)}"></label>
        <label>单价（元）<input name="price" required inputmode="decimal" maxlength="11" placeholder="0.00" value="${esc(line.priceId?'':line.value)}"></label>
        <label>单位<input name="unit" required maxlength="12" placeholder="如 人" value="${esc(line.unit)}"></label>
        <button type="submit">采用手填报价</button>
        <p role="alert" hidden></p>
      </form>
    </details>`}`
  const list=dialog.querySelector('.pb-options')
  const search=dialog.querySelector('[type=search]')
  const form=dialog.querySelector('form')
  function quote(p){
    const unit=quoteUnit(p)
    const chosen=p.id===line.priceId&&(p.price==null||unit===line.unit&&line.value.trim()&&p.price===cents(line.value))
    const detail=[p.project!==line.category&&p.project,p.detail,p.tag==='样表参考'&&p.tag].filter(Boolean).join(' · ')
    const rate=p.price==null?'待询价':`预估 ¥${money(p.price)} / ${esc(unit)}`
    return `<article><div><b>${esc(p.supplier)}</b>${coach?'<span class="pb-guidance">指导</span>':''}
      ${detail?`<p>${esc(detail)}</p>`:''}
      <strong>${rate}</strong>
      ${line.unit&&unit!==line.unit?`<small>将单位改为${esc(unit)}，请核对数量</small>`:''}</div>
      <button type="button" data-price-id="${esc(p.id)}" ${chosen?'disabled':''}>${chosen?'已采用':coach?'选择教练':'采用报价'}</button></article>`
  }
  let results=[]
  function draw(){
    results=lookupRows(data,line,search.value)
    list.innerHTML=results.map(quote).join('')||(clean(search.value)?
      '<p>本科目下没有符合搜索条件的供应商。</p>':coach?'<p>暂无指导人员，可返回预算手填预估单价。</p>':'<p>暂无可用报价。可手填供应商、单价和单位。</p>')
    list.scrollTop=0
  }
  dialog.querySelector('[data-close]').onclick=()=>dialog.close()
  if(form)form.onsubmit=e=>{
    e.preventDefault()
    const project=(form.elements.project?.value||line.category).trim()
    const name=form.elements.supplier.value.trim()
    const unit=form.elements.unit.value.trim()
    const price=cents(form.elements.price.value)
    if(!project||!name||!unit||!price||guidance(project)){
      const error=form.querySelector('[role=alert]')
      error.textContent=guidance(project)?'请在预算明细中添加「教练指导」并选择教练。':!project?'请填写费用名称。':'请填写供应商、单位和大于 0 的单价，单价最多两位小数。'
      error.hidden=false
      return
    }
    const entry=data.suppliers?.find(s=>clean(s.name)===clean(name))
    dialog.close()
    apply({project,supplier:entry?.name||name,supplierId:entry?.id,price,unit})
  }
  document.body.append(dialog)
  dialog.onclose=()=>dialog.remove()
  dialog.showModal()
  // The application can stay open while an administrator edits suppliers in another window.
  try{
    const current=await ctx.fresh()
    if(!dialog.open)return
    data.prices=current.prices
    data.suppliers=current.suppliers
  }catch{
    if(!dialog.open)return
    dialog.querySelector('[role=status]').textContent='报价刷新失败，当前显示打开申请时的记录。'
  }
  search.oninput=draw
  list.onclick=e=>{
    const btn=e.target.closest('[data-price-id]')
    if(!btn||btn.disabled)return
    const choice=results.find(p=>p.id===btn.dataset.priceId)
    if(!choice)return
    dialog.close()
    apply(choice)
  }
  draw()
  if(form&&!results.length&&!clean(search.value))dialog.querySelector('.pb-manual').open=true
}

function bindBudget(form,ctx,draft,cents,available){
  const section=form.querySelector('#yl-budget')
  const lines=draft.lines
  const list=section.querySelector('[data-pb-lines]')
  function updateTotal(){
    form.querySelector('.yl-totals').innerHTML=budgetTotal(lines,cents,ctx.money,available)
  }
  function redraw(index,field){
    list.innerHTML=lines.map((l,i)=>budgetRow(l,i,ctx,cents)).join('')
    updateTotal()
    if(field){
      const input=list.querySelector(`[data-line="${index}"] [name="${field}"]`)
      input.focus({preventScroll:true})
      input.select()
      if(input.getBoundingClientRect().bottom>innerHeight-100||input.getBoundingClientRect().top<80)
        input.scrollIntoView({block:'center'})
    }
  }
  section.oninput=e=>{
    const row=e.target.closest('[data-line]')
    if(!row)return
    const i=Number(row.dataset.line),l=lines[i]
    const {name,value,checked}=e.target
    if(name==='category'&&clean(l.category)&&clean(l.category)!==clean(value)&&(l.priceId||l.supplier)){
      const old=ctx.data.prices.find(p=>p.id===l.priceId)
      if(old&&old.price===cents(l.value)){
        l.value=''
        row.querySelector('[name=value]').value=''
      }
      l.priceId=undefined
      l.supplierId=undefined
      l.supplier=''
      l.freeGuidance=false
    }
    l[name]=name==='covered'?checked:value
    if(name==='covered')return redraw(i,checked?'remark':'value')
    if(name==='category')row.querySelector('.pb-in button').outerHTML=lookupButton(l,i)
    if(['category','unit','value'].includes(name))row.querySelector('.pb-offer').innerHTML=offer(l,ctx)
    row.querySelector('output').innerHTML=subtotal(l,ctx,cents)
    updateTotal()
  }
  section.onclick=e=>{
    const btn=e.target.closest('button')
    if(!btn)return
    const error=form.querySelector('.yl-error')
    if(error)error.hidden=true
    if(btn.hasAttribute('data-pb-add')){
      const item=presets[btn.dataset.pbAdd]
      const index=lines.findIndex(unused)
      if(index<0&&lines.length>=30)return ctx.toast('最多添加 30 项费用')
      const i=index<0?lines.length:index
      lines[i]=blank(...(item||[]))
      return redraw(i,item?'quantity':'category')
    }
    const row=btn.closest('[data-line]')
    if(!row)return
    const i=Number(row.dataset.line),l=lines[i]
    if(btn.hasAttribute('data-pb-remove')){
      lines.splice(i,1)
      if(!lines.length)lines.push(blank())
      return redraw()
    }
    function apply(p){
      if(!p||!section.isConnected)return
      const previousUnit=l.unit
      if(!selectQuote(l,p))return ctx.toast('报价缺少供应商、单价或单位，请重新选择')
      if(previousUnit&&l.unit!==previousUnit)ctx.toast('报价单位已改为'+l.unit+'，请核对数量')
      redraw(i,p.price==null?'value':l.category?'quantity':'category')
    }
    if(btn.hasAttribute('data-pb-lookup'))lookup(ctx,l,apply,cents)
    else if(btn.dataset.pbOffer)apply(ctx.data.prices.find(p=>p.id===btn.dataset.pbOffer))
  }
}
function lineInfo(l,{esc,money},editable){
  const formula=l.covered?'外部承担':l.unitPrice!=null?`${l.quantityExpression||l.quantity} ${l.unit} × ¥${money(l.unitPrice)}`:''
  const supplier=l.supplier||l.quote?.supplier
  const source=l.quote?[l.quote.project!==l.category&&l.quote.project,l.quote.tag==='样表参考'&&l.quote.tag,
    l.quote.price==null?'':`预估 ¥${money(l.quote.price)} / ${quoteUnit(l.quote)||'次'}`].filter(Boolean).join(' · '):''
  return `<div class="pb-detail"><div class="yl-row"><b>${esc(l.category)}</b>
    <span>${l.covered?'不计入':'¥'+money(l.amount)+(l.actual!=null&&!editable?' · 实付 ¥'+money(l.actual):'')}</span></div>
    ${[formula,[supplier,source].filter(Boolean).join(' · '),l.remark].filter(Boolean).map(text=>`<p class="yl-note">${esc(text)}</p>`).join('')}</div>`
}

export {budgetEditor,bindBudget,budgetTotal,budgetPayload,draftLines,lineInfo,recommend,lookupRows,selectQuote}
