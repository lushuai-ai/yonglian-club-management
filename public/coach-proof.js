import {thumbnail} from './event-extra.js'

export function finishLabel(t,separator=''){
  if(t.completed)return '补交教练'+separator+'打卡照片'
  return t.coachId||t.teachingUnit?'结束训练'+separator+'并提交凭证':'结束训练'
}

// The session owns the proof. A historical supplement must never complete the session twice.
export async function finishTraining(ctx,t){
  if(ctx.role!=='M002')throw Error('请由负责人完成本场训练')
  if(!t||t.coachProof||t.cancelledAt)throw Error('场次已变更，请刷新后查看')
  const sessionId=t.id
  if(!t.coachId&&!t.teachingUnit){
    if(t.completed)throw Error('该训练已完成')
    if(!window.confirm(`确认结束「${t.title}」？\n${t.date} ${t.slot}，已签到 ${t.attendances} 人。结束后将停止签到。`))return
    await ctx.act('training.complete',{sessionId})
    return '自主训练已结束'
  }
  const expectedName=t.coachId?(t.coachName||ctx.data.trainingHub.coaches.find(c=>c.id===t.coachId)?.name):''
  if(t.coachId&&!expectedName)throw Error('未找到排课教练，请刷新后核对场次')
  const saved=await requestCoachProof(ctx,{
    title:t.title,when:[`${t.date} ${t.time||t.slot} · ${t.hours} 课时`,t.teachingUnit].filter(Boolean).join(' · '),
    expectedName,submitLabel:finishLabel(t),
    onSubmit:coachProof=>ctx.act(t.completed?'training.attachProof':'training.complete',{sessionId,coachProof})
  })
  if(!saved)return
  if(t.completed)return '凭证已补交，已记录的课时保持不变'
  return t.coachId?`训练已完成，计入教练授课 ${t.hours} 课时`:'训练已完成，已保存单位授课凭证'
}

export function confirmTrainingCancellation(t){
  const notices=t.notified?'会员将收到本场取消通知。':'本场尚未通知会员。'
  const attendance=t.attendances?`\n已有 ${t.attendances} 人签到。记录将保留，出勤和积分会撤销。`:''
  return window.confirm(`确认取消「${t.title}」？\n${t.date}  ${t.slot}  ${t.location}\n仅释放本场的场地，其他时段和日期照常训练。${notices}${attendance}`)
}

function sheet(ctx,title,caption,content){
  const d=document.createElement('dialog')
  d.className='cp-proof'
  d.setAttribute('aria-label',title)
  d.innerHTML=`<header><h2>${ctx.esc(title)}</h2><button type="button" data-close aria-label="关闭">×</button></header>
    <div class="cp-caption">${ctx.esc(caption)}</div>${content}`
  d.querySelector('[data-close]').onclick=()=>d.close()
  d.onclose=()=>d.remove()
  document.body.append(d)
  d.showModal()
  return d
}
function requestCoachProof(ctx,{title,when,expectedName='',submitLabel,onSubmit}){
  const d=sheet(ctx,'教练签到凭证',[title,when].filter(Boolean).join(' · '),`<form>
    <label class="cp-name">教练姓名<input name="coachName" required maxlength="60" autocomplete="off"
      placeholder="填写到场教练的姓名" value="${ctx.esc(expectedName)}" ${expectedName?'readonly':''}></label>
    <label class="cp-upload">教练打卡照片
      <input type="file" accept="image/jpeg,image/png,image/webp" required>
      <span><img alt="打卡照片预览" hidden><b>＋ 上传打卡照片</b></span>
    </label>
    <p>请上传本场教练的现场打卡照片，支持 8 MB 以内的 JPG、PNG 或 WebP。仅负责人和管理员可查看。</p>
    <p role="alert" hidden></p>
    <footer><button type="button" data-cancel>取消</button><button type="submit" disabled>${ctx.esc(submitLabel)}</button></footer>
    </form>`)
  const get=selector=>d.querySelector(selector)
  const input=get('[type=file]'),submit=get('[type=submit]'),preview=get('img'),name=get('[name=coachName]')
  let image='',busy=false,version=0
  function error(message=''){
    get('[role=alert]').textContent=message
    get('[role=alert]').hidden=!message
  }
  function validate(){
    submit.disabled=busy||!image||!name.value.trim()
  }
  name.oninput=validate
  input.onchange=async()=>{
    const file=input.files[0]
    if(!file)return
    const current=++version
    image=''
    validate()
    error()
    preview.hidden=true
    get('.cp-upload b').textContent='正在处理照片…'
    try{
      const jpg=await thumbnail(file)
      if(current!==version)return
      image=jpg
      preview.src=jpg
      preview.hidden=false
      get('.cp-upload b').textContent='更换照片'
    }catch(err){
      if(current!==version)return
      input.value=''
      get('.cp-upload b').textContent='＋ 重新上传打卡照片'
      error(err.name==='InvalidStateError'?'照片无法读取，请重新选择':err.message)
    }
    validate()
  }
  get('[data-cancel]').onclick=()=>d.close()
  d.oncancel=e=>{if(busy)e.preventDefault()}
  get('form').onsubmit=async e=>{
    e.preventDefault()
    if(submit.disabled||busy)return
    busy=true
    error()
    const controls=d.querySelectorAll('input,button')
    controls.forEach(el=>el.disabled=true)
    submit.textContent='正在提交…'
    try{
      await onSubmit({name:name.value.trim(),image})
      d.close('saved')
    }catch(err){
      busy=false
      controls.forEach(el=>el.disabled=false)
      submit.textContent=submitLabel
      error(err.message)
      validate()
    }
  }
  return new Promise(resolve=>d.addEventListener('close',()=>resolve(d.returnValue==='saved'),{once:true}))
}
export async function viewCoachProof(ctx,{kind,id,title}){
  try{
    const {name,at,by,image,demoImage}=await ctx.act('coachProof.view',{kind,id})
    const who=ctx.roles[by]?.name||'负责人'
    const d=sheet(ctx,'教练签到凭证',title,`<div class="cp-record">
      <strong>${ctx.esc(name)}</strong><p>${ctx.esc(who)} 提交于 ${ctx.esc(at)}</p>
      ${demoImage===true?'<p><strong class="yl-tag violet">AI 生成 · 演示图片</strong></p>':''}
      <img alt="教练打卡照片"></div>`)
    d.querySelector('img').src=image
  }catch(err){ctx.toast(err.message)}
}
