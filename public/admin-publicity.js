export function reportLink(row,esc,label){
  if(!row.url)return esc(label)
  try{
    const u=new URL(row.url)
    if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password){
      return `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer" class="yp-link">${esc(label)} ↗</a>`
    }
  }catch{}
  return esc(label)
}

export function importPanel({ctx:{esc},reports},view){
  const known=reports.find(r=>r.id===view.id)
  return `<div class="yp-import">
    <form class="yp-source">
      <label for="yp-url">报道链接</label>
      <div class="yp-address">
        <input id="yp-url" name="url" type="url" required maxlength="2048" autocomplete="off"
          placeholder="粘贴公众号或新闻网页的完整链接" value="${esc(known?.url)}">
        <button type="submit" class="yd-primary">解析链接</button>
      </div>
      <p class="yp-note">仅访问公开网页。确认导入后，相关俱乐部的负责人和会员可在活动回顾中查看原文。</p>
      <details><summary>粘贴报道正文</summary>
        <textarea name="text" rows="5" maxlength="80000" aria-label="报道正文"
          placeholder="网页需要登录或验证时，可将标题、发布单位、发布时间和正文一起粘贴到这里，再点「解析正文」。"></textarea>
        <small>正文仅用于本次识别和匹配。</small>
      </details>
      <p role="alert" hidden class="yd-danger"></p>
    </form>
    <div role="status" class="yp-progress" hidden></div>
    <div data-preview></div>
  </div>`
}

function eventName(e){
  return [e.date||e.dateRaw,e.name,e.id].filter(Boolean).join(' · ')
}
function previewForm({events,matches,recommended,sourceId,hasContent,warning},esc){
  const byId=new Map(events.map(e=>[e.id,e]))
  const recommendedIds=new Set(matches.map(m=>m.id))
  const option=e=>`<option value="${esc(e.id)}" ${e.id===recommended?'selected':''}>${esc(eventName(e))}</option>`
  const message=warning||(!hasContent?'未读取到正文。可粘贴正文重新解析，或手动核对报道信息和关联活动。':'')
  return `${message?`<p class="yp-warning">${esc(message)}</p>`:''}
    ${sourceId?`<p class="yp-success">宣传台账已收录此链接（${esc(sourceId)}），确认后将更新原记录，篇数不重复计算。</p>`:''}
    <form class="yp-confirm">
      <div class="yp-columns">
        <section>
          <h3>报道信息</h3>
          <label>报道标题<input required name="title" maxlength="200" placeholder="请核对原文标题"></label>
          <div class="yp-pair">
            <label>发布日期<input name="date" type="date" min="1900-01-01" max="2099-12-31" required></label>
            <label>发布时间 <small>北京时间，选填</small><input name="time" type="time"></label>
          </div>
          <div class="yp-pair">
            <label>发布单位<input name="media" maxlength="100" required placeholder="媒体或公众号名称"></label>
            <label>发布平台 <small>选填</small><input name="platform" maxlength="32" placeholder="如公众号、网站"></label>
          </div>
        </section>
        <section>
          <h3>关联活动</h3>
          <p class="yp-note">${recommended?'已推荐一场活动，请核对后导入。':matches.length?'请核对推荐活动，也可以从台账中另选。':
            events.length?'未找到明确匹配，请从已结束活动中选择。':'台账暂无已结束活动，可先补录活动。'}</p>
          <label>已结束活动<select name="id" required>
            <option value="">请选择关联活动</option>
            ${matches.length?`<optgroup label="根据报道推荐">${matches.map(m=>option(byId.get(m.id))).join('')}</optgroup>`:''}
            ${events.length>matches.length?`<optgroup label="${matches.length?'其他已结束活动':'已结束活动'}">${events.filter(e=>!recommendedIds.has(e.id)).map(option).join('')}</optgroup>`:''}
          </select></label>
          <div data-event-preview aria-live="polite"></div>
        </section>
      </div>
      <p role="alert" class="yd-danger" hidden></p>
      <footer>
        <button type="button" class="yd-secondary" data-back>取消</button>
        <button type="submit" class="yd-primary">确认导入</button>
      </footer>
    </form>`
}

