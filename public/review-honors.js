import {thumbnail,view} from './event-extra.js'
import {HONOR_LEVELS} from './activity-types.js'

export async function viewHonor(ctx,id){
  const honor=ctx.data.honors.find(h=>h.id===id)
  const {image}=await ctx.act('honor.view',{id})
  view(image,honor?.name||'荣誉证书')
}

function audience({data,esc},event){
  if(!event)return ''
  if(event.status!=='已归档'){
    const n=event.signups.filter(r=>r.attended&&r.status==='已报名').length
    return `<p class="rh-info">已确认到场 ${n} 人。签到或经负责人确认到场的会员可以在「回顾」中查看荣誉和证书。</p>`
  }
  // The ledger contains attendance totals only. Never assume the whole club participated.
  const members=new Set(data.memberships.filter(m=>event.club_ids.includes(m.club_id)).map(m=>m.person_id))
  const own=new Set(data.memberships.filter(m=>m.club_id===data.managedClubId).map(m=>m.person_id))
  const last=data.honors.find(h=>h.activity_id===event.id&&h.participant_ids)
  const selected=new Set(last?.participant_ids)
  const rank=p=>selected.has(p.id)?2:own.has(p.id)?1:0
  const people=data.people.filter(p=>members.has(p.id)).sort((a,b)=>rank(b)-rank(a))
  return `<div class="rh-people">
    <label class="yl-field"><span>确认参与会员 <small data-count>已选 ${selected.size} 人</small></span>
      <input type="search" placeholder="搜索姓名或会员编号" aria-label="搜索参与会员"></label>
    <div class="rh-list">${people.map(p=>`<label>
      <input type="checkbox" name="participant_ids" value="${esc(p.id)}" ${selected.has(p.id)?'checked':''}>
      <span>${esc(p.name)} <small>${esc(p.id)}</small></span></label>`).join('')}
      <p hidden class="yl-note">未找到匹配的会员</p></div>
    <p class="yl-note">${last?'已带入上次确认的名单，请核对。':'历史台账只有人数，请勾选实际参与会员。'}只有勾选的会员能看到这项荣誉和证书。</p>
  </div>`
}

