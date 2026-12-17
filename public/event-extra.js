const kindName=kind=>kind==='voucher'?'结算凭证':'现场照片'
const optionalCount=v=>v==null||v===''?null:Number(v)
const applicationKeys=[
  'activityType','level','organizer','implementer','handler','location','startTime','endDate','endTime','deadline',
  'attendees','plannedParticipants','plannedPerformers','venueId','slot'
]
export function baseFields(order){
  return Object.fromEntries(applicationKeys.map(k=>[k,order?.[k]??'']))
}
export function formFields(d){
  const fields=baseFields(d)
  fields.plannedParticipants=optionalCount(d.plannedParticipants)
  fields.plannedPerformers=optionalCount(d.plannedPerformers)
  return fields
}
export function eventInfo({role,esc,money},e,onlyDetails=false){
  const manager=role==='M004'||role==='M002'
  const timing=[e.startTime,e.endDate && e.endDate!==e.date?e.endDate:'',e.endTime].filter(Boolean).join(' — ')
  const pairs=[
    ['类型与级别',[e.activityType,e.level].filter(Boolean).join(' · ')],
    ['主办组织',e.organizer],['开展单位',e.implementer],
    ['活动时间',timing?e.date+' '+timing:''],
    ['活动地点',[e.venueName,e.slot,e.location].filter(Boolean).join(' · ')],
    ['报名截止',e.deadline?.replace('T',' ')],
    ...(manager?[
      ['经办人',e.handler],['参加人员',e.attendees],
      ['计划参与人数',e.plannedParticipants],['计划演员人数',e.plannedPerformers],
      ['实际参与人数',e.participants],['实际演员人数',e.performers],
      ['获奖情况',e.award],['活动复盘',e.recap]
    ]:[])
  ].filter(([,v])=>v!=null && v!=='')
  const fields=pairs.map(([key,value])=>`<div><dt>${key}</dt><dd>${esc(value)}</dd></div>`).join('')
  const paid=!onlyDetails && manager && e.lines.some(l=>l.actual!=null)
  const files=manager ? e.attachments || [] : []
  if(!fields && !paid && !files.length) return ''
  return `<section class="ye-info">
    ${fields?`<dl>${fields}</dl>`:''}
    ${paid?`<table><thead><tr><th>科目</th><th>批复</th><th>实付</th></tr></thead><tbody>
      ${e.lines.map(l=>`<tr><td>${esc(l.category)}</td><td>¥${money(l.amount)}</td><td class="${l.actual>l.amount?'ye-danger':''}">¥${money(l.actual)}</td></tr>`).join('')}
    </tbody></table>`:''}
    ${files.length?`<div class="ye-files">${files.map((f,i)=>`<button type="button" data-event-file="${f.id}" data-order-id="${esc(e.id)}">查看${kindName(f.kind)} ${i+1}</button>`).join('')}</div>`:''}
  </section>`
}
function view(image,title){
  const dlg=document.createElement('dialog')
  dlg.className='ye-view'
  const close=document.createElement('button')
  close.type='button'
  close.textContent='关闭'
  const img=document.createElement('img')
  img.alt=title
  img.src=image
  dlg.append(img,close)
  document.body.append(dlg)
  dlg.onclose=()=>dlg.remove()
  dlg.onclick=e=>{if(e.target!==img)dlg.close()}
  dlg.showModal()
}
export function bindEventFiles(root,ctx){
  root.querySelectorAll('[data-event-file]').forEach(btn=>{
    btn.onclick=async ev=>{
      ev.stopPropagation()
      btn.disabled=true
      try {
        const {image}=await ctx.act('eventFile',{id:btn.dataset.orderId,fileId:Number(btn.dataset.eventFile)})
        view(image,btn.textContent)
      }catch(err){ctx.toast(err.message)}
      finally{btn.disabled=false}
    }
  })
}
export function venueNote({data,esc},d){
  if(!d.venueId||!d.slot||!d.date) return ''
  const hit=data.leisure?.occupied?.find(o=>o.venueId===d.venueId && o.slot===d.slot && o.date===d.date)
  return hit?`<p class="yl-over">演示排期冲突 · ${esc(hit.name||hit.kind||'该时段已占用')}，请选择其他时段。</p>`:
    '<p class="yl-note">仅核对本地演示排期，提交时再次检查。</p>'
}
export function applicationExtras(ctx,d,field,area){
  const {esc,data}=ctx
  const select=(key,title,opts,empty='请选择')=>`<label class="yl-field"><span>${title}</span>
    <select name="${key}"><option value="">${empty}</option>${opts.map(o=>`<option value="${esc(o.id??o)}" ${(o.id??o)===d[key]?'selected':''}>${esc(o.name??o)}</option>`).join('')}</select></label>`
  const pair=(a,b)=>`<div class="yl-pair">${a}${b}</div>`
  const count='type="number" min="0" max="1000000" inputmode="numeric"'
  const venue=data.leisure?.venues?.length?pair(select('venueId','本地场馆',data.leisure.venues,'不使用场馆排期'),
    select('slot','预约时段',data.leisure.slots)):''
  return `<details class="ye-more" data-extra ${d.openExtras?'open':''}>
    <summary>时间、场地与参加人员 <small>选填</small></summary>
    ${pair(select('activityType','活动类型',['组织','参与','协办','其他']),select('level','活动级别',['国家级','省级','苏州市级','张家港市级','市级','村级','公司级','其他']))}
    ${field('organizer','主办组织',d.organizer,'maxlength="160" placeholder="填写主办方全称"')}
    ${field('implementer','开展单位',d.implementer,'maxlength="160" placeholder="填写负责实施的单位"')}
    ${field('handler','经办人',d.handler,'maxlength="40"')}
    ${pair(field('startTime','开始时间',d.startTime,'type="time"'),field('endTime','结束时间',d.endTime,'type="time"'))}
    ${field('endDate','结束日期（跨天时填写）',d.endDate,'type="date" min="2026-01-01" max="2026-12-31"')}
    ${field('deadline','报名截止（北京时间）',d.deadline,'type="datetime-local" min="2026-01-01T00:00" max="2026-12-31T23:59"')}
    ${field('location','活动地点',d.location,'maxlength="160" placeholder="场地地址或集合地点"')}
    <button type="button" class="yl-link" data-module="venues">查永联文体馆小程序场次 →</button>
    <p class="yl-note">下方仅锁定本地演示排期。实际订场请在微信小程序中完成。</p>
    ${venue}<div id="ye-venue">${venueNote(ctx,d)}</div>
    ${area('attendees','参加人员',d.attendees,2,1200,'可填写人员名单或团队，如一、二声部团员')}
    ${pair(field('plannedParticipants','计划参与人数',d.plannedParticipants,count),field('plannedPerformers','计划演员人数',d.plannedPerformers,count))}
    <p class="yl-note">计划人数与报名名额、保险数量分别填写。</p>
  </details>`
}