export function bindImport(dialog,vm,save){
  const {ctx:{esc,act}}=vm
  const source=dialog.querySelector('.yp-source')
  const {url,text}=source.elements
  const parse=source.querySelector('[type=submit]')
  const alert=source.querySelector('[role=alert]')
  const progress=dialog.querySelector('.yp-progress')
  const result=dialog.querySelector('[data-preview]')
  function loading(pending){
    parse.disabled=url.readOnly=text.readOnly=pending
    parse.textContent=pending?'解析中…':text.value.trim()?'解析正文':'解析链接'
    progress.hidden=!pending
    progress.textContent=pending?'正在提取报道信息，匹配已结束活动…':''
  }
  source.oninput=event=>{
    if(event.target===url&&text.value.trim())source.querySelector('details').open=true
    result.replaceChildren()
    alert.hidden=true
    loading(false)
  }
  source.onsubmit=async event=>{
    event.preventDefault()
    if(parse.disabled)return
    const link=url.value.trim()
    alert.hidden=true
    result.replaceChildren()
    loading(true)
    try{
      const preview=await act('publicity.preview',{url:link,text:text.value.trim(),official:vm.official})
      if(!source.isConnected)return
      result.innerHTML=previewForm(preview,esc)
      source.querySelector('details').open=!!preview.warning&&!preview.sourceId
      const form=result.querySelector('form')
      const fields=form.elements
      const submit=form.querySelector('[type=submit]')
      const failure=form.querySelector('[role=alert]')
      const target=form.querySelector('[data-event-preview]')
      for(const name of ['title','date','media','platform'])fields[name].value=preview.article[name]||''
      fields.time.value=preview.article.publishedAt?.slice(11,16)||''
      function select(){
        const row=preview.events.find(e=>e.id===fields.id.value)
        const match=preview.matches.find(m=>m.id===fields.id.value)
        submit.disabled=!row
        target.innerHTML=row?`<div class="yp-chosen">
          <div><b>${esc(row.name)}</b><span>${esc(row.level||'未分级')}</span></div>
          <p>${esc(row.date||row.dateRaw)} · ${esc(row.clubs.join('、'))}</p>
          ${match?`<p>匹配依据　${esc(match.reason)}</p>`:''}
          <p>报道级别取自活动台账</p></div>`:preview.matches.slice(0,2).map(m=>{
          const candidate=preview.events.find(e=>e.id===m.id)
          return `<button class="yp-candidate" type="button" data-candidate="${esc(m.id)}">
            <b>${esc(candidate.name)}</b>
            <small>${esc(candidate.date||candidate.dateRaw)} · ${esc(m.reason)}</small>
            <span>选择此活动 ›</span>
          </button>`
        }).join('')
      }
      target.onclick=event=>{
        const candidate=event.target.closest('[data-candidate]')
        if(!candidate)return
        fields.id.value=candidate.dataset.candidate
        select()
        fields.id.focus({preventScroll:true})
      }
      fields.id.onchange=select
      select()
      form.oninput=()=>{failure.hidden=true}
      form.onsubmit=async e=>{
        e.preventDefault()
        if(submit.disabled)return
        const payload={url:link,...Object.fromEntries(new FormData(form))}
        for(const node of [...source.elements,...fields])node.disabled=true
        try{await save(payload)}
        catch(error){
          for(const node of [...source.elements,...fields])node.disabled=false
          failure.hidden=false
          failure.textContent=error.message
          select()
        }
      }
    }catch(error){
      alert.hidden=false
      alert.textContent=error.message
    }finally{loading(false)}
  }
  if(url.value)source.requestSubmit()
}
