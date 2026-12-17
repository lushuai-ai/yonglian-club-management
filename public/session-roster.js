const bindings=new WeakMap()
const users=`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
  <circle cx="9" cy="8" r="3.8"/><path d="M2 20v-1q0-5 7-5t7 5v1m0-16a4 4 0 0 1 0 8m2 3q4 1 4 5"/></svg>`
function button(item,kind,action,text){
  const id=encodeURIComponent(item.id)
  return `<button type="button" class="sr-button sr-${action}" data-roster-action="${action}" data-kind="${kind}" data-roster-id="${id}"
    ${action==='view'?'aria-haspopup="dialog"':''}>${text}</button>`
}
function rosterButton(item,kind){
  if(!item?.canViewRoster)return ''
  return button(item,kind,'view',users+'查看报名名单')
}
function trainingSignup(t){
  if(!t.notified||t.completed||t.member)return ''
  return `<div class="sr-signup-row"><span>${t.registered?'已报名 · ':''}${Number(t.signupCount)||0} 人报名</span>
    ${t.registered?button(t,'training','cancel','取消报名'):button(t,'training','signup','报名训练')}</div>`
}

function showList(ctx,info){
  const {esc}=ctx
  const d=document.createElement('dialog')
  d.className='sr-dialog'
  d.setAttribute('aria-label','报名名单')
  const filters=[
    ['all','全部',()=>true],
    ['registered','已报名',r=>r.status==='已报名'],
    ...(info.kind==='event'?[['waiting','候补',r=>r.status==='候补']]:[]),
    ['attended','已签到',r=>r.attended]
  ]
  d.innerHTML=`<header><div><small>${esc(info.clubName)} · ${esc(info.date)}</small>
    <h2>${esc(info.title)}</h2></div><button type="button" data-close aria-label="关闭">×</button></header>
    <div class="sr-totals"><b>报名名单</b>已报名 ${info.registered} 人${info.kind==='event'?` · 候补 ${info.waiting} 人`:''} · 已签到 ${info.attended} 人</div>
    <div class="sr-search"><input type="search" autocomplete="off" placeholder="搜索姓名或会员编号" aria-label="搜索姓名或会员编号">
      <select aria-label="按状态筛选">${filters.map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></div>
    <div class="sr-results"></div>`
  const q=selector=>d.querySelector(selector)
  function draw(){
    const filter=filters.find(([key])=>q('select').value===key)[2]
    const keyword=q('input').value.trim().toLowerCase()
    const rows=info.rows.filter(r=>filter(r)&&(r.name+' '+r.id).toLowerCase().includes(keyword))
    const row=r=>`<tr><td>${esc(r.name)}<small>${esc(r.id)}${r.trial?' · 跨队体验':''}</small></td>
        <td>${esc(r.status)}</td>
        <td>${r.attended?'<span>已签到</span>':r.status==='候补'?'—':'未签到'}</td></tr>`
    q('.sr-results').innerHTML=rows.length?
      `<table><thead><tr><th>姓名</th><th>报名</th><th>签到</th></tr></thead>
        <tbody>${rows.map(row).join('')}</tbody></table>`:
      `<p>${info.rows.length?'没有符合条件的会员':'本场暂无人报名'}</p>`
    q('.sr-results').scrollTop=0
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
      const result=await ctx.act('roster.'+action,{kind,id})
      if(!b.isConnected)return
      if(action==='view')return showList(ctx,result)
      await ctx.refresh()
      ctx.toast(result.registered?'已报名本场训练':'已取消训练报名')
    }catch(err){
      ctx.toast(err.message)
    }finally{
      b.disabled=false
    }
  })
}
export {rosterButton,trainingSignup,bindRoster}
