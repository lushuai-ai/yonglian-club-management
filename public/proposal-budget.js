// Prices and subtotals are integer fen on the wire. Keep editable strings while typing.
const presets=[
  ['报名费','人'],['保险费','人'],['补给费','批'],['交通费','趟'],['住宿费','间夜'],['餐饮费','人次'],
  ['体检费','人'],['活动物资','批'],['安保费','人/天'],['保洁费','次'],['人员补贴','人/天'],['不可预估','项']
]
const aliases=[
  /报名|参赛费/,/保险|投保|意外险/,/补给|补给品|饮用水|矿泉水|能量棒/,/交通|包车|用车|客运|高铁|大巴|车票/,
  /住宿|酒店|宾馆|客房/,/餐饮|午餐|晚餐|用餐|餐费|盒饭|工作餐/,/体检|健康检查/,
  /物资|器材|装备|队服|服装|拔河服|拔河鞋|运动服|演出服|球衣|球鞋|奖品|奖牌/,
  /安保|保安|秩序维护/,/保洁|清洁|清扫/,/补贴|劳务费|人员补助|志愿者补助/,/不可预估|预备费/
]
const clean=s=>String(s||'').replace(/\s+/g,'').toLowerCase()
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
    const lump=l.unitPrice==null&&l.price==null&&l.amount%count!==0
    return {...blank(l.category,lump?'项':l.unit||quote?.unit||'项'),
      quantity:lump?'1':String(l.quantityExpression||count),
      supplier:l.supplier||quote?.supplier||'',priceId:quote?.id,remark:l.remark||'',
      value:price==null?'':String(price/100)}
  })
}

function countOf(raw){
  const expression=raw.trim().replace(/\s/g,'').replace(/[xX*×＊]/g,'×').replace(/(人|天|次|件|间|晚|趟)(?=×|$)/g,'')
  if(!/^\d+(?:\.\d{1,3})?(?:×\d+(?:\.\d{1,3})?)*$/.test(expression))return null
  const count=expression.split('×').reduce((n,v)=>n*Number(v),1)
  const scaled=Math.round(count*1000)
  if(scaled<=0||scaled>1e9||Math.abs(count*1000-scaled)>1e-6)return null
  return {quantity:scaled/1000,quantityExpression:expression.includes('×')?expression:undefined}
}