export function settlementFields(bill){
  return {award:bill.award,recap:bill.recap,performers:optionalCount(bill.performers),participants:optionalCount(bill.participants),
    attachments:bill.attachments.map(({id,kind,image})=>({id,kind,image}))}
}
function fileList(items){
  return items.map((item,i)=>`<div>
    <button type="button" data-preview="${i}">查看${kindName(item.kind)} ${i+1}</button>
    <button type="button" data-remove-file="${i}">移除</button>
  </div>`).join('')
}
export function settlementExtras(bill,field,area){
  const count='type="number" min="0" max="1000000" inputmode="numeric"'
  const upload=k=>`<label>添加${kindName(k)}<input type="file" data-upload="${k}" accept="image/jpeg,image/webp,image/png" multiple></label>`
  return `<div class="ye-evidence">
    <div class="yl-pair">${upload('voucher')}${upload('photo')}</div>
    <p class="yl-note">仅用演示样本。最多 4 张，图片压缩后保存在本地。</p>
    <div class="ye-file-list">${fileList(bill.attachments)}</div>
  </div>
  <details class="ye-more"><summary>参演人数、获奖与复盘 <small>选填</small></summary>
    <div class="yl-pair">${field('participants','实际参与人数',bill.participants,count)}${field('performers','实际演员人数',bill.performers,count)}</div>
    ${area('award','获奖情况',bill.award,2,300,'结算通过后可登记奖项与获奖人')}
    ${area('recap','活动复盘',bill.recap,3,1000,'为后续复刻保留经验')}
  </details>`
}
export async function thumbnail(file){
  if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>8*1024*1024) throw Error('请选择 8 MB 以内的 JPG、PNG 或 WebP 图片')
  const bmp=await createImageBitmap(file)
  try{
    const canvas=document.createElement('canvas')
    const g=canvas.getContext('2d',{alpha:false})
    for(const max of [1280,960,720]){
      const ratio=Math.min(1,max/Math.max(bmp.width,bmp.height))
      canvas.width=Math.max(1,Math.round(bmp.width*ratio))
      canvas.height=Math.max(1,Math.round(bmp.height*ratio))
      g.fillStyle='#fff'
      g.fillRect(0,0,canvas.width,canvas.height)
      g.drawImage(bmp,0,0,canvas.width,canvas.height)
      const image=canvas.toDataURL('image/jpeg',.78)
      if(image.length<=480000) return image
    }
    throw Error('图片压缩后仍然过大，请选择更小的样本')
  } finally {bmp.close()}
}
export function bindSettlementFiles(root,ctx,bill){
  const panel=root.querySelector('.ye-evidence')
  if(!panel) return
  const list=panel.querySelector('.ye-file-list')
  panel.onchange=async ev=>{
    const input=ev.target
    const files=[...input.files]
    if(!files.length || bill.loading) return
    const submit=root.querySelector('[data-do=settle]')
    try{
      if(files.length+bill.attachments.length>4)throw Error('凭证与现场照片合计最多 4 张')
      submit.disabled=bill.loading=true
      panel.classList.add('ye-loading')
      const additions=[]
      for(const file of files) additions.push({kind:input.dataset.upload,image:await thumbnail(file)})
      bill.attachments.push(...additions)
      list.innerHTML=fileList(bill.attachments)
    }catch(err){ctx.toast(err.name==='InvalidStateError'?'无法读取这张图片':err.message)}
    finally{
      input.value=''
      panel.classList.remove('ye-loading')
      submit.disabled=bill.loading=false
    }
  }
  list.onclick=async ev=>{
    const b=ev.target.closest('button')
    if(!b || bill.loading) return
    if(b.dataset.removeFile!=null){
      bill.attachments.splice(Number(b.dataset.removeFile),1)
      list.innerHTML=fileList(bill.attachments)
    }else{
      const item=bill.attachments[Number(b.dataset.preview)]
      try {
        view(item.image||(await ctx.act('eventFile',{id:bill.id,fileId:item.id})).image,b.textContent)
      }catch(err){ctx.toast(err.message)}
    }
  }
}
