// Small local-only copy. Re-encoding also drops the original file name and camera metadata.
async function photo(file){
  if(!file || !['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('请选择 JPG、PNG 或 WebP 图片')
  if(file.size>8*1024*1024)throw Error('请选择 8 MB 以内的图片')
  const bmp=await createImageBitmap(file)
  const ratio=Math.min(1,1280/Math.max(bmp.width,bmp.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(ratio*bmp.width))
  canvas.height=Math.max(1,Math.round(ratio*bmp.height))
  const g=canvas.getContext('2d')
  g.fillStyle='white'
  g.fillRect(0,0,canvas.width,canvas.height)
  g.drawImage(bmp,0,0,canvas.width,canvas.height)
  bmp.close()
  const image=canvas.toDataURL('image/jpeg',0.8)
  if(image.length>900000)throw Error('压缩后仍超过大小限制，请使用较小的样本')
  return image
}
export function coachExtras({data,esc}){
  const {coach}=data
  const progress=(label,n,target)=>`<div class="coach-line"><div class="yl-row"><span>${label}</span><b>${n} / ${target||'未设目标'}</b></div>${target>0?`<progress value="${n}" max="${target}"></progress>`:''}</div>`
  return `<div class="yl-heading"><h2>年度任务</h2><small>演示目标 · 2026</small></div>
    <section class="yl-card coach-extra">
      ${progress('授课场次',coach.completedSessions??coach.sessions,coach.targetSessions)}
      ${progress('教师课时',coach.completedHours??coach.hours,coach.targetHours)}
    </section>
    <details class="yl-card coach-extra" id="coach-credentials">
      <summary>我的证书 <small>${coach.certificates.length} 份</small></summary>
      ${coach.certificates.map(r=>`<details class="coach-file"><summary data-file="${r.id}">${esc(r.name)}</summary></details>`).join('')}
      <p>只选用虚构样本，请勿上传真实证件。图片保存在本机演示库，恢复样本时清除。</p>
      <label>证书名称<input type="text" name="certificate-title" maxlength="60" placeholder="例如：合唱指导培训结业证（演示）"></label>
      <label>样本图片<input type="file" name="certificate-file" accept="image/jpeg,image/png,image/webp"></label>
      <button type="button" class="yl-btn soft" id="coach-upload">保存演示证书</button>
    </details>`
}
export function bindCoach(root,api){
  const wrap=root.querySelector('#coach-credentials')
  if(!wrap)return
  wrap.querySelectorAll('[data-file]').forEach(btn=>btn.addEventListener('click',async()=>{
    if(btn.parentElement.querySelector('img'))return
    try{
      const {image}=await api.act('viewCertificate',{id:Number(btn.dataset.file)})
      const i=new Image()
      i.src=image;i.alt='演示证书样本'
      btn.parentElement.appendChild(i)
    }catch(e){api.toast(e.message)}
  }))
  const save=wrap.querySelector('#coach-upload')
  save.onclick=async()=>{
    save.disabled=true
    try{
      const name=wrap.querySelector('[name="certificate-title"]').value.trim()
      if(!name)throw Error('请填写演示证书名称')
      const image=await photo(wrap.querySelector('input[type="file"]').files[0])
      await api.act('certificate',{name,image})
      await api.refresh()
      const box=root.querySelector('#coach-credentials')
      if(box){box.open=true;box.scrollIntoView({block:'center'})}
      api.toast('已保存至本机演示库')
    }catch(e){api.toast(e.name==='InvalidStateError'?'无法读取图片':e.message)}
    finally{save.disabled=false}
  }
}
