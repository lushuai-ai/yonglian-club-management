import {HONOR_LEVELS} from './activity-types.js'

function entries({data,esc}, id) {
  const honors=data.honors.filter(row=>row.activity_id===id)
  const press=data.publicity.filter(row=>row.activity_id===id)
  const platforms=Map.groupBy(press,r=>r.platform||'未标平台')
  function metric(records,key){
    const filled=records.filter(r=>r[key]!=null)
    if(!filled.length) return '未填'
    return filled.reduce((s,r)=>s+r[key],0).toLocaleString('zh-CN')+(filled.length<records.length?'（部分）':'')
  }
  function engagement(records){
    return `阅读 ${metric(records,'reads')}　点赞 ${metric(records,'likes')}　转发 ${metric(records,'shares')}`
  }
  const overview=press.length?`<li class="ya-overview">
    <b>${new Set(press.map(r=>r.media)).size} 家媒体 · ${press.length} 篇报道</b>
    ${[...platforms].map(([platform,rows])=>`<div>${esc(platform)} · ${rows.length} 篇</div><small>${engagement(rows)}</small>`).join('')}
  </li>`:''
  function item(row, title, org, label) {
    return `<li>
      <div class="yl-row"><span class="yl-tag ${row.media?'violet':'green'}">${label}</span>
        <span class="yl-note">${esc(row.date)}</span></div>
      <strong>${esc(title)}</strong>
      ${row.media?`<div>${esc(row.platform||'未标平台')} · ${engagement([row])}</div>`:`<div>获奖 · ${esc(row.recipient_name||row.recipient_org||'未填')}</div>`}
      <div class="yl-note">${esc([org,row.level].filter(Boolean).join(' · '))}</div>
      ${row.evaluation?`<p>活动反响 · ${esc(row.evaluation)}</p>`:''}
      ${row.url?`<div class="ya-url">${esc(row.url)}</div>`:''}
    </li>`
  }
  return {
    count:honors.length+' 项荣誉 · '+press.length+' 篇报道',
    rows:overview+honors.map(row=>item(row,row.name,row.issuer,'荣誉')).join('')+
      press.map(row=>item(row,row.title,row.media,'报道')).join('')
  }
}

function recipients({data,esc},event){
  const club=data.clubs.find(c=>c.id===(event.clubId||'C21'))
  const registered=new Set(event.signups.filter(r=>r.status==='已报名').map(r=>r.id))
  const members=new Set(data.memberships.filter(m=>m.club_id===club?.id).map(m=>m.person_id))
  const rank=p=>registered.has(p.id)?2:members.has(p.id)?1:0
  const people=data.people.toSorted((a,b)=>rank(b)-rank(a))
  return `<label class="yl-field"><span>获奖对象</span>
    <select data-mode><option value="group">集体</option><option value="person">个人（可多选）</option></select>
  </label>
  <label class="yl-field" data-collective><span>获奖集体</span><input name="recipient_org" placeholder="${esc(club?.name||'默认本俱乐部')}" maxlength="100"></label>
  <div data-individual hidden>
    <label class="yl-field"><span>选择获奖人 <small data-selected>已选 0 人</small></span>
      <input type="search" data-search placeholder="搜索姓名或编号"></label>
    <div class="ya-people">${people.map(p=>`<label>
      <input type="checkbox" value="${esc(p.id)}"><span>${esc(p.name)} · ${esc(p.id)}</span>
      <small>${registered.has(p.id)?'已报名':members.has(p.id)?'本会':''}</small>
    </label>`).join('')}</div>
  </div>`
}
function editor(kind, date,ctx,event) {
  const honor=kind==='honor'
  const levels=honor?HONOR_LEVELS:['国家级','省级','苏州市级','张家港市级','村级','公司级']
  const field=(key,label,placeholder,max)=>`<label class="yl-field"><span>${label}</span>
    <input name="${key}" required maxlength="${max}" placeholder="${placeholder}"></label>`
  return `<fieldset data-entry="${kind}" ${honor?'':'hidden'}>
    ${honor?field('name','奖项名称','如 群众合唱大赛一等奖',100)+field('issuer','授奖单位','填写授奖单位全称',100):
      field('title','报道标题','填写报道原文标题',160)+field('media','媒体名称','每家媒体单独录入',100)}
    <div class="yl-pair">
      <label class="yl-field"><span>${honor?'获奖':'发布'}日期</span>
        <input type="date" required name="date" value="${date}" min="2026-01-01" max="2026-12-31"></label>
      <label class="yl-field"><span>${honor?'奖项':'媒体'}级别 <small>选填</small></span>
        <select name="level"><option value="">未分级</option>${levels.map(k=>'<option>'+k+'</option>').join('')}</select></label>
    </div>
    ${honor?recipients(ctx,event):`<label class="yl-field"><span>发布平台</span>
      <select name="platform"><option value="">未填</option>${['小红书','公众号','视频号','抖音','网站','报刊','其他'].map(v=>`<option>${v}</option>`).join('')}</select></label>
      <label class="yl-field"><span>报道链接 <small>选填，仅保存网址</small></span>
      <input name="url" type="url" maxlength="2048" placeholder="https://"></label>
      <div class="ya-numbers">${[['reads','阅读量'],['likes','点赞量'],['shares','转发量']].map(([k,label])=>`<label class="yl-field"><span>${label}</span>
        <input name="${k}" inputmode="numeric" type="number" min="0" max="9999999999" step="1" placeholder="未填"></label>`).join('')}</div>
      <label class="yl-field"><span>活动反响</span><textarea name="evaluation" maxlength="500" rows="3" placeholder="记录媒体评价、观众留言或后续反馈"></textarea></label>`}
    <p class="ya-error" role="alert" hidden></p>
    <button type="button" class="yl-btn" data-save-entry>保存${honor?'荣誉':'报道'}</button>
  </fieldset>`
}

