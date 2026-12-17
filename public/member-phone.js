const handset=`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
  <path d="M5 3h3l2 5-2.5 2a15 15 0 0 0 6.5 6.5l2-2.5 5 2v3a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2Z"/>
</svg>`

export function phoneCard({role,data,esc}){
  if(role!=='M001')return ''
  const phone=data.myPhone
  return `<section class="mp-card" aria-labelledby="mp-heading">
    <div><h2 id="mp-heading">${handset}报名联系电话</h2>
      <p>${phone?'已填写 · 尾号 '+esc(phone.replace(/\D/g,'').slice(-4)):'选填，用于活动和训练报名。'}</p></div>
    <button type="button" class="yl-btn soft small" data-member-phone aria-haspopup="dialog">${phone?'修改电话':'填写电话'}</button>
  </section>`
}

export function bindPhone(root,ctx){
  if(ctx.role!=='M001')return
  const edit=root.querySelector('[data-member-phone]')
  if(!edit)return
  edit.onclick=()=>editPhone(ctx)
}

function editPhone(ctx){
  const current=ctx.data.myPhone||''
  const dialog=document.createElement('dialog')
  dialog.className='mp-editor'
  dialog.setAttribute('aria-labelledby','mp-title')
  dialog.innerHTML=`<form autocomplete="off">
    <h2 id="mp-title">报名联系电话</h2>
    <p id="mp-info">填写后，仅所报场次的负责人、带队教练和管理员可在报名名单中查看。当前为本机演示，请使用测试号码。</p>
    <label>手机或座机 <small>选填</small>
      <input type="tel" name="phone" maxlength="32" autofocus aria-describedby="mp-info" placeholder="请输入联系电话"></label>
    <p role="alert" hidden></p>
    <footer>
      ${current?'<button type="button" data-clear>清空</button>':''}
      <button type="button" data-cancel>取消</button>
      <button type="submit">保存</button>
    </footer>
  </form>`
  const form=dialog.querySelector('form'),input=form.elements.phone
  const error=form.querySelector('[role=alert]'),submit=form.querySelector('[type=submit]')
  const update=()=>{
    error.hidden=true
    submit.disabled=input.value.trim()===current
    submit.textContent=current&&!input.value.trim()?'确认清空':'保存'
  }
  input.value=current
  input.oninput=update
  update()
  if(current)form.querySelector('[data-clear]').onclick=()=>{
    input.value=''
    update()
    input.focus()
  }
  form.querySelector('[data-cancel]').onclick=()=>dialog.close()
  dialog.oncancel=e=>{if(input.disabled)e.preventDefault()}
  dialog.onclose=()=>dialog.remove()
  form.onsubmit=async e=>{
    e.preventDefault()
    if(submit.disabled)return
    const phone=input.value.trim()
    for(const el of form.elements)el.disabled=true
    try{
      await ctx.act('member.phone',{phone})
    }catch(err){
      for(const el of form.elements)el.disabled=false
      error.textContent=err.message
      error.hidden=false
      input.focus()
      return
    }
    dialog.close()
    try{
      await ctx.refresh()
      ctx.toast(phone?'报名联系电话已保存':'报名联系电话已清空')
    }catch{ctx.toast('联系电话已更新，请刷新页面查看')}
  }
  document.body.append(dialog)
  dialog.showModal()
}
