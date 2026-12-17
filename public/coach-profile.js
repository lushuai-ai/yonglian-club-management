const fields=[
  ['height','身高','cm',300],
  ['weight','体重','kg',600],
  ['age','年龄','岁',130]
]
const spark=`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
  <path d="M10 4c1.1 6.5 2.6 8 9 9-6.4 1-7.9 2.5-9 9-1.1-6.5-2.6-8-9-9 6.4-1 7.9-2.5 9-9Z"/><path d="M19 2v6m-3-3h6"/>
</svg>`

export function profileCard({role,data,esc}){
  if(role!=='M001')return ''
  const p=data.coachProfile
  return `<section class="acp-card" aria-labelledby="acp-heading">
    <div><h2 id="acp-heading">${spark}AI教练 · 个人资料</h2>
      ${p?'':'<p>填写身体信息，帮助 AI教练推荐活动和训练。</p>'}</div>
    <button type="button" data-coach-profile aria-haspopup="dialog">${p?'修改资料':'填写资料'}</button>
    ${p?`<dl>${[...fields,['gender','性别','']].map(([key,label,unit])=>
      `<div><dt>${label}</dt><dd>${esc(p[key])}${unit?` <small>${unit}</small>`:''}</dd></div>`).join('')}</dl>`:''}
  </section>`
}

function editProfile(ctx,onSaved){
  const p=ctx.data.coachProfile
  const d=document.createElement('dialog')
  d.className='acp-editor'
  d.setAttribute('aria-labelledby','acp-title')
  d.innerHTML=`<header><h2 id="acp-title">AI教练 · 个人资料</h2>
    <button type="button" data-close aria-label="关闭">×</button></header>
    <form autocomplete="off">
      <div class="acp-numbers">${fields.map(([key,label,unit,max])=>`<label>${label}
        <span><input type="number" name="${key}" aria-label="${label}（${unit}）" required max="${max}"
          ${key==='age'?'inputmode="numeric" min="1" step="1"':'inputmode="decimal" min="0.1" step="0.1"'}
          value="${ctx.esc(p?.[key]??'')}">${unit}</span></label>`).join('')}</div>
      <fieldset><legend>性别</legend>
        <div class="acp-options">${['男','女','其他','不透露'].map(value=>`<label>
          <input type="radio" name="gender" value="${value}" required ${p?.gender===value?'checked':''}>
          <span>${value}</span></label>`).join('')}</div>
      </fieldset>
      <p>资料保存在本机。仅当你主动向外部 AI 发送咨询时，这四项资料才会随问题一起发送。</p>
      <footer>${p?'<button type="button" data-remove>删除资料</button>':''}
        <button type="button" data-cancel>取消</button><button type="submit">保存资料</button></footer>
    </form>
    <div class="acp-confirm" hidden>
      <p>删除后，AI教练将无法使用这份资料。再次使用时需要重新填写。</p>
      <footer><button type="button" data-keep>保留资料</button><button type="button" data-delete>确认删除</button></footer>
    </div>
    <p role="alert" hidden></p>`
  const q=selector=>d.querySelector(selector)
  const form=q('form'),confirm=q('.acp-confirm'),error=q('[role=alert]')
  let busy=false
  function showConfirm(yes){
    form.hidden=yes
    confirm.hidden=!yes
    error.hidden=true
    q('h2').textContent=yes?'删除个人资料？':'AI教练 · 个人资料'
    q(yes?'[data-keep]':'[data-remove]').focus()
  }
  async function save(clear=false){
    if(busy)return
    const profile=clear?null:Object.fromEntries(new FormData(form))
    if(profile)for(const [key] of fields)profile[key]=Number(profile[key])
    busy=true
    error.hidden=true
    const controls=d.querySelectorAll('input,button')
    controls.forEach(el=>el.disabled=true)
    try{
      if(clear)await ctx.act('coach.profile.clear')
      else await ctx.act('coach.profile.save',{profile})
    }catch(err){
      error.textContent=err.message
      error.hidden=false
      busy=false
      controls.forEach(el=>el.disabled=false)
      return
    }
    d.close()
    try{
      await ctx.refresh()
      if(!clear)await onSaved?.()
      ctx.toast(clear?'个人资料已删除':'个人资料已保存')
    }catch{ctx.toast('资料已更新，请刷新页面查看')}
  }
  q('[data-close]').onclick=q('[data-cancel]').onclick=()=>d.close()
  if(p){
    q('[data-remove]').onclick=()=>showConfirm(true)
    q('[data-keep]').onclick=()=>showConfirm(false)
    q('[data-delete]').onclick=()=>save(true)
  }
  form.onsubmit=e=>{e.preventDefault();save()}
  d.oncancel=e=>{if(busy)e.preventDefault()}
  d.onclose=()=>d.remove()
  document.body.append(d)
  d.showModal()
}

export function bindProfile(root,ctx,{open=false,onSaved}={}){
  const button=root.querySelector('[data-coach-profile]')
  if(ctx.role!=='M001'||!button)return
  button.onclick=()=>editProfile(ctx)
  if(open)editProfile(ctx,onSaved)
}