export function openHonor(ctx,root,candidates,filter){
  const events=candidates.filter(e=>!e.isTeachingRecord)
  if(!events.length)return ctx.toast('本俱乐部暂无已结束或已归档的活动可关联')
  const {data,esc}=ctx
  const club=data.clubs.find(c=>c.id===data.managedClubId)
  const dialog=document.createElement('dialog')
  dialog.className='rh-dialog'
  dialog.setAttribute('aria-labelledby','rh-title')
  dialog.innerHTML=`<form>
    <header><h2 id="rh-title">填写荣誉</h2><span>${esc(club.name)}</span>
      <button type="button" aria-label="关闭" data-close>×</button></header>
    <div class="rh-scroll"><fieldset>
      <label class="yl-field"><span>关联活动</span>
        <select required name="id"><option value="">请选择已结束或已归档的活动</option>
          ${events.map(e=>`<option value="${esc(e.id)}">${esc(e.date||e.start_date||e.year)} · ${esc(e.name)}</option>`).join('')}
        </select>
      </label>
      <div data-audience></div>
      <label class="yl-field"><span>奖项名称</span><input required name="name" maxlength="100" placeholder="如 群众合唱大赛一等奖"></label>
      <div class="yl-pair">
        <label class="yl-field"><span>获奖日期</span><input type="date" required name="date" min="1900-01-01" max="2099-12-31"></label>
        <label class="yl-field"><span>奖项级别 <small>选填</small></span>
          <select name="level"><option value="">未分级</option>${HONOR_LEVELS.map(k=>'<option>'+k+'</option>').join('')}</select></label>
      </div>
      <div class="yl-pair rh-organizations">
        <label class="yl-field"><span>授奖单位</span><input required name="issuer" maxlength="100" placeholder="填写授奖单位全称"></label>
        <label class="yl-field"><span>获奖集体</span><input name="recipient_org" maxlength="100" value="${esc(club.name)}"></label>
      </div>
      <div class="rh-file">
        <label><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="上传证书照片">
          <img hidden alt="证书预览"><span><b>＋ 上传证书照片</b><small>选填 · JPG、PNG 或 WebP，最大 8 MB</small></span></label>
        <button type="button" class="yl-link" data-remove hidden>移除</button>
      </div>
    </fieldset></div>
    <footer><p role="alert" hidden></p><button type="submit" class="yl-btn">保存荣誉</button></footer>
  </form>`
  const get=sel=>dialog.querySelector(sel)
  const form=get('form'),choose=get('select[name=id]'),panel=get('[data-audience]')
  const submit=get('[type=submit]'),file=get('[type=file]'),preview=get('img'),remove=get('[data-remove]')
  const error=get('[role=alert]')
  const warn=msg=>{error.textContent=msg;error.hidden=!msg}
  let image,processing=false,saving=false
  choose.onchange=()=>{
    const event=events.find(e=>e.id===choose.value)
    panel.innerHTML=audience(ctx,event)
    get('[name=date]').value=event?.endDate||event?.end_date||event?.date||event?.start_date||''
    warn('')
  }
  panel.oninput=e=>{
    if(e.target.type==='search'){
      const query=e.target.value.trim().toLowerCase()
      const rows=[...panel.querySelectorAll('.rh-list label')]
      for(const row of rows)row.hidden=!row.textContent.toLowerCase().includes(query)
      get('.rh-list p').hidden=rows.some(row=>!row.hidden)
    }else{
      get('[data-count]').textContent='已选 '+panel.querySelectorAll(':checked').length+' 人'
      warn('')
    }
  }
  remove.onclick=()=>{
    image=undefined
    preview.removeAttribute('src')
    preview.hidden=remove.hidden=true
    get('.rh-file b').textContent='＋ 上传证书照片'
    warn('')
  }
  file.onchange=async()=>{
    if(!file.files.length||processing)return
    const selected=file.files[0]
    file.value=''
    remove.onclick()
    processing=submit.disabled=file.disabled=true
    get('.rh-file b').textContent='正在处理照片…'
    try{
      image=await thumbnail(selected)
      preview.src=image
      preview.hidden=remove.hidden=false
      get('.rh-file b').textContent='更换证书照片'
    }catch(err){
      get('.rh-file b').textContent='＋ 重新上传证书照片'
      warn(err.name==='InvalidStateError'?'无法读取这张照片，请重新选择':err.message)
    }finally{processing=submit.disabled=file.disabled=false}
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(processing||saving)return
    const fields=new FormData(form)
    const payload=Object.fromEntries(fields)
    if(panel.querySelector('.rh-people')){
      payload.participant_ids=fields.getAll('participant_ids')
      if(!payload.participant_ids.length){
        get('.rh-people input').focus()
        return warn('请至少选择一位实际参与的会员')
      }
    }
    warn('')
    saving=submit.disabled=get('fieldset').disabled=true
    submit.textContent='保存中…'
    let result
    try{
      result=await ctx.act('achievement',{...payload,kind:'honor',image})
    }catch(err){
      saving=submit.disabled=get('fieldset').disabled=false
      submit.textContent='保存荣誉'
      return warn(err.message)
    }
    const {record}=result
    dialog.close()
    if(filter.mode!=='all')filter.mode=record.date.slice(0,4)
    try{
      await ctx.refresh()
      root.querySelector(`[data-honor="${record.id}"]`)?.scrollIntoView({block:'center'})
      ctx.toast('荣誉已保存，参与会员可在「回顾」中查看')
    }catch{ctx.toast('荣誉已保存，请刷新查看最新记录')}
  }
  get('[data-close]').onclick=()=>{if(!saving)dialog.close()}
  dialog.oncancel=e=>{if(saving)e.preventDefault()}
  dialog.onclose=()=>dialog.remove()
  if(events.length===1){
    choose.value=events[0].id
    choose.onchange()
  }
  root.querySelector('.yl').append(dialog)
  dialog.showModal()
}
