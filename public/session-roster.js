const bindings=new WeakMap()
const users=`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
  <circle cx="9" cy="8" r="3.8"/><path d="M2 20v-1q0-5 7-5t7 5v1m0-16a4 4 0 0 1 0 8m2 3q4 1 4 5"/></svg>`
function button(item,kind,action,text){
  const id=encodeURIComponent(item.id)
  return `<button type="button" class="sr-button sr-${action}" data-roster-action="${action}" data-kind="${kind}" data-roster-id="${id}"
    ${action==='view'?'aria-haspopup="dialog"':action==='signup'&&item.outsideClub?'data-trial':''}>${text}</button>`
}
function rosterButton(item,kind,compact=false){
  if(!item?.canViewRoster)return ''
  return button(item,kind,'view',users+(compact?'<span>查看<wbr>报名名单</span>':'查看报名名单'))
}
export function cancelTrainingSignup(t){
  if(!t.registered||!t.notified||t.completed||t.cancelledAt||t.member)return ''
  return button(t,'training','cancel','取消报名')
}
function trainingSignup(t){
  if(!t.notified||t.completed||t.member)return ''
  return `<div class="sr-signup-row"><span>${t.registered?'已报名 · ':''}${Number(t.signupCount)||0} 人报名</span>
    ${t.registered?cancelTrainingSignup(t):button(t,'training','signup',t.outsideClub?'报名体验':'报名训练')}</div>`
}

export function outsideBadge(r){
  return r.outsideClub?'<span class="sr-badge">非本队会员</span>':''
}

export function phoneLink(phone){
  return /^\+?\d{7,15}$/.test(phone)?`<a class="sr-phone" href="tel:${phone}">${phone}</a>`:'<span class="sr-no-phone">未填写</span>'
}

export function signupTable(esc,rows,{checkin=false,status,empty='本场暂无人报名'}={}){
  const row=r=>`<tr>
    <td>${esc(r.name)}${outsideBadge(r)}<small>${esc(r.id)}</small></td>
    <td>${r.status==='未报名'?'—':phoneLink(r.phone)}</td>
    <td>${status?status(r):esc(r.status)}</td>
    ${checkin?`<td>${r.attended?'<span class="sr-present">已签到</span>':r.status==='候补'?'—':'未签到'}</td>`:''}
  </tr>`
  return `<table class="sr-table ${checkin?'sr-with-sign':'sr-entries'}" aria-label="报名名单">
    <thead><tr><th>姓名</th><th>联系电话</th><th>报名</th>${checkin?'<th>签到</th>':''}</tr></thead>
    <tbody>${rows.length?rows.map(row).join(''):`<tr><td colspan="${checkin?4:3}" class="sr-empty">${esc(empty)}</td></tr>`}</tbody>
  </table>`
}

