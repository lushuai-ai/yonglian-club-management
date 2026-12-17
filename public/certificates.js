import {thumbnail} from './event-extra.js'

function modal(title,body){
  const dialog=document.createElement('dialog')
  dialog.className='cert-modal'
  dialog.setAttribute('aria-labelledby','cert-title')
  dialog.innerHTML=`<header><h2 id="cert-title">${title}</h2><button type="button" data-cert-close aria-label="关闭">×</button></header>${body}`
  dialog.onclick=e=>{if(e.target.closest('[data-cert-close]'))dialog.close()}
  dialog.onclose=()=>dialog.remove()
  document.body.append(dialog)
  return dialog
}

export async function viewCertificate(ctx,record){
  try{
    const {image}=await ctx.act('certificate.view',{id:record.id})
    const dialog=modal(ctx.esc(record.name),'<img alt="证书照片">')
    dialog.classList.add('cert-preview')
    dialog.querySelector('img').src=image
    dialog.showModal()
  }catch(err){ctx.toast(err.message)}
}

function formDialog(ctx,title,fields,submit,message,save){
  const dialog=modal(title,`<form autocomplete="off">${fields}
    <p role="alert" hidden></p>
    <footer><button type="button" data-cert-close>取消</button><button type="submit">${submit}</button></footer>
  </form>`)
  const form=dialog.querySelector('form')
  const error=form.querySelector('[role=alert]')
  dialog.oncancel=e=>{if(form.inert)e.preventDefault()}
  form.onsubmit=async e=>{
    e.preventDefault()
    if(form.inert)return
    form.inert=true
    dialog.querySelector('header button').disabled=true
    error.hidden=true
    try{
      await save(new FormData(form))
    }catch(err){
      error.textContent=err.message
      error.hidden=false
      error.scrollIntoView({block:'nearest'})
      form.inert=false
      dialog.querySelector('header button').disabled=false
      return
    }
    dialog.close('saved')
    try{await ctx.refresh();ctx.toast(message)}
    catch{ctx.toast(message+'，请刷新页面查看')}
  }
  return {form,open:()=>new Promise(resolve=>{
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='saved'),{once:true})
    dialog.showModal()
  })}
}

export function deleteCertificate(ctx,record){
  const club=ctx.data.clubs.find(c=>c.id===record.clubIds[0])
  return formDialog(ctx,'删除证书',`<p>确认删除${ctx.esc(record.personName)}在${ctx.esc(club?.name)}登记的「${ctx.esc(record.name)}」？删除后，俱乐部和管理员也将无法查看。此操作无法撤销。</p>`,
    '确认删除','证书已删除',()=>ctx.act('certificate.delete',{id:record.id})).open()
}

export function editCertificate(ctx,{record,personId,clubId}={}){
  const {data,esc}=ctx
  const admin=ctx.role==='M004'
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  const active=data.memberships.filter(m=>(!m.join_date||m.join_date<=today)&&(!m.leave_date||m.leave_date>=today))
  const initialClub=record?.clubIds[0]||clubId
  const initialMember=record?.personId||personId
  const title=record?'编辑证书':admin?'登记证书':'添加证书'
  const {form,open}=formDialog(ctx,title,`
    <p>${admin?'保存后，对应俱乐部负责人和关联会员可查看。':'请从已加入的俱乐部中选择。保存后，该俱乐部负责人和管理员可查看。'}</p>
    ${admin?'<label>持证人<select name="holder" required></select></label>':''}
    <label>对应俱乐部<select name="clubId" required></select></label>
    <label>证书名称<input name="name" required maxlength="60" placeholder="例如 三级社会体育指导员" value="${esc(record?.name)}"></label>
    <div class="cert-fields">
      <label>发证单位 <small>选填</small><input name="issuer" maxlength="80" placeholder="填写发证单位" value="${esc(record?.issuer)}"></label>
      <label>发证日期 <small>选填</small><input name="issued" type="date" value="${esc(record?.issued)}"></label>
    </div>
    <label>证书照片 <small>选填</small>
      <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="cert-hint">
    </label>
    ${record?.hasImage?'<label class="cert-remove"><input type="checkbox" name="remove">移除原照片</label>':''}
    <small id="cert-hint">${record?.hasImage?'可选择新照片替换原照片。':''}本机演示请使用 8 MB 以内的 JPG、PNG 或 WebP 样本。</small>`,
    '保存证书','证书已保存',async fields=>{
      const payload={id:record?.id,clubId:fields.get('clubId'),name:fields.get('name'),
        issuer:fields.get('issuer'),issued:fields.get('issued')}
      if(admin){
        const holder=fields.get('holder')
        if(holder.startsWith('profile:'))payload.profileId=holder.slice(8)
        else payload.personId=holder
      }
      const file=fields.get('photo')
      if(file.name)payload.image=await thumbnail(file)
      else if(fields.has('remove'))payload.image=null
      await ctx.act('certificate.save',payload)
    })

  const {holder,clubId:clubs,photo,remove}=form.elements
  if(remove)photo.onchange=()=>{remove.disabled=!!photo.files.length}
  function chooseClubs(){
    const id=admin?holder.value:ctx.personId
    const joined=new Set(active.filter(m=>m.person_id===id).map(m=>m.club_id))
    const options=data.clubs.filter(c=>joined.has(c.id)||id.startsWith('profile:'))
    const placeholder=options.length?'请选择俱乐部':id?'暂无有效会籍':'请先选择持证人'
    const before=clubs.value||initialClub
    clubs.replaceChildren(new Option(placeholder,''),...options.map(c=>new Option(c.name,c.id)))
    if(options.some(c=>c.id===before))clubs.value=before
    else if(options.length===1)clubs.value=options[0].id
  }
  if(admin){
    holder.add(new Option('请选择会员或档案',''))
    function group(label,items){
      const group=document.createElement('optgroup')
      group.label=label
      for(const [id,name] of items)group.append(new Option(name,id))
      if(group.children.length)holder.append(group)
    }
    const members=new Set(active.filter(m=>!initialClub||m.club_id===initialClub).map(m=>m.person_id))
    group('会员',data.people.filter(p=>members.has(p.id)||p.id===initialMember).map(p=>[p.id,p.id+' · '+p.name]))
    group('未绑定会员的档案',data.trainingHub.coaches.filter(c=>!c.linked).map(c=>['profile:'+c.id,c.name]))
    holder.value=initialMember||(record?.profileId?'profile:'+record.profileId:'')
    holder.onchange=chooseClubs
  }
  chooseClubs()
  return open()
}
