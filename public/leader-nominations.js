const unavailable=row=>['待审核','已通过'].includes(row.nomination?.status)?row.nomination.status:
  row.blocked?'已提报或已评优':''
const attendance=items=>items.filter(item=>item.attended).length
const remaining=board=>Math.max(0,board.limit-board.used)
const selectable=board=>Math.min(remaining(board),board.rows.filter(row=>!unavailable(row)).length)

function roster({esc},board){
  const {rows,year}=board
  const available=selectable(board)
  const member=row=>{
    const name=`<span>${esc(row.name)} <small>${esc(row.id)}</small></span>`
    const status=unavailable(row)
    const label=available&&!status
      ?`<label><input type="checkbox" name="nominee" value="${esc(row.id)}">${name}</label>`
      :name
    return `<tr>
      <th scope="row">${label}${status?`<small>${esc(status)}</small>`:''}</th>
      <td>${attendance(row.activities)}</td><td>${attendance(row.trainings)}</td><td>${row.honors.length}</td>
    </tr>`
  }
  return `<div class="yl-heading">
    <h2>俱乐部会员清单</h2>
    <span class="yl-tag">${rows.length} 人</span>
  </div>
  <section class="yl-card ln-roster" aria-label="俱乐部会员清单">
    <div class="yl-row">
      <h3>${esc(year)} 年参与情况</h3>
      <input type="search" aria-label="搜索会员姓名或编号" placeholder="姓名或编号" autocomplete="off">
    </div>
    ${available?`<p class="yl-note">勾选年度优秀会员候选人，最多可选 ${available} 人。</p>`:''}
    <div class="ln-scroll">
      <table aria-label="本俱乐部会员年度参与情况">
        <thead><tr><th>会员</th><th>活动到场</th><th>训练签到</th><th>关联荣誉</th></tr></thead>
        <tbody>${rows.map(member).join('')}</tbody>
      </table>
      <p class="yl-note" ${rows.length?'hidden':''}>${rows.length?'未找到匹配的会员':'暂无会员'}</p>
    </div>
  </section>`
}

function nominationCard({esc},board){
  const {rows,year,limit}=board
  const available=remaining(board)
  const results=rows.filter(r=>r.nomination).map(r=>{
    const n=r.nomination
    const color=n.status==='已通过'?'green':n.status==='待审核'?'violet':'grey'
    return `<article data-person="${esc(r.id)}">
      <div class="yl-row"><b>${esc(r.name)} <small>${esc(r.id)}</small></b>
        <span class="yl-tag ${color}">${esc(n.status)}</span>
      </div>
      <p class="yl-note">${n.reviewedAt?'审核时间':'提报时间'}　${esc(n.reviewedAt||n.submittedAt)}</p>
      ${n.reason?`<p class="yl-note">推荐理由　${esc(n.reason)}</p>`:''}
      ${n.note?`<p class="yl-note">审核意见　${esc(n.note)}</p>`:''}
    </article>`
  }).join('')
  return `<div class="yl-heading">
    <h2>${esc(year)} 年度优秀会员</h2>
    <span class="yl-tag">剩余 ${available} 人</span>
  </div>
  <section class="yl-card ln-awards" aria-label="提报年度优秀会员">
    <div class="yl-row">
      <h3>本年度可提报 ${limit} 人</h3>
      <button class="yl-link" type="button" data-do="refresh">刷新</button>
    </div>
    <p class="yl-note">按会员人数的 10% 向下取整，有会员的俱乐部至少 1 名。管理员在「年度优秀会员」中直接审核。</p>
    ${results}
    ${selectable(board)?`<div class="ln-submit">
      <div class="ln-preview" aria-live="polite"></div>
      <div class="ln-reason"></div>
      <p class="yl-error" role="alert" hidden></p>
      <button class="yl-btn" type="submit" disabled>提报年度优秀会员</button>
    </div>`:`<p class="yl-note ln-limit">${limit&&!available?'本年度提报名额已用完':'暂无可提报的会员'}</p>`}
  </section>`
}

export function leaderNominations(ctx){
  const board=ctx.data.nominations
  if(ctx.role!=='M002'||!board)return ''
  return `<form class="ln-nomination">${roster(ctx,board)}${nominationCard(ctx,board)}</form>`
}

export function bindLeaderNominations(host,ctx){
  const form=host.querySelector('.ln-nomination')
  if(!form||ctx.role!=='M002')return
  const search=form.querySelector('input[type=search]')
  const rows=form.querySelectorAll('tbody tr')
  search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
  search.oninput=()=>{
    const term=search.value.trim().toLowerCase()
    let matches=0
    for(const row of rows){
      row.hidden=!row.cells[0].textContent.toLowerCase().includes(term)
      if(!row.hidden)matches++
    }
    form.querySelector('.ln-scroll p').hidden=matches>0
    form.querySelector('.ln-scroll').scrollTop=0
  }
  const {esc,act,refresh,toast}=ctx
  const board=ctx.data.nominations
  const available=selectable(board)
  if(!available){
    form.onsubmit=e=>e.preventDefault()
    return
  }
  const members=new Map(board.rows.map(member=>[member.id,member]))
  const checkboxes=[...form.querySelectorAll('[name=nominee]')]
  const selected=()=>checkboxes.filter(box=>box.checked).map(box=>box.value)
  const preview=form.querySelector('.ln-preview')
  const reason=form.querySelector('.ln-reason')
  const submit=form.querySelector('[type=submit]')
  const error=form.querySelector('[role=alert]')
  function selection(){
    const ids=selected()
    error.hidden=true
    submit.disabled=!ids.length||ids.length>available
    for(const box of checkboxes)box.disabled=!box.checked&&ids.length>=available
    preview.innerHTML=ids.map(id=>{
      const member=members.get(id)
      return `<div class="yl-roll"><div class="yl-row">
        <b>${esc(member.name)} · ${esc(id)}</b>
        <button class="yl-link" type="button" data-remove="${esc(id)}">移除</button>
      </div>活动到场 ${attendance(member.activities)} 场 · 训练签到 ${attendance(member.trainings)} 场
      ${member.honors.map(h=>`<p>${esc([h.personal?'个人荣誉':'活动荣誉',h.level,h.name,h.activityName].filter(Boolean).join(' · '))}</p>`).join('')}
      </div>`
    }).join('')
    if(!ids.length)reason.replaceChildren()
    else if(!reason.firstChild)reason.innerHTML=`<label class="yl-field"><span>推荐理由 <small>${available>1?'选填，多人提报时共用':'选填'}</small></span>
      <textarea name="reason" rows="2" maxlength="300" placeholder="可填写参与表现或获奖情况"></textarea>
    </label>`
  }
  for(const box of checkboxes)box.onchange=selection
  preview.onclick=e=>{
    const box=checkboxes.find(b=>b.value===e.target.dataset.remove)
    if(!box||submit.disabled)return
    box.checked=false
    selection()
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    const people=selected()
    if(submit.disabled||!people.length||people.length>available)return
    const note=form.elements.reason
    submit.disabled=note.disabled=true
    for(const box of checkboxes)box.disabled=true
    error.hidden=true
    try{
      await act('merit.nominate',{clubId:board.clubId,people,reason:note.value.trim()})
    }catch(err){
      note.disabled=false
      selection()
      error.textContent=err.message
      error.hidden=false
      return
    }
    try{await refresh()}catch{return toast('提报成功，请刷新查看最新记录')}
    toast('已提报，等待管理员审核')
  }
}
