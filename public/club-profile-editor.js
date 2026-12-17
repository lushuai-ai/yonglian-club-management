import {clubCard} from './club-profile.js'

const fields=[
  ['intro','俱乐部简介',600,4,'介绍俱乐部特色、主要活动和适合人群'],
  ['trainingTime','常规训练时间',120,0,'训练日与时间段'],
  ['location','训练地点',120,0,'场馆及集合地点'],
  ['contact','联系信息',80,0,'对会员公开的联系人或联系渠道'],
  ['requirements','入会说明',240,3,'申请条件、需要准备的物品等']
]
function control([key,label,limit,rows,hint]){
  const attrs=`name="${key}" maxlength="${limit}" placeholder="${hint}"`
  return `<label class="cpe-${key}"><span>${label}${rows?`<small><span data-length="${key}">0</span> / ${limit}</small>`:''}</span>
    ${rows?`<textarea ${attrs} rows="${rows}"></textarea>`:`<input ${attrs}>`}</label>`
}
export function openClubProfile(ctx,clubId){
  if(!['M002','M004'].includes(ctx.role)||document.querySelector('.cpe-page[open]'))return
  const clubs=ctx.data.clubs
  let club=clubs.find(c=>c.id===clubId)||clubs.find(c=>c.id==='C21')||clubs[0]
  if(!club?.profile)return ctx.toast('暂时无法读取俱乐部资料，请刷新页面。')
  const page=document.createElement('dialog')
  page.className='cpe-page'
  page.setAttribute('aria-labelledby','cpe-title')
  page.innerHTML=`<header class="cpe-top">
    <button data-profile-back><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>返回</button>
    <h1 id="cpe-title" tabindex="-1" autofocus>俱乐部资料</h1>
    <button class="cpe-primary" data-profile-save form="cpe-form" type="submit">保存修改</button>
  </header>
  <main class="cpe-body">
    <div class="cpe-message" role="status" hidden><span></span><button data-profile-reload hidden>加载最新资料</button></div>
    <form id="cpe-form" autocomplete="off">
      <div class="cpe-selection">
        <label>编辑俱乐部
          <select name="profileClub">${clubs.map(c=>`<option value="${ctx.esc(c.id)}">${ctx.esc(c.name)}</option>`).join('')}</select>
        </label>
        <p class="cpe-meta"></p>
      </div>
      ${fields.map(control).join('')}
      <p class="cpe-hint">常规训练信息仅供参考，修改资料不会调整已发布的排期。</p>
    </form>
    <section class="cpe-preview">
      <h2>会员端预览</h2>
      <p>保存后，会员可在「我的队伍」和入会申请页查看。</p>
      <div data-profile-preview></div>
    </section>
  </main>
  <dialog class="cpe-check" aria-labelledby="cpe-discard-title">
    <h2 id="cpe-discard-title">放弃未保存的修改？</h2>
    <p></p>
    <div><button data-profile-stay autofocus>继续编辑</button><button data-profile-discard class="cpe-primary">放弃修改</button></div>
  </dialog>`
  const q=selector=>page.querySelector(selector)
  const form=q('form'),picker=form.elements.profileClub,preview=q('[data-profile-preview]')
  const back=q('[data-profile-back]'),save=q('[data-profile-save]'),reload=q('[data-profile-reload]')
  const message=q('.cpe-message'),confirm=q('.cpe-check')
  let busy=false,dirty=false,conflict=false

  function status(text='',error=false){
    message.hidden=!text
    message.querySelector('span').textContent=text
    message.classList.toggle('cpe-error',error)
    reload.hidden=!conflict
    if(text)page.scrollTop=0
  }
  function values(){
    return Object.fromEntries(fields.map(([key])=>[key,form.elements[key].value.trim()]))
  }
  function render(){
    const current=values()
    dirty=fields.some(([key])=>current[key]!==club.profile[key])
    save.disabled=busy||!dirty||conflict
    for(const counter of form.querySelectorAll('[data-length]')){
      counter.textContent=form.elements[counter.dataset.length].value.length
    }
    const expanded=preview.querySelector('details[open]')
    preview.innerHTML=clubCard(ctx,{...club,profile:{...club.profile,...current}},{joined:false})
    const details=preview.querySelector('details')
    if(expanded&&details)details.open=true
  }
  function load(target){
    club=target
    picker.value=club.id
    const {profile}=club
    for(const [key] of fields)form.elements[key].value=profile[key]
    q('.cpe-meta').textContent=profile.updatedAt?
      `${profile.updatedBy==='M004'?'后台管理员':'俱乐部负责人'}于 ${profile.updatedAt.slice(0,16)} 更新`:
      '首次编辑 · 可填写或修改下方的公开信息'
    conflict=false
    status()
    render()
  }
  function setBusy(value){
    busy=value
    form.inert=busy
    back.disabled=reload.disabled=busy
    save.disabled=busy||!dirty||conflict
  }
  function discardThen(task){
    if(busy)return
    if(!dirty)return task()
    confirm.querySelector('p').textContent=`${club.name}的修改尚未保存，放弃后将无法恢复。`
    q('[data-profile-discard]').onclick=()=>{confirm.close();task()}
    confirm.showModal()
  }
  async function read(id){
    setBusy(true)
    try{
      const latest=await ctx.fresh()
      const target=latest.clubs.find(c=>c.id===id)
      if(!target?.profile)throw Error('暂时无法读取该俱乐部资料，请稍后重试。')
      load(target)
      page.scrollTop=0
    }catch(err){status(err.message,true)}
    finally{setBusy(false)}
  }
  picker.onchange=()=>{
    const id=picker.value
    picker.value=club.id
    if(id!==club.id)discardThen(()=>read(id))
  }
  reload.onclick=()=>discardThen(()=>read(club.id))
  form.oninput=e=>{
    if(e.target===picker)return
    if(!conflict)status()
    render()
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(busy||!dirty||conflict)return
    setBusy(true)
    save.textContent='保存中…'
    try{
      const {profile}=await ctx.act('clubProfile.save',{clubId:club.id,version:club.profile.version,...values()})
      load({...club,profile:{...club.profile,...profile}})
      status(`${club.name}资料已保存，会员端已更新。`)
    }catch(err){
      conflict=err.status===409
      status(conflict?'该俱乐部的资料已被其他人修改。请先复制需要保留的内容，再加载最新资料。':err.message,true)
      return
    }finally{
      save.textContent='保存修改'
      setBusy(false)
    }
    try{await ctx.refresh()}
    catch{status('资料已保存，请刷新页面查看最新内容。')}
  }
  const leave=()=>discardThen(()=>page.close())
  const beforeUnload=e=>{
    if(dirty){e.preventDefault();e.returnValue=true}
  }
  back.onclick=leave
  q('[data-profile-stay]').onclick=()=>confirm.close()
  page.oncancel=e=>{e.preventDefault();leave()}
  page.onclose=()=>{
    window.removeEventListener('beforeunload',beforeUnload)
    page.remove()
  }
  load(club)
  document.body.append(page)
  page.showModal()
  window.addEventListener('beforeunload',beforeUnload)
}
