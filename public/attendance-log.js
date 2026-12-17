const labels={activity:'活动',training:'训练',daily:'历史打卡'}
const targetKey=r=>`${r.kind}:${r.id}`
const count=n=>n.toLocaleString('zh-CN')
const paths={
  back:'M21 12H3m7-7-7 7 7 7',
  reload:'M20 11a8 8 0 1 0-1 5M20 4v7h-7',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  people:'M4 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM17 4q5 3 0 6M18 14q3 1 3 6',
  activity:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-3v6m10-6v6M3 11h18M8 16h5',
  training:'M2 12h4l3-8 5 16 3-8h5',
  daily:'M21 12a9 9 0 1 1-9-9q2 0 4 1M8 11l4 4L21 5',
  arrow:'m9 5 7 7-7 7'
}
const icon=(name,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`

// One attendance record per person and target. A revoked mark remains in the
// detail list but does not affect the metrics or an individual's totals.
function summarize(rows){
  const totals={activity:0,training:0,daily:0,samples:0}
  const people=new Map()
  for(const r of rows){
    if(!r.valid)continue
    if(!people.has(r.person))people.set(r.person,{
      person:r.person,name:r.name,clubs:new Set(),activity:0,training:0,daily:0,samples:0
    })
    const p=people.get(r.person)
    if(r.clubId)p.clubs.add(r.clubId)
    p[r.kind]++
    totals[r.kind]++
    if(r.isSample){p.samples++;totals.samples++}
  }
  return {...totals,people:[...people.values()]}
}

export function openAttendanceLog(ctx){
  if(!['M002','M004'].includes(ctx.role))return ctx.toast('请使用俱乐部负责人或管理员身份查看')
  if(document.querySelector('.mc-attendance-log[open]'))return
  const {esc,official}=ctx
  const dialog=document.createElement('dialog')
  dialog.className='mc-attendance-log'
  dialog.setAttribute('aria-labelledby','al-title')
  const option=(value,text)=>`<option value="${esc(value)}">${esc(text)}</option>`
  const tabs=[['details','签到明细'],['members','按人员汇总']]
  dialog.innerHTML=`<header>
      <button data-log-back>${icon('back')}返回</button>
      <h2 id="al-title" tabindex="-1" autofocus>签到统计</h2>
      <span class="al-badge al-daily">${official?'仅台账':'演示数据'}</span>
      ${official?'':`<button data-log-refresh aria-label="刷新签到统计">${icon('reload')}刷新</button>`}
    </header>
    <main>${official?`<div class="al-panel al-empty">${icon('activity',32)}
      <h3>台账未提供个人签到明细</h3>
      <p>年度台账仅有训练人次汇总。返回年度看板，切换到“含演示数据”后可查看本机签到。</p></div>`:`
      <div class="al-panel al-filters">
        <label>俱乐部<select name="logClub"></select></label>
        <label>所属活动或训练<select name="logTarget"></select></label>
        <label>签到人<span class="al-search">${icon('search',16)}<input name="logSearch" type="search" placeholder="搜索姓名或人员编号" autocomplete="off"></span></label>
        <button data-log-reset>清空筛选</button>
      </div>
      <p role="alert" hidden></p>
      <section class="al-metrics" aria-label="签到概览"></section>
      <section class="al-panel al-results">
        <div class="al-actions">
          <div>${tabs.map(([k,name])=>`<button data-log-view="${k}">${name}</button>`).join('')}</div>
          <button data-log-clear-person hidden></button>
          <small role="status"></small>
        </div>
        <div class="al-table"></div>
        <p class="al-note"></p>
      </section>`}
    </main>`
  const q=s=>dialog.querySelector(s)
  q('[data-log-back]').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
  if(official)return

  const club=q('[name=logClub]'),target=q('[name=logTarget]'),search=q('[name=logSearch]')
  const chip=q('[data-log-clear-person]'),refresh=q('[data-log-refresh]')
  let view='details',person='',rows=[],clubs,options
  const clubName=id=>clubs.get(id)||id||'—'
  const personCell=p=>`<strong>${esc(p.name)}</strong><small>${esc(p.person)}${p.person==='M002'?' · 负责人':''}</small>`
  function updateOptions(){
    const current=target.value
    const groups=['activity','training'].map(kind=>{
      const list=[...options.values()].filter(r=>r.kind===kind&&(!club.value||r.clubId===club.value))
      if(!list.length)return ''
      return `<optgroup label="${labels[kind]}">${list.map(r=>option(targetKey(r),`${r.title} · ${r.date}${r.time?' '+r.time:''} · ${clubName(r.clubId)}${r.isSample?'（体验场）':''}`)).join('')}</optgroup>`
    })
    target.innerHTML=option('','全部类型和场次')+option('activity','全部活动')+option('training','全部训练')+
      (club.value?'':option('daily','历史打卡'))+groups.join('')
    if([...target.options].some(o=>o.value===current))target.value=current
  }
  function load(data){
    const selectedClub=club.value
    rows=data.attendance.records
    const teams=data.clubs.filter(c=>!data.managedClubId||c.id===data.managedClubId)
    clubs=new Map(teams.map(c=>[c.id,c.name]))
    club.innerHTML=(data.managedClubId?'':option('','全部俱乐部'))+teams.map(c=>option(c.id,`${c.id}　${c.name}`)).join('')
    if(clubs.has(selectedClub))club.value=selectedClub
    options=new Map()
    // Include published sessions with no sign-ins so a leader can check an empty roll.
    for(const e of [...data.events,...data.showcase]){
      if(!['待审批','已驳回'].includes(e.status)){
        options.set('activity:'+e.id,{kind:'activity',id:e.id,clubId:e.clubId,title:e.name,
          date:e.date,time:e.startTime||e.slot,isSample:e.isSample})
      }
    }
    for(const t of data.trainingHub.sessions){
      if(t.notified||t.completed)options.set('training:'+t.id,{kind:'training',id:t.id,clubId:t.clubId,title:t.title,date:t.date,time:t.slot})
    }
    for(const r of rows)if(r.kind!=='daily'&&!options.has(targetKey(r)))options.set(targetKey(r),r)
    updateOptions()
    render()
  }
  const metric=(key,title,n,suffix,hint)=>`<div class="al-${key}"><i>${icon(key,22)}</i>
    <div><span>${title}</span><strong>${count(n)} <small>${suffix}</small></strong><small>${hint}</small></div></div>`
  function table(headers,body){
    return `<table class="al-${view}"><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${
      body.map(row=>`<tr>${row.map((cell,i)=>`<td data-label="${headers[i]}">${cell}</td>`).join('')}</tr>`).join('')
    }</tbody></table>`
  }
  function details(list){
    return table(['签到人','所属俱乐部','活动或训练','签到时间（北京）','场次地点','定位来源','状态'],list.map(r=>[
      personCell(r),esc(clubName(r.clubId)),
      r.kind==='daily'?'<span class="al-badge al-daily">历史打卡</span>':
        `<strong>${esc(r.title)}</strong><small><span class="al-badge al-${r.kind}">${r.isSample?'活动 · 体验场':labels[r.kind]}</span> ${esc(r.date)} ${esc(options.get(targetKey(r))?.time)}</small>`,
      esc(r.at||'未记录'),esc(r.place||'—'),esc(r.source),
      `<span class="al-badge ${r.valid?'al-training':'al-revoked'}">${r.valid?'有效':r.cancelledAt?'训练已取消':'已撤销'}</span>`
    ]))
  }
  function members(list){
    return table(['签到人','参与俱乐部','活动次数','训练次数','历史打卡','操作'],list.map(p=>[
      personCell(p),esc([...p.clubs].map(clubName).join('、')||'—'),
      `<b>${p.activity}</b>${p.samples?`<small>含体验场 ${p.samples} 次</small>`:''}`,
      `<b>${p.training}</b>`,`<b>${p.daily}</b>`,
      `<button data-log-person="${esc(p.person)}">查看明细${icon('arrow',14)}</button>`
    ]))
  }
  function render(){
    const query=search.value.trim().toLowerCase()
    const list=rows.filter(r=>(!club.value||r.clubId===club.value)&&
      (!target.value||r.kind===target.value||targetKey(r)===target.value)&&
      (!person||person===r.person)&&`${r.person} ${r.name}`.toLowerCase().includes(query))
    const all=summarize(list)
    q('.al-metrics').innerHTML=metric('people','签到人数',all.people.length,'人','跨会按编号去重')+
      metric('activity','活动签到',all.activity,'人次',`含体验场 ${count(all.samples)} 人次`)+
      metric('training','训练签到',all.training,'人次','含负责人本人签到')+
      metric('daily','历史打卡',all.daily,'人次','仅保留旧版记录')
    const detail=view==='details'
    chip.hidden=!person
    chip.textContent=person?`${rows.find(r=>r.person===person)?.name||person} ×`:''
    for(const button of dialog.querySelectorAll('[data-log-view]')){
      button.setAttribute('aria-pressed',view===button.dataset.logView)
    }
    const n=detail?list.length:all.people.length
    q('[role=status]').textContent=`共 ${count(n)} ${detail?'条记录':'人'}`
    q('.al-table').innerHTML=n?(detail?details(list):members(all.people)):
      `<div class="al-empty">${icon('activity',30)}<h3>${rows.length?'当前筛选下暂无'+(detail?'签到记录':'有效签到'):'暂无签到记录'}</h3><p>${rows.length?'调整筛选条件后重试。':'会员或负责人首次签到后，可在这里查看出勤。'}</p></div>`
    q('.al-table').scrollTop=0
    q('.al-note').textContent='每人每场计一次，体验场单独标记，已撤销记录不计入统计。地图定位仅展示来源，场次地点为计划地点。'
  }
  club.onchange=()=>{person='';updateOptions();render()}
  target.onchange=search.oninput=chip.onclick=()=>{person='';render()}
  q('[data-log-reset]').onclick=()=>{
    person=target.value=search.value=''
    club.selectedIndex=0
    updateOptions()
    render()
  }
  q('.al-results').onclick=e=>{
    const button=e.target.closest('button')
    if(!button)return
    if(button.dataset.logView){
      person=''
      view=button.dataset.logView
    }else if(button.dataset.logPerson){
      person=button.dataset.logPerson
      view='details'
    }else return
    render()
    q('.al-actions').scrollIntoView({block:'nearest'})
  }
  refresh.onclick=async()=>{
    refresh.disabled=true
    const alert=q('[role=alert]')
    alert.hidden=true
    try{
      const data=await ctx.fresh()
      if(dialog.open)load(data)
    }catch(err){
      alert.textContent=err.message
      alert.hidden=false
    }finally{refresh.disabled=false}
  }
  load(ctx.data)
}