export function renderAchievements(ctx,event) {
  if (ctx.role!=='M002' || event?.status!=='已结算') return ''
  const {count,rows}=entries(ctx,event.id)
  return `<details class="yl-card ya-box" data-achievements="${ctx.esc(event.id)}">
    <summary><strong>荣誉与宣传</strong><span class="yl-tag">${count}</span>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>
    </summary>
    <ul aria-live="polite">${rows}</ul>
    <div class="ya-switch" role="group" aria-label="录入类型">
      <button type="button" data-kind="honor" aria-pressed="true">录入荣誉</button>
      <button type="button" data-kind="publicity" aria-pressed="false">录入宣传</button>
    </div>
    ${editor('honor',ctx.esc(event.date),ctx,event)}
    ${editor('publicity',ctx.esc(event.date),ctx,event)}
  </details>`
}

export function bindAchievements(root,ctx,event) {
  const box=root.querySelector('[data-achievements]')
  if (!box || box.dataset.achievements!==event?.id || box.dataset.bound) return
  box.dataset.bound='1'
  if (!document.querySelector('link[href="/achievements.css"]')) {
    const style=document.createElement('link')
    style.rel='stylesheet'
    style.href='/achievements.css'
    document.head.append(style)
  }
  box.addEventListener('input',e=>{
    e.stopPropagation()
    e.target.closest('fieldset').querySelector('.ya-error').hidden=true
    if(e.target.matches('[data-mode]')){
      const people=e.target.value==='person'
      box.querySelector('[data-individual]').hidden=!people
      box.querySelector('[data-collective]').hidden=people
    }
    if(e.target.matches('[data-search]')){
      const query=e.target.value.trim().toLowerCase()
      box.querySelectorAll('.ya-people label').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(query))
    }
    if(e.target.type==='checkbox'){
      box.querySelector('[data-selected]').textContent='已选 '+box.querySelectorAll('.ya-people :checked').length+' 人'
    }
  })
  box.addEventListener('click',async e=>{
    e.stopPropagation()
    const button=e.target.closest('button')
    if (!button) return
    const kind=button.dataset.kind
    if (kind) {
      box.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
      box.querySelectorAll('fieldset').forEach(panel=>panel.hidden=panel.dataset.entry!==kind)
      return
    }
    const panel=button.closest('fieldset')
    if (!panel || panel.disabled) return
    const payload={id:event.id,kind:panel.dataset.entry}
    for (const el of panel.elements) {
      if (!el.name) continue
      if (!el.reportValidity()) return
      payload[el.name]=el.type==='number'?el.value===''?null:Number(el.value):el.value.trim()
    }
    const error=panel.querySelector('.ya-error')
    if(panel.querySelector('[data-mode]')?.value==='person'){
      delete payload.recipient_org
      payload.recipient_ids=[...panel.querySelectorAll('.ya-people :checked')].map(el=>el.value)
      if(!payload.recipient_ids.length){
        error.hidden=false
        error.textContent='请选择获奖人'
        return
      }
    }
    error.hidden=true
    panel.disabled=true
    try {
      const {record}=await ctx.act('achievement',payload)
      const key=payload.kind==='honor'?'honors':'publicity'
      ctx.data[key].unshift(record)
      ctx.data.stats[key]=ctx.data[key].length
      const {count,rows}=entries(ctx,event.id)
      box.querySelector('summary .yl-tag').textContent=count
      box.querySelector('ul').innerHTML=rows
      panel.querySelectorAll('input:not([type=date],[type=checkbox]), textarea').forEach(el=>el.value='')
      panel.querySelectorAll('input[type=checkbox]').forEach(el=>el.checked=false)
      panel.querySelectorAll('.ya-people label').forEach(el=>el.hidden=false)
      if(payload.kind==='honor') panel.querySelector('[data-selected]').textContent='已选 0 人'
      else panel.querySelector('[name=platform]').value=''
      ctx.toast(payload.kind==='honor'?'荣誉已记入本场活动':'报道已保存，可继续录入其他媒体')
    } catch (err) {
      error.textContent=err.message
      error.hidden=false
    } finally {
      panel.disabled=false
    }
  })
}
