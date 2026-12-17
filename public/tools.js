import {readMembers} from './xlsx.js'
const sections={suppliers:'供应商库',importMembers:'会员导入',model:'模型配置',poster:'活动宣传海报',identity:'本地登录联调'}
const table=(headers,rows)=>'<div class="yx-table"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
const field=(name,label,ph='',other='')=>`<label>${label}<input name="${name}" placeholder="${ph}" ${other}></label>`
const btn=(key,text,primary=false)=>`<button type="button" data-key="${key}" class="${primary?'primary':''}">${text}</button>`
const buttons=(...items)=>'<div class="yx-actions">'+items.join('')+'</div>'
export async function openTool(ctx,section,id){
  if(!sections[section])return ctx.toast('该入口暂未接入')
  const d=document.createElement('dialog')
  const importing=section==='importMembers'
  d.className=importing?'yx-window yx-import':'yx-window'
  d.setAttribute('aria-label',sections[section])
  const header=importing?`
    <button class="yx-close" type="button"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>返回会员看板</button>
    <h2>${sections[section]}</h2><span>2026 年 · 本机试导入</span>`:
    `<h2>${sections[section]}</h2><button class="yx-close" aria-label="关闭">×</button>`
  d.innerHTML=`<header>${header}</header><div class="yx-body"><div class="yx-msg" role="status" hidden></div><div class="yx-inside"></div></div>`
  document.body.append(d)
  let dirty=false,busy=false
  d.querySelector('.yx-close').onclick=()=>{if(!importing||!busy)d.close()}
  if(importing){
    d.oncancel=e=>{if(busy)e.preventDefault()}
    if(!history.state?.memberImport){
      const url=new URL(location.href)
      url.searchParams.set('panel','importMembers')
      history.pushState({memberImport:true},'',url)
    }
  }
  d.onclose=()=>{
    d.remove()
    if(importing){
      // Returning to the directory triggers a fresh snapshot via popstate.
      if(history.state?.memberImport)history.back()
    }else if(dirty)ctx.refresh().catch(e=>ctx.toast(e.message))
  }
  d.showModal()
  const content=d.querySelector('.yx-inside'),msg=d.querySelector('.yx-msg')
  const $=selector=>content.querySelector(selector)
  const ui={d,content,$,val:key=>$('[name="'+key+'"]').value.trim(),dirty:()=>dirty=true,say(message,bad=false){
    msg.textContent=message;msg.hidden=!message;msg.classList.toggle('yx-bad',bad)
  }}
  try{
    const init={suppliers,importMembers,model,identity,poster:async(...args)=>(await import('./poster.js')).poster(...args)}[section]
    const handler=await init(ctx,ui,id)
    d.addEventListener('click',async e=>{
      const b=e.target.closest('[data-key]')
      if(!b||busy)return
      busy=b.disabled=true;ui.say('')
      try{await handler(b.dataset.key)}catch(err){ui.say(err.message,true)}
      finally{busy=b.disabled=false}
    })
  }catch(e){ui.say(e.message,true)}
}
function importMembers({act,esc,official},{d,content,$,say,dirty}){
  content.innerHTML=`<section class="yx-upload">
    <div class="yx-import-head">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" fill="none">
        <rect width="40" height="40" rx="12" fill="#e4f6ee"/>
        <path d="M13 9h10l6 6v16H13zM23 9v6h6M13 20h16M13 25h16M21 20v11" stroke="#10855c" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>
      <div><h3>选择会员名单</h3><p class="yx-muted">仅支持 .xlsx，首张表最多 500 条，文件不超过 5 MB。</p></div>
      <a href="/member-template.xlsx" download><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>下载 Excel 模板</a>
    </div>
    <input type="file" aria-label="选择名单" accept=".xlsx" aria-describedby="yx-import-scope">
    <p class="yx-muted" id="yx-import-scope">请使用脱敏名单，勿填手机号和证件号。试导入会籍仅保存在本机，${official?'返回后切换至「含演示数据」查看。':'不计入正式台账。'}</p>
    </section>
    <section class="yx-guide"><h3>模板填写说明</h3>
      <p>每行填写一条会籍。同一人加入多家俱乐部时，请分行填写并沿用相同编号和姓名。</p>
      <div class="yx-columns">${[
        ['人员编号','字母、数字、下划线或短横线'],
        ['姓名','同一编号的姓名须一致'],
        ['俱乐部名称','填写看板中的名称或编号'],
        ['入会日期','例如 2026-01-01'],
        ['退会日期（选填）','在会会员留空']
      ].map(([label,hint],i)=>`<div><b>${'ABCDE'[i]}　${label}</b><span>${hint}</span></div>`).join('')}</div>
      <p class="yx-muted">仅读取前五列，日期可用 Excel 日期或 YYYY-MM-DD。选好文件后先预览，确认后才写入。</p>
    </section>
    <div id="yx-preview" aria-live="polite"></div>`
  let rows,reading=0
  const file=$('input'),preview=$('#yx-preview'),guide=$('.yx-guide')
  file.onchange=async()=>{
    const current=++reading
    rows=null;preview.innerHTML='';say('')
    guide.hidden=!!file.files[0]
    if(!file.files[0])return
    preview.textContent='正在核对会员和俱乐部…'
    try{
      const source=await readMembers(file.files[0])
      if(current!==reading||!d.open)return
      const result=await act('importMembers',{rows:source,commit:false})
      if(current!==reading||!d.open)return
      rows=source
      const skipped=source.length-result.count
      preview.innerHTML=`<div class="yx-import-head">
        <div><h3>可导入 ${result.count} 条 · 跳过 ${skipped} 条</h3>
        <p class="yx-muted">${result.count?'确认后仅写入检查通过的会籍。':'没有可新增的会籍，请核对检查结果后重新选择文件。'}</p></div>
        ${skipped&&result.count?'<button data-key="issues" aria-pressed="false">只看跳过项</button>':''}
        ${result.count?btn('confirm','确认导入有效会籍',true):''}</div>`+
        table(['行号','人员编号','姓名','俱乐部','入会日期','退会日期','检查结果'],result.results.map(r=>[
          esc(r.row),esc(r.code),esc(r.name),esc(r.clubName),esc(r.joined),esc(r.left||'—'),
          r.error?'<span class="yx-bad">'+esc(r.error)+'</span>':'<span class="yx-good">可导入</span>']))
    }catch(e){
      if(current!==reading||!d.open)return
      file.value='';preview.innerHTML='';guide.hidden=false;say(e.message,true)
    }
  }
  return async key=>{
    if(key==='roster')return d.close()
    if(key==='issues'){
      const control=$('[data-key=issues]'),issues=control.getAttribute('aria-pressed')!=='true'
      control.setAttribute('aria-pressed',String(issues))
      control.textContent=issues?'查看全部':'只看跳过项'
      for(const row of preview.querySelectorAll('tbody tr'))row.hidden=issues&&!row.querySelector('.yx-bad')
      $('.yx-table').scrollTop=0
      return
    }
    if(key!=='confirm'||!rows)return
    file.disabled=true
    try{
      const accepted=await act('importMembers',{rows,commit:true})
      const skipped=rows.length-accepted.count
      file.value='';rows=null;dirty()
      preview.innerHTML=`<div class="yx-import-done"><strong>导入完成</strong>
        <p>${official?'返回会员看板后，请切换到「含演示数据」查看。':'返回会员看板查看最新名单，或继续选择下一份文件。'}</p>
        ${btn('roster','返回会员看板',true)}</div>`
      say('已导入 '+accepted.count+' 条会籍，跳过 '+skipped+' 条。')
      d.scrollTop=0
    }finally{file.disabled=false}
  }
}
function suppliers(ctx,{d,content,$,val,dirty,say}){
  const {esc,money,official}=ctx
  let data=ctx.data,editing,onlyGuidance=false
  content.innerHTML=`<div class="yx-supplier-browser">
    <div class="yx-supplier-tools">
      <input type="search" aria-label="搜索供应商" placeholder="搜索名称或服务项目">
      <div class="yx-supplier-tabs" role="group" aria-label="供应商筛选">${btn('all','全部')}${btn('guidance','指导')}</div>
      ${official?'':btn('coach','＋ 新增教练')+btn('supplier.new','＋ 新增供应商',true)}
    </div>
    <div class="yx-supplier-list"></div><div class="yx-pending"></div>
    </div><section class="yx-supplier-editor" hidden></section>`
  const search=$('[type=search]'),browser=$('.yx-supplier-browser'),editor=$('.yx-supplier-editor')
  function draw(){
    const term=search.value.trim().toLowerCase()
    $('[data-key=all]').setAttribute('aria-pressed',!onlyGuidance)
    $('[data-key=guidance]').setAttribute('aria-pressed',onlyGuidance)
    const matches=values=>values.join(' ').toLowerCase().includes(term)
    const rows=data.suppliers.filter(s=>(!onlyGuidance||s.guidance)&&matches([s.name,s.service,...s.projects]))
    const list=rows.map(s=>{
      const quotes=data.prices.filter(p=>p.supplierId===s.id&&(!onlyGuidance||p.guidance))
      const priced=quotes.filter(p=>p.price!=null)
      const rates=priced.map(p=>{
        const project=priced.length>1?`<small>${esc(p.project)}</small> `:''
        return `<div>${project}¥${money(p.price)}${p.unit?' / '+esc(p.unit):''}</div>`
      }).join('')
      const manage=s.coachId?quotes.filter(p=>p.coachId).map(p=>btn('coach.'+p.coachId,'编辑')).join('')+
        btn('toggle.'+s.id,s.active?'停用':'启用'):btn('supplier.edit.'+s.id,'编辑')
      return `<div class="yx-supplier">
        <div class="yx-supplier-name"><b>${esc(s.name)}</b>${s.guidance?'<span class="yx-guide-tag">指导</span>':''}${s.active?'':'<span>已停用</span>'}</div>
        <div class="yx-supplier-price">${rates||'<small>待询价</small>'}</div>
        <div class="yx-supplier-actions">${official?'':manage}</div>
      </div>`
    }).join('')
    $('.yx-supplier-list').innerHTML=`<div class="yx-supplier yx-supplier-heading"><span>名称</span><span>预估报价</span></div>
      ${list||'<p class="yx-muted">没有匹配的供应商</p>'}`
    const pending=data.trainingHub.coaches.filter(c=>!c.active&&matches([c.name,c.id]))
    $('.yx-pending').innerHTML=pending.length&&!official&&!onlyGuidance?`<details ${term?'open':''}>
      <summary>待确认人员（${pending.length}）</summary>
      <p class="yx-muted">确认教练资料和报价后，负责人可在「教练指导」中选择。</p>
      <div>${pending.map(c=>btn('coach.'+c.id,esc(c.name))).join('')}</div>
    </details>`:''
  }
  function edit(s){
    editing=s
    browser.hidden=true
    editor.hidden=false
    const guidance=s?.guidance??onlyGuidance
    editor.innerHTML=`<h3>${s?'编辑供应商':'新增供应商'}</h3>
      ${field('supplierName','名称','填写人员或单位名称',`maxlength="80" value="${esc(s?.name)}" ${s?.count?'readonly':''}`)}
      <div class="yx-split">
        ${field('estimate','预估报价（元）','留空表示待询价',`inputmode="decimal" maxlength="11" value="${s?.estimate==null?'':s.estimate/100}"`)}
        ${field('unit','计价单位','如 课时、场、次',`maxlength="12" value="${esc(s?.unit||(guidance?'课时':'项'))}"`)}
      </div>
      <label class="yx-supplier-active"><input name="guidance" type="checkbox" ${guidance?'checked':''}>指导</label>
      <small>勾选后，负责人可在活动预算的「教练指导」中选择该人员或单位。</small>
      <div class="yx-service">${field('service','报价项目（选填）','如 交通费、活动物资',`maxlength="200" value="${esc(s?.service)}"`)}</div>
      <label class="yx-supplier-active"><input name="active" type="checkbox" ${s&&!s.active?'':'checked'}>启用供应商</label>
      ${buttons(btn('supplier.save','保存供应商',true),btn('supplier.cancel','取消'))}`
    $('.yx-service').hidden=guidance
    $('[name=guidance]').onchange=e=>{
      const checked=e.target.checked
      $('.yx-service').hidden=checked
      if(['项','课时',''].includes(val('unit')))$('[name=unit]').value=checked?'课时':'项'
    }
    d.scrollTop=0
    $(s?.count?'[name=estimate]':'[name=supplierName]').focus()
  }
  function closeEditor(){
    editor.hidden=true
    editor.innerHTML=''
    browser.hidden=false
    d.scrollTop=0
  }
  async function saved(message){
    dirty()
    data=await ctx.fresh()
    closeEditor()
    search.value=''
    draw()
    say(message)
  }
  search.oninput=draw
  draw()
  return async key=>{
    if(key==='guidance'||key==='all'){
      onlyGuidance=key==='guidance'
      return draw()
    }
    if(official)return
    if(key==='coach'||key.startsWith('coach.')){
      const {openCoachProfile}=await import('./training.js')
      return openCoachProfile({...ctx,data,refresh:()=>saved('教练资料和预估报价已更新。')},key.split('.')[1])
    }
    if(key.startsWith('toggle.')){
      const row=data.suppliers.find(s=>s.id===Number(key.split('.')[1]))
      await ctx.act('supplier.save',{id:row.id,name:row.name,active:!row.active})
      return saved(row.active?'已停用，已提交的预算和训练排期不变。':'已启用。')
    }
    if(key==='supplier.new')return edit()
    if(key.startsWith('supplier.edit.'))return edit(data.suppliers.find(s=>s.id===Number(key.split('.')[2])))
    if(key==='supplier.cancel')return closeEditor()
    if(key==='supplier.save'){
      const name=val('supplierName'),price=val('estimate'),active=$('[name=active]').checked
      const guidance=$('[name=guidance]').checked
      if(!name)throw Error('请填写人员或单位名称')
      if(price&&!/^\d{1,8}(\.\d{1,2})?$/.test(price))throw Error('预估报价应为非负数，最多两位小数')
      await ctx.act('supplier.save',{id:editing?.id,name,active,guidance,service:val('service'),
        estimate:price?Math.round(Number(price)*100):null,unit:val('unit')||(guidance?'课时':'项')})
      if(!guidance)onlyGuidance=false
      return saved(active?'供应商已保存。':'供应商已停用。')
    }
  }
}

