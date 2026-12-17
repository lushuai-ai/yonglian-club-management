import {clubCard} from './club-profile.js'

const paths={
  back:'M15 6l-6 6 6 6',
  next:'M9 6l6 6-6 6',
  add:'M14 20v-1a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v1M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM16 10h6m-3-3v6',
  refresh:'M20 11a8 8 0 1 0-1 5M20 4v7h-7'
}
const icon=k=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`

export function joinEntry(ctx){
  if(ctx.role!=='M001')return ''
  const rows=ctx.data.clubJoin?.requests||[]
  const pending=rows.filter(r=>r.status==='待审核').length
  const declined=rows.some(r=>r.status==='已驳回'&&ctx.data.clubJoin.eligible.includes(r.clubId))
  const hint=pending?`${pending} 份申请待审核`:declined?'查看驳回原因或重新申请':rows.length?'查看申请记录':''
  return `<button class="cj-entry" type="button" data-module="clubJoin">${icon('add')}<span>申请加入新俱乐部${hint?`<small>${hint}</small>`:''}</span>${icon('next')}</button>`
}

// The member application opens in a dialog. The leader inbox lives in the main navigation.
export function openClubJoin(ctx,container,filters={}){
  const {esc,role}=ctx
  if(!['M001','M002'].includes(role)||document.querySelector('.cj-page[open]'))return
  const leader=role==='M002'
  if(leader&&!container)return
  const dialog=leader?container:document.createElement('dialog')
  dialog.className=leader?'cj-page cj-inbox':'cj-page'
  dialog.setAttribute('aria-labelledby','cj-title')
  const q=s=>dialog.querySelector(s)
  let data=ctx.data,busy=false,rev=0
  const clubName=id=>data.clubs.find(c=>c.id===id)?.name||id
  const name=id=>data.people.find(p=>p.id===id)?.name||id
  const option=c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`
  const refreshButton=`<button data-join-refresh aria-label="刷新申请">${icon('refresh')}<span>刷新</span></button>`
  dialog.innerHTML=`${leader?`<div class="yl-heading"><h2 id="cj-title">入会审核</h2>${refreshButton}</div>`:`<header>
    <button data-join-back>${icon('back')}返回</button>
    <h1 id="cj-title" tabindex="-1" autofocus>申请加入新俱乐部</h1>
    ${refreshButton}
  </header>`}
  <div class="cj-body">
    <p role="status" hidden></p>
    ${leader?`<div class="cj-filters">
      <select name="reviewClub" aria-label="按俱乐部筛选"><option value="">全部俱乐部</option></select>
      <select name="reviewStatus" aria-label="审核状态"><option>待审核</option><option>已通过</option><option>已驳回</option><option value="">全部状态</option></select>
    </div>`:`<form class="cj-apply">
      <h2>${icon('add')}${esc(name(ctx.personId))}<small>申请人</small></h2>
      <label>想加入的俱乐部<select required name="joinClub"></select></label>
      <div class="cj-preview" aria-live="polite"></div>
      <label>申请说明（选填）<textarea name="joinReason" rows="3" maxlength="200" placeholder="说说你的兴趣或想参加的活动"></textarea></label>
      <p>由所选俱乐部负责人审核。通过后，首页会显示该俱乐部的活动和训练。</p>
      <button type="submit" class="cj-primary" data-join-submit>提交申请</button>
    </form>`}
    <section>
      <h2>${leader?'入会申请':'我的申请'}<span class="cj-count"></span></h2>
      <div class="cj-list"></div>
    </section>
    <dialog class="cj-review" aria-labelledby="cj-action">
      <h2 id="cj-action"></h2><p class="cj-person"></p>
      <label>审核意见（选填）<textarea name="joinNote" rows="3" maxlength="200" placeholder="填写给申请人的说明"></textarea></label>
      <p role="alert"></p>
      <footer><button data-join-cancel>取消</button><button class="cj-primary" data-join-confirm></button></footer>
    </dialog>
  </div>`
  const select=q('[name=joinClub]'),reason=q('[name=joinReason]'),submit=q('[data-join-submit]')
  const review=q('.cj-review'),status=q('[role=status]'),list=q('.cj-list'),confirm=q('[data-join-confirm]')
  const message=(text,error=false)=>{
    status.textContent=text
    status.hidden=!text
    status.classList.toggle('cj-error',error)
    if(text)dialog.scrollTop=0
  }
  function preview(){
    const club=data.clubs.find(c=>c.id===select.value)
    q('.cj-preview').innerHTML=club?clubCard(ctx,club,{joined:false}):''
  }
  function render(){
    const {eligible,requests}=data.clubJoin
    if(leader){
      const picker=q('[name=reviewClub]'),chosen=filters.club||''
      q('[name=reviewStatus]').value=filters.status??'待审核'
      const counts=new Map()
      for(const r of requests)if(r.status==='待审核')counts.set(r.clubId,(counts.get(r.clubId)||0)+1)
      const sorted=data.clubs.slice().sort((a,b)=>(counts.get(b.id)||0)-(counts.get(a.id)||0))
      picker.innerHTML='<option value="">全部俱乐部</option>'+sorted.map(c=>option({
        id:c.id,name:c.name+(counts.has(c.id)?' · '+counts.get(c.id)+' 待审':'')
      })).join('')
      picker.value=chosen
    }else{
      const chosen=select.value
      const clubs=data.clubs.filter(c=>eligible.includes(c.id))
      const hint=clubs.length?'请选择俱乐部':'暂无可申请的俱乐部'
      select.innerHTML=`<option value="">${hint}</option>`+clubs.map(option).join('')
      if(eligible.includes(chosen))select.value=chosen
      select.disabled=reason.disabled=submit.disabled=!clubs.length
      preview()
    }
    const club=q('[name=reviewClub]')?.value,filter=q('[name=reviewStatus]')?.value
    const rows=requests.filter(r=>(!club||r.clubId===club)&&(!filter||r.status===filter))
    q('.cj-count').textContent=rows.length+' 份'
    const seen=new Set()
    list.innerHTML=rows.map(r=>{
      const pending=r.status==='待审核',retry=!leader&&r.status==='已驳回'&&eligible.includes(r.clubId)&&!seen.has(r.clubId)
      seen.add(r.clubId)
      return `<article data-join-id="${esc(r.id)}">
        <div class="cj-line"><h3>${esc(clubName(r.clubId))}</h3><span data-status="${esc(r.status)}">${esc(r.status)}</span></div>
        ${leader?`<strong>${esc(name(r.personId))} <small>${esc(r.personId)}</small></strong>`:''}
        <small>${esc(r.at)} 提交${r.reviewedAt?' · '+esc(r.reviewedAt)+' 审核':''}</small>
        ${r.reason?`<p>${esc(r.reason)}</p>`:''}
        ${r.note?`<p class="cj-note">${r.status==='已驳回'?'驳回原因':'审核意见'}　${esc(r.note)}</p>`:''}
        ${pending&&leader?`<footer><button data-reject-join>驳回</button><button class="cj-primary" data-approve-join>通过</button></footer>`:''}
        ${retry?'<footer><button data-retry-join>重新申请</button></footer>':''}
      </article>`
    }).join('')||`<p class="cj-empty">${leader?'暂无符合条件的申请':'还没有提交过入会申请'}</p>`
  }
  async function sync(){
    const key=++rev
    const latest=await ctx.fresh()
    if(key!==rev||!dialog.open||busy)return
    const pending=new Set(data.clubJoin?.requests.filter(r=>r.status==='待审核').map(r=>r.id))
    const result=latest.clubJoin.requests.find(r=>pending.has(r.id)&&r.status!=='待审核')
    data=latest
    render()
    if(!leader&&result){
      status.textContent=result.status==='已通过'?`已加入${clubName(result.clubId)}，返回首页即可查看近期活动。`:`${clubName(result.clubId)}的入会申请已驳回，请查看审核记录。`
      status.hidden=false
      status.classList.toggle('cj-error',result.status==='已驳回')
    }
  }
  async function save(action,payload,success){
    if(busy)return
    busy=true
    rev++
    const target=review.open?review:q('.cj-apply')
    const btn=review.open?confirm:submit
    target.inert=true
    btn.disabled=true
    if(!leader)q('[data-join-back]').disabled=true
    q('[data-join-refresh]').disabled=true
    try{
      await ctx.act(action,payload)
      if(review.open)review.close()
      else{reason.value='';select.value=''}
      message(success)
    }catch(err){
      if(review.open)q('[role=alert]').textContent=err.message
      else message(err.message,true)
      return
    }finally{
      busy=false
      target.inert=false
      btn.disabled=false
      if(!leader)q('[data-join-back]').disabled=false
      q('[data-join-refresh]').disabled=false
    }
    try{
      if(leader){await ctx.refresh();ctx.toast(success)}
      else await Promise.all([sync(),ctx.refresh()])
    }catch{message(success+'，请刷新查看最新记录。')}
  }
  if(!leader){
    select.onchange=preview
    q('form').onsubmit=e=>{
      e.preventDefault()
      const clubId=select.value
      if(clubId)save('clubJoin.apply',{clubId,reason:reason.value.trim()},`申请已提交至${clubName(clubId)}负责人。`)
    }
  }else{
    q('[name=reviewStatus]').onchange=q('[name=reviewClub]').onchange=()=>{
      filters.club=q('[name=reviewClub]').value
      filters.status=q('[name=reviewStatus]').value
      render()
    }
  }
  list.onclick=e=>{
    const btn=e.target.closest('button')
    if(!btn||busy)return
    const row=data.clubJoin.requests.find(r=>String(r.id)===btn.closest('article').dataset.joinId)
    if(!row)return
    const {id,clubId,personId}=row
    if(!leader){
      select.value=clubId
      preview()
      if(!reason.value)reason.value=row.reason||''
      message('')
      dialog.scrollTop=0
      reason.focus()
      return
    }
    const approve=btn.hasAttribute('data-approve-join'),verb=approve?'通过':'驳回'
    q('#cj-action').textContent=verb+'入会申请？'
    q('.cj-person').textContent=`${name(personId)}（${personId}）申请加入${clubName(clubId)}`
    q('[name=joinNote]').value=''
    q('[role=alert]').textContent=''
    confirm.textContent='确认'+verb
    confirm.onclick=()=>save('clubJoin.review',{id,clubId,approve,note:q('[name=joinNote]').value.trim()},
      approve?`${name(personId)} 已加入${clubName(clubId)}。`:`已驳回${name(personId)}的入会申请。`)
    review.showModal()
  }
  q('[data-join-cancel]').onclick=()=>review.close()
  review.oncancel=e=>{if(busy)e.preventDefault()}
  if(leader){
    q('[data-join-refresh]').onclick=()=>ctx.refresh().catch(err=>ctx.toast(err.message))
    render()
    return
  }
  q('[data-join-back]').onclick=()=>dialog.close()
  q('[data-join-refresh]').onclick=()=>{message('');sync().catch(err=>message(err.message,true))}
  dialog.oncancel=review.oncancel
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('yl-demo'):null
  const update=e=>{
    if(!dialog.open||busy||review.open||document.hidden)return
    if(e.type==='yl-revision'&&data.revision===e.detail)return
    sync().catch(()=>{})
  }
  channel?.addEventListener('message',update)
  window.addEventListener('focus',update)
  document.addEventListener('visibilitychange',update)
  document.addEventListener('yl-revision',update)
  dialog.onclose=()=>{
    channel?.close()
    window.removeEventListener('focus',update)
    document.removeEventListener('visibilitychange',update)
    document.removeEventListener('yl-revision',update)
    dialog.remove()
  }
  document.body.append(dialog)
  dialog.showModal()
  if(data.clubJoin)render()
  sync().catch(err=>message(err.message,true))
}
