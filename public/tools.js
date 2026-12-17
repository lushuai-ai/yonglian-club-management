import {readMembers} from './xlsx.js'
const sections={contracts:'供应商与年度合同',importMembers:'会员导入',model:'模型配置',poster:'活动宣传海报',identity:'本地登录联调'}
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
    const init={contracts,importMembers,model,identity,poster:async(...args)=>(await import('./poster.js')).poster(...args)}[section]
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
function contracts({data,esc,act,fresh,money},{content,$,val,dirty,say}){
  let prices=data.prices
  content.innerHTML=`<p class="yx-tip">历史报价仅供参考。未登记报价显示「待询价」，合同额度与俱乐部活动预算分开管理。</p>
  <details><summary>新增年度合同或报价</summary><section>
    <div class="yx-split">
    ${field('supplier','供应商名称','请使用脱敏名称')}${field('code','合同编号','例如 HT-2026-01')}
    ${field('year','合同年度','','type="number" min="2000" max="2026" value="2026"')}${field('quota','合同年度额度（元）','未填可留空')}
    ${field('item','服务项目','例如 合唱服租赁')}${field('detail','项目描述','选填')}
    ${field('price','合同单价（元）','留空表示待询价')}${field('unit','计价单位','例如 套')}
    </div>${buttons(btn('save','保存本地合同',true))}</section></details>
    <input type="search" aria-label="搜索合同" placeholder="搜索供应商、项目、年份或合同编号"><div id="yx-prices"></div>`
  function draw(){
    const rows=prices.filter(p=>[p.year,p.supplier,p.project,p.detail,p.contract].join(' ').toLowerCase().includes($('input[type=search]').value.trim().toLowerCase()))
    const show=n=>n==null?'未填':'¥'+money(n)
    $('#yx-prices').innerHTML=`<p>${new Set(rows.map(p=>p.supplier)).size} 家供应商 · ${rows.length} 个项目</p>`+
      table(['供应商 / 年度','服务项目','参考单价','合同编号 / 额度'],rows.slice().sort((a,b)=>(b.year||0)-(a.year||0)).map(p=>[
        esc(p.supplier)+'<br><small>'+esc(p.year||'年度未填')+' · '+esc(p.source)+'</small>',esc(p.project)+'<br><small>'+esc(p.detail)+'</small>',
        p.price==null?'待询价':show(p.price)+' / '+esc(p.unit)+'<br><small>'+esc(p.tag)+'</small>',
        esc(p.contract||'未登记')+'<br><small>'+show(p.limit)+'</small>']))+
      '<h3 style="margin-top:20px">历史活动费用</h3>'+table(['活动','来源','原预算','实付'],data.histories.map(h=>[esc(h.name),esc(h.source),show(h.budget),show(h.actual)]))
  }
  $('input[type=search]').oninput=draw;draw()
  const amount=k=>{
    const v=val(k)
    if(!v)return null
    if(!/^\d{1,9}(\.\d{1,2})?$/.test(v))throw Error('金额应为非负数，最多两位小数')
    return Math.round(Number(v)*100)
  }
  return async()=>{
    await act('contract',{supplier:val('supplier'),code:val('code'),item:val('item'),year:Number(val('year')),detail:val('detail'),unit:val('unit'),price:amount('price'),quota:amount('quota')})
    prices=(await fresh()).prices
    $('details').open=false
    $('input[type=search]').value=val('code')
    dirty();draw();say('合同已加入本机价目库，可在活动预算明细中选择。')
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