function calculate(l,cents){
  const count=countOf(l.quantity)
  const unitPrice=l.covered?0:cents(l.value)
  if(!count&&(!l.covered||l.quantity.trim()))return {error:'数量须为正数，最多三位小数，支持 2×4 这样的写法',field:'quantity'}
  if(!l.covered&&!l.unit.trim())return {error:'请填写计价单位',field:'unit'}
  if(!l.covered&&!unitPrice)return {error:'请填写单价，金额须为正数且最多两位小数',field:'value'}
  const amount=l.covered?0:Math.round(unitPrice*Math.round(count.quantity*1000)/1000)
  if(!l.covered&&(!amount||amount>9999999999))return {error:'请核对数量和单价，小计应在 0.01 至 99,999,999.99 元之间',field:'value'}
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
    rows.push({...cost,category:l.category.trim(),unit:l.unit.trim(),remark:l.remark.trim(),
      supplier:l.covered?'':l.supplier.trim(),priceId:l.covered?undefined:l.priceId,covered:l.covered})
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

// Match service names, not incidental words in contract terms or supplier names.
function recommend(prices,name,unit){
  const key=clean(name)
  if(!key)return []
  const group=family(key)
  return prices.map(p=>{
    const project=clean(p.project)
    if(!project)return null
    const exact=project===key
    const contains=Math.min(project.length,key.length)>=2&&(project.includes(key)||key.includes(project))
    const category=group>=0&&group===family(project)&&presets[group][0]===key
    if(!exact&&!contains&&!category)return null
    const score=(exact?6:contains?4:2)+(p.contract?10:0)+(p.unit===unit?3:0)+(p.price!=null?1:0)
    return {p,score}
  }).filter(Boolean).sort((a,b)=>b.score-a.score||(b.p.year||0)-(a.p.year||0)).map(r=>r.p)
}
function quoteText(p,money){
  return [p.supplier,p.price==null?'待询价':'¥'+money(p.price)+(p.unit?'/'+p.unit:''),p.price==null?'':p.tag].filter(Boolean).join(' · ')
}
function offer(l,{data,esc,money}){
  const selected=data.prices.find(p=>p.id===l.priceId)
  if(l.supplier&&!selected)return `<span>已填 · ${esc(l.supplier)}</span>`
  const matches=selected?[]:recommend(data.prices,l.category,l.unit)
  const best=selected||matches[0]
  if(!best)return `<span>${l.category?'暂无匹配报价，可手填':'按费用名称推荐供应商'}</span>`
  const desc=quoteText(best,money)
  if(!selected&&((l.unit&&best.unit&&best.unit!==l.unit)||best.tag==='样表参考'&&best.project!==l.category)){
    return `<button type="button" data-pb-lookup>查看推荐 · ${esc(best.project)} · ${esc(desc)}${matches.length>1?' 等 '+matches.length+' 项':''}</button>`
  }
  const current=selected&&(best.price==null||best.price===Math.round(Number(l.value)*100)&&best.unit===l.unit)
  const label=current?'已选':selected?'恢复':'推荐'
  return `<button type="button" data-pb-offer="${esc(best.id)}" title="${esc([best.project,best.detail,best.contract].filter(Boolean).join(' · '))}"${current?' disabled':''}>${label} · ${esc(desc)}</button>`
}

function subtotal(l,ctx,cents){
  if(l.covered)return '不计入'
  const v=calculate(l,cents)
  if(v.error)return '—'
  return '¥'+ctx.money(v.amount)+(v.quantityExpression?`<small>共 ${v.quantity} ${ctx.esc(l.unit)}</small>`:'')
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
      <button type="button" data-pb-lookup ${l.covered?'disabled':''} aria-label="选择供应商 ${i+1}">供应商</button></div>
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
    <div class="pb-presets">${presets.map(([name],i)=>`<button type="button" data-pb-add="${i}"><span>＋</span>${name}</button>`).join('')}</div>
    <p class="yl-note">点击科目添加明细，同一科目可以添加多次。数量可填 2×4，表示 2 人共 4 天。</p>
    <div class="pb-headings" aria-hidden="true"><span>费用名称</span><span>数量</span><span>单位</span><span>单价（元）</span><span>小计（元）</span><span>备注</span></div>
    <div data-pb-lines>${draft.lines.map((l,i)=>budgetRow(l,i,ctx,cents)).join('')}</div>
    <div class="pb-footer"><button type="button" data-pb-add="custom" class="yl-btn small soft">＋ 自定义费用</button>
      <span class="yl-note">外部承担的费用不计入本队预算</span></div>
    <p class="yl-error" role="alert" hidden></p>
  </section>`
}
function lookup(ctx,line,apply){
  const {esc,money,data}=ctx
  const dialog=document.createElement('dialog')
  dialog.className='pb-dialog'
  dialog.setAttribute('aria-label','选择供应商')
  dialog.innerHTML=`<header><h2>${esc(line.category||'自定义费用')} · 供应商</h2>
    <button type="button" aria-label="关闭" data-close>×</button></header>
    <div class="pb-tools"><input type="search" placeholder="搜索项目、供应商、合同编号" aria-label="查价目表"></div>
    <div class="pb-options"></div>
    <form><input aria-label="手填供应商" maxlength="80" placeholder="手填供应商名称（选填）" value="${esc(line.supplier)}"><button>保存名称</button></form>`
  const list=dialog.querySelector('.pb-options')
  const search=dialog.querySelector('[type=search]')
  const recommended=recommend(data.prices,line.category,line.unit)
  function draw(){
    const term=clean(search.value)
    const matches=term?data.prices.filter(p=>clean([p.project,p.supplier,p.detail,p.contract,p.year].join(' ')).includes(term)):recommended
    list.innerHTML=`<h3>${term?'搜索结果':'推荐供应商'} · ${matches.length}</h3>`+
      (matches.map(p=>`<article><div><b>${esc(p.supplier||'供应商待定')} · ${esc(p.project)}</b>
      <p>${esc([p.detail,p.year&&p.year+' 年',p.contract,p.tag].filter(Boolean).join(' · '))}</p>
      <strong>${p.price==null?'待询价':'¥'+money(p.price)+(p.unit?' / '+esc(p.unit):'')}</strong>
      ${p.unit&&line.unit&&p.unit!==line.unit?`<small>将单位改为${esc(p.unit)}，请核对数量</small>`:''}</div>
      <button type="button" data-price-id="${esc(p.id)}">${p.price==null?'选用供应商':'采用报价'}</button></article>`).join('')||
        '<p>没有匹配的报价，可以搜索其他项目或手填供应商。</p>')
  }
  search.oninput=draw
  dialog.querySelector('[data-close]').onclick=()=>dialog.close()
  list.onclick=e=>{
    const btn=e.target.closest('[data-price-id]')
    if(!btn)return
    dialog.close()
    apply(data.prices.find(p=>p.id===btn.dataset.priceId))
  }
  dialog.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    const value=e.target.querySelector('input').value.trim()
    dialog.close()
    apply({supplier:value})
  }
  document.body.append(dialog)
  dialog.onclose=()=>dialog.remove()
  draw()
  dialog.showModal()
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
    l[name]=name==='covered'?checked:value
    if(name==='covered')return redraw(i,checked?'remark':'value')
    if(name==='category'&&l.priceId){
      l.priceId=undefined
      l.supplier=''
    }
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
      if(p.unit&&l.unit&&p.unit!==l.unit)ctx.toast('报价单位已改为'+p.unit+'，请核对数量')
      if(p.project&&(!l.category||l.category==='活动物资'&&family(p.project)===family(l.category)))l.category=p.project
      l.supplier=p.supplier||''
      l.priceId=p.id
      if(p.unit)l.unit=p.unit
      if(p.price!=null)l.value=String(p.price/100)
      else if(p.id)l.value=''
      redraw(i,'value')
    }
    if(btn.hasAttribute('data-pb-lookup'))lookup(ctx,l,apply)
    else if(btn.dataset.pbOffer)apply(ctx.data.prices.find(p=>p.id===btn.dataset.pbOffer))
  }
}
function lineInfo(l,{esc,money},editable){
  const formula=l.covered?'外部承担':l.unitPrice!=null?`${l.quantityExpression||l.quantity} ${l.unit} × ¥${money(l.unitPrice)}`:''
  const supplier=l.supplier||l.quote?.supplier
  const source=l.quote?[l.quote.project,l.quote.contract,l.quote.year,l.quote.tag,
    l.quote.price==null?'':`¥${money(l.quote.price)} / ${l.quote.unit||'次'}`].filter(Boolean).join(' · '):''
  return `<div class="pb-detail"><div class="yl-row"><b>${esc(l.category)}</b>
    <span>${l.covered?'不计入':'¥'+money(l.amount)+(l.actual!=null&&!editable?' · 实付 ¥'+money(l.actual):'')}</span></div>
    ${[formula,[supplier,source].filter(Boolean).join(' · '),l.remark].filter(Boolean).map(text=>`<p class="yl-note">${esc(text)}</p>`).join('')}</div>`
}

export {budgetEditor,bindBudget,budgetTotal,budgetPayload,draftLines,lineInfo,recommend}
