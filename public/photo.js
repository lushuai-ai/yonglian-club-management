// 负责人「拍一张」报备小活动。图片先在本机压缩，去掉原文件名和拍摄信息，再交给服务端识别。
import {thumbnail} from './event-extra.js'
const camera='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5a2 2 0 0 1 2-2h2.6l1.6-2.4h5.6l1.6 2.4H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="13" r="3.8"/></svg>'
let ctx,fab,box,input,image,counted,turn=0
const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10)
const part=name=>box.querySelector('[data-p='+name+']')
const state=name=>{box.dataset.state=name}

function form(r={}){
  const {esc,data}=ctx,date=r.date||today()
  counted=r.people??null
  const field=(name,label,value,attrs='')=>`<label><span>${label}</span><input name="${name}" value="${esc(value||'')}" ${attrs}></label>`
  part('body').innerHTML=`<form>
    <div class="ph-count ${r.clear?'':'ph-check'}">
      <div><b>${counted===null?'来了几个人？':r.clear?'照片里数到':'照片里大约'}</b><small>${counted===null?'请填写到场人数':r.clear?'不对可以改':'有人被挡住或看不清，请核对'}</small></div>
      <button type="button" data-step="-1" aria-label="减一人">−</button>
      <input name="participants" inputmode="numeric" maxlength="5" required aria-label="到场人数" value="${counted??''}"><em>人</em>
      <button type="button" data-step="1" aria-label="加一人">＋</button>
    </div>
    ${r.tools?.length?`<p class="ph-tools">看到了 ${r.tools.map(x=>'<i>'+esc(x)+'</i>').join('')}</p>`:''}
    <label><span>俱乐部</span><select name="clubId" required><option value="">请选择</option>${data.clubs.filter(c=>c.id===data.managedClubId).map(c=>`<option value="${esc(c.id)}" selected>${esc(c.name)}</option>`).join('')}</select></label>
    ${field('name','活动名称',r.name,'maxlength="100" required')}
    <div class="ph-pair">${field('date','哪天办的',date,`type="date" required min="2026-01-01" max="${today()}"`)}${field('location','地点',r.place,'maxlength="160"')}</div>
    <label><span>记一句</span><textarea name="recap" rows="2" maxlength="1000">${esc(r.recap||'')}</textarea></label>
    <p class="ph-error" role="alert" hidden></p>
    <button class="ph-main">确认报备</button>
    <p class="ph-note">没花钱的小活动用这里。有费用的请走“活动申请”。</p>
  </form>`
}
function complain(text){
  const e=box.querySelector('.ph-error')
  e.textContent=text;e.hidden=false;e.scrollIntoView({block:'nearest'})
}
async function pick(file){
  if(!file)return
  const mark=++turn
  try{image=await thumbnail(file)}
  catch(err){return ctx.toast(err.name==='InvalidStateError'?'无法读取这张图片':err.message)}
  if(mark!==turn)return
  // 拍摄信息已去掉，只借文件时间猜一下日期，负责人可以改。
  const taken=new Date(file.lastModified+8*3600000).toISOString().slice(0,10)
  const date=taken.startsWith('2026-')&&taken<=today()?taken:today()
  part('img').src=image
  part('title').textContent='正在看照片…'
  part('body').innerHTML='<p class="ph-note">只数人数，不认人</p>'
  state('read')
  if(!box.open)box.showModal()
  try{
    const result=await ctx.act('photo.read',{image})
    if(mark!==turn||!box.open)return
    part('title').textContent=result.activity?'看看对不对':'没看出是什么活动'
    form({...result,date})
  }catch(err){
    if(mark!==turn||!box.open)return
    part('title').textContent=err.message
    form({date})
  }
  state('form')
}
async function submit(target,another=false){
  const values=Object.fromEntries(new FormData(target)),n=Number(values.participants)
  if(!/^\d+$/.test(values.participants)||n<1)return complain('请填写到场人数')
  const button=target.querySelector('.ph-main'),mark=turn
  button.disabled=true
  try{
    const r=await ctx.act('photo.report',{...values,participants:n,counted,image,another})
    if(mark!==turn)return
    if(r.same){
      complain('这家俱乐部当天已经有“'+r.same.name+'”（'+r.same.status+'）。')
      button.textContent='是另一场，照样报备'
      button.dataset.another='1'
      return
    }
    part('title').textContent='报备好了'
    part('body').innerHTML=`<p class="ph-done"><b>${ctx.esc(r.name)}</b>${ctx.esc(r.clubName)} · ${r.participants} 人</p><p class="ph-note">总部看板上已经能看到这一场</p><button class="ph-main" type="button" data-p="again">再拍一张</button>`
    state('done')
    await ctx.refresh()
  }catch(err){complain(err.message)}
  finally{button.disabled=false}
}
function build(){
  fab=document.createElement('button')
  fab.type='button';fab.className='vo-fab ph-fab';fab.innerHTML=camera+'<span>拍一张报备</span>'
  // 手机上直接给“拍照 / 相册”选择，不强制相机，办完再补也可以。
  input=document.createElement('input')
  input.type='file';input.accept='image/jpeg,image/png,image/webp';input.hidden=true
  box=document.createElement('dialog')
  box.className='ph';box.setAttribute('aria-label','拍照报备活动')
  box.innerHTML=`<button class="ph-close" type="button" data-p="close" aria-label="关闭">×</button>
    <figure><img data-p="img" alt="活动现场照片"><button type="button" data-p="retake">换一张</button></figure>
    <div class="ph-side"><h2 data-p="title" aria-live="polite"></h2><div data-p="body"></div></div>`
  document.body.append(fab,input,box)
  fab.onclick=()=>input.click()
  input.onchange=()=>{const [file]=input.files;input.value='';pick(file)}
  box.addEventListener('close',()=>{turn++;image=null})
  box.onclick=e=>{
    const b=e.target.closest('button')
    if(!b)return
    if(b.dataset.p==='close')box.close()
    if(['retake','again'].includes(b.dataset.p))input.click()
    if(b.dataset.step){
      const n=box.querySelector('[name=participants]')
      n.value=Math.max(1,(Number(n.value)||0)+Number(b.dataset.step))
    }
  }
  box.addEventListener('submit',e=>{
    e.preventDefault()
    submit(e.target,!!e.target.querySelector('.ph-main').dataset.another)
  })
  // 改了俱乐部或日期，要重新核对是不是同一场。
  box.addEventListener('change',e=>{
    const b=box.querySelector('.ph-main')
    if(['clubId','date'].includes(e.target.name)&&b?.dataset.another){delete b.dataset.another;b.textContent='确认报备';box.querySelector('.ph-error').hidden=true}
  })
}
export function mountPhoto(next){
  ctx=next
  if(!fab)build()
}
// H5 页有自己的相机入口，不需要浮动按钮。
export function reportPhoto(next,file){
  mountPhoto(next)
  fab.hidden=true
  return pick(file)
}