function showList(ctx,info){
  const {esc}=ctx
  const d=document.createElement('dialog')
  d.className='sr-dialog'
  d.setAttribute('aria-label','报名名单')
  const training=info.kind==='training'
  const canOpen=training&&ctx.role==='M002'&&typeof info.allowTrial==='boolean'
  const outsideCount=info.outsideCount??info.rows.filter(r=>r.outsideClub).length
  const scopeHint=open=>open?'仅开放本场训练，报名体验不会自动入会。':
    outsideCount?'已停止跨队报名，已报名者仍可参加。':'当前仅限本队会员报名。'
  const filters=[
    ['all','全部',()=>true],
    ['registered','已报名',r=>r.status==='已报名'],
    ...(info.kind==='event'?[['waiting','候补',r=>r.status==='候补']]:[]),
    ['attended','已签到',r=>r.attended]
  ]
  d.innerHTML=`<header><div><small>${esc(info.clubName)} · ${esc(info.date)}${info.slot?' '+esc(info.slot):''}</small>
    <h2>${esc(info.title)}</h2></div><button type="button" data-close aria-label="关闭">×</button></header>
    <div class="sr-totals"><b>报名名单</b>已报名 ${info.registered} 人${info.kind==='event'?` · 候补 ${info.waiting} 人`:''} · 已签到 ${info.attended} 人
      <button type="button" class="sr-outside" aria-pressed="false" ${outsideCount?'':'disabled'}>只看非本队会员（${esc(outsideCount)} 人）</button>
    </div>
    <div class="sr-search"><input type="search" autocomplete="off" placeholder="搜索姓名、编号或电话" aria-label="搜索姓名、会员编号或联系电话">
      <select aria-label="按状态筛选">${filters.map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></div>
    <div class="sr-results"></div>
    ${canOpen?`<footer class="sr-scope">
      <div><b>允许其他俱乐部会员报名体验</b><small aria-live="polite">${scopeHint(info.allowTrial)}</small></div>
      <button type="button" role="switch" aria-label="允许其他俱乐部会员报名体验" aria-checked="${info.allowTrial}"></button>
    </footer>`:''}`
  const q=selector=>d.querySelector(selector)
  const toggle=q('.sr-outside')
  const scope=q('.sr-scope button')
  if(scope)scope.onclick=async()=>{
    scope.disabled=true
    try{
      const allowTrial=scope.getAttribute('aria-checked')!=='true'
      const result=await ctx.act('training.trial',{sessionId:info.id,allowTrial})
      scope.setAttribute('aria-checked',String(result.allowTrial))
      q('.sr-scope small').textContent=scopeHint(result.allowTrial)
    }catch(err){
      q('.sr-scope small').textContent=err.message
    }finally{
      scope.disabled=false
    }
  }
  function draw(){
    const filter=filters.find(([key])=>q('select').value===key)[2]
    const keyword=q('input').value.trim().toLowerCase()
    const onlyOutside=toggle.getAttribute('aria-pressed')==='true'
    const digits=keyword.replace(/[ ()（）-]/g,'')
    const rows=info.rows.filter(r=>(!onlyOutside||r.outsideClub)&&filter(r)&&
      ((r.name+' '+r.id).toLowerCase().includes(keyword)||digits&&r.phone?.includes(digits)))
    q('.sr-results').innerHTML=signupTable(esc,rows,{checkin:true,empty:info.rows.length?'没有符合条件的人员':'本场暂无人报名'})
    q('.sr-results').scrollTop=0
  }
  toggle.onclick=()=>{
    toggle.setAttribute('aria-pressed',String(toggle.getAttribute('aria-pressed')!=='true'))
    draw()
  }
  q('input').oninput=q('select').onchange=draw
  q('[data-close]').onclick=()=>d.close()
  d.onclose=()=>d.remove()
  draw()
  document.body.append(d)
  d.showModal()
}

function bindRoster(root,ctx){
  if(bindings.has(root)){
    bindings.get(root).ctx=ctx
    return
  }
  const binding={ctx}
  bindings.set(root,binding)
  root.addEventListener('click',async e=>{
    const b=e.target.closest('[data-roster-action]')
    if(!b||b.disabled)return
    e.preventDefault()
    e.stopPropagation()
    const {ctx}=binding
    const {rosterAction:action,kind,rosterId}=b.dataset
    b.disabled=true
    try{
      const id=kind==='training'?Number(rosterId):decodeURIComponent(rosterId)
      const result=await ctx.act('roster.'+action,{kind,id,...(b.hasAttribute('data-trial')?{trial:true}:{})})
      if(!b.isConnected)return
      if(action==='view')return showList(ctx,result)
      await ctx.refresh()
      if(result.registered)ctx.onTrainingSignup?.(id)
      ctx.toast(result.registered?'已报名本场训练':'已取消训练报名')
    }catch(err){
      ctx.toast(err.message)
    }finally{
      b.disabled=false
    }
  })
}
export {rosterButton,trainingSignup,bindRoster}