async function model({act,esc},{content,$,val,say}){
  let info=await act('model.status'),type='text'
  const draw=()=>{
    const value=info[type], image=type==='image'
    content.innerHTML=`<p class="yx-tip">只有手动配置后才会调用所选服务。密钥只在本次服务进程中使用，重启后清除。请勿录入未经授权的地址或数据。</p>
      ${buttons(...['text','image'].map((k,i)=>btn(k,(i?'图片模型':'文字模型')+' · '+(info[k].name?'已配置':'未配置'),type===k)))}
      <section><h3>${image?'宣传海报背景图':'AI教练、活动策划、宣传语与年度总结'}</h3>
      ${image?'':'<p class="yx-muted">会员同意后，AI教练才会发送身高、体重、年龄、性别、问题、最近对话及可选场次，用于生成个人计划。请使用获准处理这些资料的服务。</p>'}
      <p class="yx-muted">${image?'兼容 Images Generations，返回 b64_json 格式。仅在点选生成背景时调用。':'兼容 Chat Completions，需支持 JSON 文本输出。测试使用固定短句，不发送会员或台账数据。'}</p>
      <label>完整接口地址<input name="url" type="url" autocomplete="off" value="${esc(value.url)}" placeholder="https://服务地址/v1/${image?'images/generations':'chat/completions'}"></label>
      <br><div class="yx-split">${field('name','模型名称','填写服务商的模型 ID','value="'+esc(value.name)+'"')}
      ${field('key','API Key',value.hasKey?'已配置，修改时重新填写':'本机免密服务可留空','type="password" autocomplete="new-password"')}</div>
      ${buttons(btn('save','应用到本次服务',true),!image&&value.name?btn('test','测试当前文字接口'):'',value.name?btn('clear','停用此模型'):'')}
      <small>${value.name?(value.env?'当前来自环境变量。':'当前使用本机临时配置。')+'更新配置时请重新填写密钥。':'当前使用本地模板，无对外请求。'} 测试与生成可能产生服务商费用。</small></section>`
  }
  draw()
  return async key=>{
    if(key==='text'||key==='image'){type=key;draw();return}
    if(key==='test'){
      say('验证中…')
      await act('model.test',{type})
      say('文字接口已返回有效 JSON。建议再各生成一次方案和总结核对内容。')
      return
    }
    if(key==='save'&&info[type].hasKey&&!val('key'))throw Error('请重新输入密钥。如需切换到免密模型，请先停用当前接口。')
    info=await act(key==='save'?'model.configure':'model.clear',{type,...(key==='save'?{url:val('url'),name:val('name'),key:val('key')}:{})})
    draw();say(key==='save'?'已应用，尚未发起模型请求。':'已停用，恢复本地模板。')
  }
}
function identity(ctx,ui){return import('./identity.js').then(m=>m.identity(ctx,ui))}
