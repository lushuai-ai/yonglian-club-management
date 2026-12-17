const certificateIcon=`<svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  <path d="M11 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v9M6 7h10M6 11h4"/>
  <circle cx="16" cy="14" r="3.5"/><path d="M13.5 17v5l2.5-1.5 2.5 1.5v-5"/>
</svg>`

const own=(ctx,r)=>ctx.role==='M001'&&r.personId===(ctx.personId||ctx.data.personId||ctx.role)
const editable=(ctx,r)=>own(ctx,r)&&r.source==='会员填报'

function holder(r){
  if(r.personId)return [r.personName,r.personId].filter(Boolean).join(' · ')
  const name=r.personName||'匿名档案'
  return [name,r.profileId&&!name.includes(r.profileId)&&r.profileId,'未关联会员'].filter(Boolean).join(' · ')
}

function certificateList(ctx,records){
  const {data,esc,role}=ctx
  const leader=role==='M002'
  const clubs=new Map(data.clubs.map(c=>[c.id,c.name]))
  const entry=r=>{
    const teams=r.clubIds.map(id=>clubs.get(id)||id).join('、')||'未关联俱乐部'
    const details=[r.issuer,r.issued&&'发证日期 '+r.issued].filter(Boolean).join(' · ')
    const color=r.source==='会员填报'?'green':r.source==='管理员登记'?'violet':'grey'
    const source=r.source+(r.row!=null?' · 第 '+r.row+' 行':'')
    return `<article class="cpt-entry" data-certificate-id="${esc(r.id)}">
      <div class="cpt-info">
        <div class="cpt-name"><h3>${esc(r.name)}</h3><span class="yl-tag ${color}">${esc(source)}</span></div>
        ${details?`<p class="yl-note">${esc(details)}</p>`:''}
        ${leader?'':`<p class="yl-note">${esc(teams)}</p>`}
      </div>
      ${leader?`<div class="cpt-holder"><b>${esc(holder(r))}</b><p class="yl-note">${esc(teams)}</p></div>`:''}
      <div class="cpt-actions">
        ${r.hasImage?'<button type="button" class="yl-btn soft small" data-certificate-action="view" aria-haspopup="dialog">查看图片</button>':'<span class="yl-note">暂无图片</span>'}
        ${editable(ctx,r)?`<button type="button" class="yl-link" data-certificate-action="edit" aria-haspopup="dialog">编辑</button>
          <button type="button" class="yl-link" data-certificate-action="delete" aria-haspopup="dialog">删除</button>`:''}
      </div>
    </article>`
  }
  if(!leader||records.length<=3)return records.map(entry).join('')
  return records.slice(0,3).map(entry).join('')+`<details class="mc-extra">
    <summary>其余 ${records.length-3} 张证书</summary>${records.slice(3).map(entry).join('')}
  </details>`
}

export function memberCertificates(ctx){
  if(ctx.role!=='M001')return ''
  const records=(ctx.data.certificates||[]).filter(r=>own(ctx,r))
  return `<section class="cpt-panel" id="member-certificates" aria-labelledby="cpt-member-title">
    <div class="cpt-heading">
      <h2 id="cpt-member-title">${certificateIcon}持证情况<span class="mc-total">${records.length} 张</span></h2>
      <button type="button" class="yl-btn soft small" data-certificate-action="add" aria-haspopup="dialog"><span aria-hidden="true">＋</span>添加证书</button>
    </div>
    ${records.length?certificateList(ctx,records):'<p class="yl-note">暂无持证记录。可填写证书信息并上传图片。</p>'}
  </section>`
}

export function clubCertificates(ctx,club){
  const records=(ctx.data.certificates||[]).filter(r=>r.clubIds.includes(club.id))
  return `<section class="cpt-panel" id="club-certificates" aria-labelledby="cpt-club-title">
    <div class="mc-title">
      <h2 id="cpt-club-title">俱乐部人员持证情况<span class="mc-total">${records.length} 张</span></h2>
      <span class="yl-note">不限年份</span>
    </div>
    ${records.length?`<div class="mc-sheet">${certificateList(ctx,records)}</div>`:
      `<p class="mc-soft-empty">${ctx.esc(club.name)}暂无持证记录。<span>会员可在「我的」中添加证书。</span></p>`}
  </section>`
}

export function bindCertificates(root,ctx){
  const panel=root.querySelector('.cpt-panel')
  if(!panel)return
  panel.onclick=async e=>{
    const button=e.target.closest('[data-certificate-action]')
    if(!button||panel.ariaBusy==='true')return
    const action=button.dataset.certificateAction
    const id=button.closest('[data-certificate-id]')?.dataset.certificateId
    const record=ctx.data.certificates?.find(r=>r.id===id)
    panel.ariaBusy='true'
    try{
      const {viewCertificate,editCertificate,deleteCertificate}=await import('./certificates.js')
      if(action==='add'&&ctx.role==='M001')return await editCertificate(ctx,{})
      if(!record)return ctx.toast('证书记录已变更，请刷新后查看')
      if(action==='view'&&record.hasImage)return await viewCertificate(ctx,record)
      if(!editable(ctx,record))return
      if(action==='edit')await editCertificate(ctx,{record})
      if(action==='delete')await deleteCertificate(ctx,record)
    }catch(err){ctx.toast(err.message)}
    finally{panel.ariaBusy='false'}
  }
}
