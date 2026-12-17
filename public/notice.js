import {draftLines} from './proposal-budget.js'
import {OUTREACH,OUTREACH_LABELS} from './activity-types.js'
const labels={
  name:'活动名称',activityType:'活动类型',...OUTREACH_LABELS,level:'活动级别',date:'活动日期',startTime:'开始时间',endDate:'结束日期',endTime:'结束时间',
  location:'活动地点',organizer:'主办组织',implementer:'开展单位',handler:'经办人',purpose:'活动目的',
  attendees:'参加人员',plannedParticipants:'计划参与人数',plannedPerformers:'计划演员人数',capacity:'报名名额',deadline:'报名截止',plan:'活动方案'
}
const fileIcon=`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z M14 2v6h6M8 12h8M8 16h6"/></svg>`

function noticePanel({esc},draft){
  return `<section class="nt-panel">
    <div class="nt-icon">${fileIcon}</div>
    <div><h3>${draft.imported?'已填入识别结果':'导入红头文件或活动方案'}</h3>
    <p>${draft.imported?esc(draft.imported):'支持图片、PDF、DOCX、TXT。本机解析，每次最多 6 个文件，共 15 MB。'}</p></div>
    <div class="nt-controls">
      <input type="file" data-nt-files hidden multiple aria-label="选择活动通知" accept=".jpg,.jpeg,.png,.webp,.pdf,.docx,.txt">
      <button type="button" data-nt-paste>粘贴正文</button>
      <button type="button" data-nt-upload class="nt-primary">${draft.imported?'重新导入':'上传文件解析'}</button>
    </div></section>`
}
function read(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve({name:file.name,base64:reader.result.split(',')[1]})
    reader.onerror=()=>reject(Error('文件读取失败，请重新选择。'))
    reader.readAsDataURL(file)
  })
}
function bindNotice(root,ctx,draft,club,done){
  const input=root.querySelector('[data-nt-files]')
  root.querySelector('[data-nt-upload]').onclick=()=>input.click()
  root.querySelector('[data-nt-paste]').onclick=()=>open([])
  input.onchange=()=>{
    const files=[...input.files]
    input.value=''
    if(files.length)open(files)
  }
  function open(files){
    const {esc,money}=ctx
    const dlg=document.createElement('dialog')
    dlg.className='nt-dialog'
    dlg.setAttribute('aria-labelledby','nt-title')
    dlg.innerHTML=`<header><div><h2 id="nt-title">核对活动方案</h2>
      <p>${esc(club.name)} · ${files.length?esc(files.map(f=>f.name).join('、')):'粘贴通知或方案正文'}</p></div>
      <button type="button" data-close aria-label="关闭">×</button></header>
      <div class="nt-body">
        <div role="status" data-busy hidden>正在本机识别文件，请稍候…</div>
        <p role="alert" hidden></p>
        <section data-preview></section>
        <details><summary>查看或修正原文</summary>
          <textarea aria-label="通知原文" rows="9" maxlength="80000" placeholder="粘贴通知正文，可包含活动名称、时间、地点、团队及预算明细"></textarea>
          <button type="button" data-parse>解析正文</button>
        </details>
      </div>
      <footer><span>仅填入勾选的内容，提交前可继续修改。</span>
        <button type="button" data-close>取消</button><button type="button" data-apply disabled class="nt-primary">填入申请</button></footer>`
    document.body.append(dlg)
    const q=s=>dlg.querySelector(s)
    const source=q('textarea'),details=q('details'),preview=q('[data-preview]'),apply=q('[data-apply]'),parse=q('[data-parse]'),error=q('[role=alert]')
    let result=null
    function sync(){
      const type=preview.querySelector('input[value="activityType"]')?.checked?result.fields.activityType:draft.activityType
      for(const key of Object.keys(OUTREACH_LABELS)){
        const option=preview.querySelector(`input[value="${key}"]`)
        if(option)option.disabled=type!==OUTREACH
      }
      apply.disabled=!result||!preview.querySelector('input:enabled:checked')
    }
    function review({fields,total,lines,warnings},suggestHandler){
      const row=(key,label,value,overwrite)=>`<label class="nt-row">
        <input type="checkbox" value="${key}" ${overwrite?'':'checked'}>
        <span>${label}${overwrite?'<small>将替换原值</small>':''}</span><strong>${esc(value)}</strong></label>`
      const choices=Object.entries(labels).filter(([key])=>fields[key]!=null&&fields[key]!=='')
        .map(([key,label])=>row(key,key==='handler'&&suggestHandler?'经办人（当前负责人）':label,fields[key],draft[key]!==''&&draft[key]!=null&&String(draft[key])!==String(fields[key]))).join('')
      const sum=lines.reduce((n,l)=>n+l.amount,0)
      const costs=lines.map(l=>[l.category,l.covered?'外部承担':
        (l.unitPrice!=null?(l.quantityExpression||l.quantity)+l.unit+' × ¥'+money(l.unitPrice)+' = ':'')+'¥'+money(l.amount),
        l.supplier,l.remark].filter(Boolean).join('　')).join('\n')
      const budget=lines.length?row('lines','本队预算',costs,draft.lines.some(l=>l.category||l.value)):''
      preview.innerHTML=`<div class="nt-summary"><span>全案合计 · 仅供核对<b>${total==null?'未识别':'¥'+money(total)}</b></span>
        <span>${esc(club.name)}预算<b>${lines.length?'¥'+money(sum):'待核对'}</b></span></div>
        ${warnings.length?`<ul>${warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>`:''}
        ${choices||budget?choices+budget:'<p>未识别到可填项，请核对原文后重新解析。</p>'}`
      details.open=!(choices||budget)
      parse.textContent='重新解析正文'
      q('.nt-body').scrollTop=0
      sync()
    }
    async function run(upload){
      result=null
      preview.replaceChildren()
      sync()
      parse.disabled=true
      source.readOnly=true
      details.hidden=upload
      q('[data-busy]').hidden=false
      error.hidden=true
      try{
        if(upload&&(files.length>6||files.reduce((n,f)=>n+f.size,0)>15*1024*1024))throw Error('每次最多 6 个文件，合计不超过 15 MB。')
        const payload=upload?{files:await Promise.all(files.map(read))}:{text:source.value}
        if(!dlg.open)return
        result=await ctx.act('notice.parse',payload)
        if(!dlg.open)return
        const f=result.fields
        const manager=ctx.data.people?.find(p=>p.id===ctx.role)?.name
        const suggestHandler=!!(manager&&!draft.handler&&!f.handler&&Object.keys(f).length)
        if(suggestHandler)f.handler=manager
        if(!f.capacity&&f.plannedParticipants>0&&f.plannedParticipants<=10000){
          f.capacity=f.plannedParticipants
          result.warnings.push('原文未单列报名名额，已按计划参与人数建议 '+f.capacity+' 人，可取消勾选或填入后修改。')
        }
        source.value=result.text
        review(result,suggestHandler)
      }catch(err){
        error.textContent=err.message
        error.hidden=false
        details.open=true
      }finally{
        details.hidden=false
        source.readOnly=false
        parse.disabled=false
        q('[data-busy]').hidden=true
      }
    }
    source.oninput=()=>{result=null;preview.replaceChildren();sync()}
    preview.onchange=sync
    parse.onclick=()=>run(false)
    apply.onclick=()=>{
      if(!result||!root.isConnected)return dlg.close()
      const selected=[...preview.querySelectorAll('input:enabled:checked')].map(el=>el.value)
      for(const key of selected){
        if(key==='lines'){
          draft.lines=draftLines(result.lines,ctx.data.prices)
        }else if(Object.hasOwn(labels,key))draft[key]=String(result.fields[key])
      }
      const pending=['date','startTime','location','capacity','plannedParticipants','plannedPerformers'].filter(k=>!draft[k]).map(k=>labels[k])
      if(!draft.lines.some(l=>l.category&&(l.value||l.covered)))pending.push('本队预算')
      draft.imported=`共 ${selected.length} 项。${pending.length?'导入时待核实的内容包括'+pending.join('、')+'。':'请核对时间、参加人数和本队预算。'}`
      draft.applied=''
      draft.preview=draft.missing=null
      dlg.close()
      done()
    }
    dlg.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>dlg.close())
    dlg.onclose=()=>dlg.remove()
    dlg.showModal()
    if(files.length)run(true)
    else {details.open=true;source.focus()}
  }
}

export {noticePanel,bindNotice}
