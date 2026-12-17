import {portraitRows,portraitContent,updatePortraitFilters,visitors} from './member-portrait.js'

// A member can have several membership periods in one club. Count people once,
// group their clubs by ID, and retain all periods for the membership totals.
export function rosterRows({ctx:{data},clubs,official}) {
  if(official)return []
  const directory=new Map(clubs.map(c=>[c.id,c]))
  const people=new Map(data.people.map(p=>[p.id,{id:p.id,name:p.name,clubs:new Map()}]))
  for(const m of data.memberships){
    const person=people.get(m.person_id)
    if(!person)continue
    const id=m.club_id
    const club=directory.get(id)
    const entry=person.clubs.get(id)||{id,name:club?.name||id,organization:club?.profile?.organization,terms:0,imports:0}
    if(m.join_date&&(!entry.joinedAt||m.join_date<entry.joinedAt))entry.joinedAt=m.join_date
    entry.terms++
    if(m.source==='本地导入')entry.imports++
    person.clubs.set(id,entry)
  }
  return [...people.values()].filter(p=>p.clubs.size).map(p=>({
    ...p,search:[p.name,p.id,...Array.from(p.clubs.values(),c=>`${c.id} ${c.name}`)].join(' ').toLowerCase()
  }))
}

// The selected club scopes counts and import status, but never hides a
// member's other affiliations.
export function clubRoster(people,id) {
  const rows=people.filter(p=>!id||p.clubs.has(id)).map(p=>{
    const group=id?[p.clubs.get(id)]:[...p.clubs.values()]
    return {...p,terms:group.reduce((v,g)=>v+g.terms,0),imports:group.reduce((v,g)=>v+g.imports,0)}
  })
  return {
    rows,
    terms:rows.reduce((v,p)=>v+p.terms,0),
    multi:rows.filter(p=>p.clubs.size>1).length
  }
}

// Imported profile IDs and membership IDs are different namespaces.
export function rosterCertificates(records,{official,club,personId}={}) {
  const selected=(records||[]).filter(r=>!club||r.clubIds.includes(club))
  // Account bindings are part of the local demo, never the original ledger.
  if(official)return personId?[]:selected.filter(r=>r.source==='台账导入').map(r=>({
    ...r,personId:null,personName:'匿名档案 '+r.profileId
  }))
  return personId?selected.filter(r=>r.personId===personId):selected
}

export function renderRoster(root,vm,state,{icon,segments,count,back,switchSource,onPortrait}) {
  const {clubs,official,stats,ctx:{data,esc}}=vm
  const people=rosterRows(vm)
  const names=new Map(clubs.map(c=>[c.id,c.name]))
  const certificateCounts=new Map()
  const size=20
  const $=s=>root.querySelector(s)
  const options=clubs.map(c=>`<option value="${esc(c.id)}">${esc(c.id)}　${esc(c.name)}${official?'':`　${count(c.members)} 人`}</option>`)
  const search=(name,placeholder,value)=>`<label class="yr-search">${icon('search',17)}
    <input type="search" name="${name}" aria-label="${placeholder}" placeholder="${placeholder}" value="${esc(value)}" autocomplete="off"></label>`
  root.className='yd-admin yr-board'
  root.innerHTML=`<header class="yr-header">
    <button class="yd-return" data-roster-back>${icon('back',18)}${state.nested?'返回上一级':'返回年度看板'}</button>
    <h1>俱乐部与会员</h1><span class="yr-year">2026 年</span>
    ${segments([['all','含演示数据'],['official','仅台账']],'source',official?'official':'all')}
    <button class="yd-primary" data-module="importMembers">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5"/></svg>从 Excel 导入会籍</button>
  </header>
  <main class="yr-main">
    <div class="yr-filter">
      <label for="yr-club">选择俱乐部</label>
      <div class="yr-select"><select name="rosterClub" id="yr-club"><option value="">全部俱乐部（${clubs.length} 家）</option>${options.join('')}</select>${icon('down',18)}</div>
      <button type="button" class="yr-reset" data-pick-club="" hidden>查看全部</button>
      <button type="button" class="yr-edit-profile" data-module="clubProfile">编辑俱乐部资料</button>
      <span>${official?'仅统计年度台账，未收录正式会员名单。':`按人员编号去重，同一会员只显示一行。<b>本机导入 ${count(data.imported)} 条会籍</b>`}</span>
    </div>
    <section class="yr-metrics" aria-label="年度概览"></section>
    <div class="yr-columns">
      <section class="yr-panel yr-directory" aria-label="俱乐部概览">
        <div class="yr-tools"><h2>俱乐部概览</h2><span class="yr-badge" id="yr-club-total"></span>
          <button class="yr-expand" aria-expanded="false" aria-controls="yr-clubs">展开 ${icon('down',16)}</button>
          ${search('clubSearch','搜索俱乐部名称或编号',state.clubQuery)}
        </div>
        <div id="yr-clubs">
          <div class="yr-scroll yr-club-scroll">
            <div class="yr-line yr-labels"><span>俱乐部</span><span>会员人数</span><span>训练次数</span><span>参训人次</span></div>
            ${clubs.map(c=>`<button class="yr-line" data-pick-club="${esc(c.id)}" aria-pressed="false">
              <span><small>${esc(c.id)}</small>${esc(c.name)}</span>
              <strong>${count(c.members)}</strong><span>${count(c.sessions||null)}</span><span>${count(c.sessions?c.attendances:null)}</span>
            </button>`).join('')}
            <p class="yr-empty" hidden>没有找到这家俱乐部</p>
          </div>
          <footer>共 ${count(stats.clubs)} 家，名册已录入 ${clubs.length} 家。缺少训练数据时显示“未填”。</footer>
        </div>
      </section>
      <section class="yr-panel yr-members" aria-label="会员名单">
        <div class="yr-tools"><h2>会员名单</h2><span class="yr-badge" id="yr-total" role="status"></span>
          ${official?'':`<button class="yr-library" data-portrait-open>${icon('dashboard',16)}会员画像${icon('right',14)}</button>`}
          <button class="yr-library" data-cert-library>${icon('note',16)}证书库 <span></span>${icon('right',14)}</button>
          ${official?'':segments([['all','全部'],['multi','跨会会员'],['import','Excel 导入']],'scope',state.scope)+search('memberSearch','搜索姓名、编号或俱乐部',state.query)}
        </div>
        <div class="yr-scroll yr-table">
          <table><thead><tr><th>会员姓名</th><th>人员编号</th><th>所属俱乐部</th><th>加入家数</th><th>来源</th><th>持证情况</th></tr></thead><tbody></tbody></table>
          <div class="yr-empty" hidden></div>
        </div>
        <footer class="yr-pager"></footer>
      </section>
      ${official?'':`<section class="yr-panel yr-portrait" aria-label="会员画像" hidden>
        <div class="yr-tools">
          <button class="yd-return" data-portrait-back>${icon('back',16)}会员名单</button>
          <h2>会员画像</h2>
          <div class="yr-select"><select name="portraitPerson" aria-label="选择会员"></select>${icon('down',18)}</div>
        </div>
        <div class="yr-scroll yr-portrait-content"></div>
      </section>`}
      <section class="yr-panel yr-certificates" aria-label="证书库" hidden>
        <div class="yr-tools">
          <button class="yd-return" data-cert-back>${icon('back',16)}会员名单</button>
          <h2>证书库</h2><span class="yr-badge" id="yr-cert-total" role="status"></span>
          ${official?'':'<button class="yd-primary" data-cert-add aria-haspopup="dialog">＋ 登记证书</button>'}
        </div>
        <div class="yr-cert-filters">
          <button data-cert-all hidden></button>
          <label class="yr-search">${icon('search',17)}
            <input type="search" data-cert-search aria-label="搜索证书、人员、俱乐部或发证单位" placeholder="搜索证书、人员、俱乐部或发证单位" value="${esc(state.certQuery||'')}" autocomplete="off">
          </label>
        </div>
        <div class="yr-scroll yr-cert-list"></div>
        <footer>${official?'仅台账 · 只读。':''}未关联会员的档案不计入个人持证数。</footer>
      </section>
    </div>
  </main>`
  const clubButtons=[...root.querySelectorAll('.yr-line[data-pick-club]')]
  function filterClubs() {
    const q=state.clubQuery.trim().toLowerCase()
    let n=0
    clubButtons.forEach((b,i)=>{
      b.hidden=!`${clubs[i].id} ${clubs[i].name}`.toLowerCase().includes(q)
      if(!b.hidden)n++
    })
    $('#yr-club-total').textContent=n+' 家'
    $('.yr-club-scroll p').hidden=!!n
  }
  function metric(symbol,title,n,unit,desc){
    return `<article><i>${icon(symbol,22)}</i><div>${title}<strong>${count(n)}${n==null?'':`<small>${unit}</small>`}</strong></div><span>${desc}</span></article>`
  }
  function revealClub(){
    const list=$('.yr-club-scroll')
    const selected=$('.yr-line[aria-pressed=true]')
    if(!selected){list.scrollTop=0;return}
    const top=selected.offsetTop
    const header=$('.yr-labels').offsetHeight
    if(top<list.scrollTop+header||top+selected.offsetHeight>list.scrollTop+list.clientHeight){
      list.scrollTop=top-(list.clientHeight-header-selected.offsetHeight)/2-header
    }
  }
  let rows=[]
  function selectClub() {
    const c=clubs.find(c=>c.id===state.club)
    state.club=c?.id||''
    $('[name=rosterClub]').value=state.club
    $('.yr-reset').hidden=!c
    $('.yr-edit-profile').dataset.id=state.club
    for(const b of clubButtons){
      const selected=b.dataset.pickClub===state.club
      b.setAttribute('aria-pressed',selected)
    }
    const totals=c||stats
    const group=clubRoster(people,state.club)
    const {terms,multi}=group
    rows=group.rows
    const records=rosterCertificates(data.certificates,{official,club:state.club})
    certificateCounts.clear()
    for(const {personId} of records)if(personId)certificateCounts.set(personId,(certificateCounts.get(personId)||0)+1)
    $('[data-cert-library] span').textContent=count(records.length)
    const recorded=!c||c.sessions>0
    $('.yr-metrics').innerHTML=
      metric('users',c?'本会会员':'去重会员',official?null:rows.length,'人',official?'会籍未填':`${count(terms)} 条会籍`)+
      metric('clubs','跨会会员',official?null:multi,'人',official?'会籍未填':`占比 ${rows.length?Math.round(1000*multi/rows.length)/10:0}%`)+
      metric('calendar','训练次数',recorded?totals.sessions:null,'次',recorded?`${count(totals.hours)} 课时`:'暂无记录')+
      metric('training','参训总人次',recorded?totals.attendances:null,'人次',official?'历史台账':'含汇总台账')
    listMembers()
    showDirectory()
    revealClub()
  }
  function memberRow(p){
    const n=certificateCounts.get(p.id)
    const all=[...p.clubs.values()].sort((a,b)=>Number(b.id===state.club)-Number(a.id===state.club))
    const tags=all.map(c=>`<button data-affiliation="${esc(c.id)}" aria-pressed="${state.club===c.id}" title="查看${esc(c.name)}的会员">${esc(c.name)}</button>`).join('')
    return `<tr data-member="${esc(p.id)}">
      <td><button class="yr-name" data-portrait-person="${esc(p.id)}" aria-label="查看${esc(p.name)}的会员画像"><i aria-hidden="true">${esc(Array.from(p.name)[0])}</i><strong>${esc(p.name)}</strong>${icon('right',14)}</button></td>
      <td>${esc(p.id)}</td><td><div class="yr-tags">${tags}</div></td>
      <td>${all.length} 家</td><td>${p.imports?`<span class="yr-import">${p.imports===p.terms?'Excel 导入':'演示＋导入'}</span>`:'演示'}</td>
      <td><button class="yr-cert-count${n?' yr-certified':''}" data-cert-person="${esc(p.id)}"
        aria-label="查看${esc(p.name)}的持证情况，${n?count(n)+' 张':'未登记'}">${n?count(n)+' 张':'未登记'}${icon('right',14)}</button></td>
    </tr>`
  }
  function listMembers() {
    const q=state.query.trim().toLowerCase()
    const matches=rows.filter(p=>p.search.includes(q)&&(state.scope==='all'||(state.scope==='multi'?p.clubs.size>1:p.imports>0)))
    const n=matches.length,pages=Math.max(1,Math.ceil(n/size))
    state.page=Math.min(pages,Math.max(1,state.page))
    const start=(state.page-1)*size
    $('#yr-total').textContent=official?'未填':`${count(n)} 人`
    for(const button of root.querySelectorAll('[data-scope]'))button.setAttribute('aria-pressed',button.dataset.scope===state.scope)
    $('tbody').innerHTML=matches.slice(start,start+size).map(memberRow).join('')
    $('.yr-table').scrollTop=0
    const empty=$('.yr-table .yr-empty')
    empty.hidden=!!n
    if(!n)empty.innerHTML=official?'台账尚未收录正式会籍。本机导入的记录仅在“含演示数据”中可见。<button data-show-demo>查看含演示数据的名单</button>':
      `当前条件下没有${state.scope==='import'?'从 Excel 导入的':''}会员记录<button data-clear>清除筛选</button>`
    const pager=$('.yr-pager')
    pager.hidden=official
    pager.innerHTML=`<span>共 ${count(n)} 人${n?` · 第 ${start+1}–${Math.min(start+size,n)} 人`:''}</span>
      <button data-step="-1" ${state.page<=1?'disabled':''} aria-label="上一页">${icon('back',16)}</button>
      ${state.page} / ${pages}
      <button data-step="1" ${state.page>=pages?'disabled':''} aria-label="下一页">${icon('right',16)}</button>`
  }
  let portraitOrigin,portraits=[],trialPeople
  function selectPortrait(id,filtering=false){
    const person=portraits.find(p=>p.id===id)
    state.portraitPerson=person?.id||''
    onPortrait?.(state.portraitPerson||'all')
    $('[name=portraitPerson]').value=state.portraitPerson
    const panel=$('.yr-portrait-content')
    panel.innerHTML=portraitContent(portraits,person,{esc,icon,count,names,club:state.club,trialPeople,filters:state.portraitFilters})
    panel.scrollTop=0
    if(filtering){
      const list=panel.querySelector('.yr-group-list')
      if(!list)return
      if(panel.scrollHeight>panel.clientHeight){
        // Keep the chart controls in reach while revealing the first matching rows.
        const top=list.getBoundingClientRect().top-panel.getBoundingClientRect().top
        panel.scrollTop=Math.max(0,top+150-panel.clientHeight)
      }else panel.querySelector('.yr-group-detail').scrollIntoView({block:'start'})
    }
  }
  function filterPortrait(key,value){
    state.portraitFilters=updatePortraitFilters(state.portraitFilters||{},key,value)
    selectPortrait('',key!=='clear')
  }
  function showPortrait(){
    portraits=portraitRows(rows,data.memberProfiles,state.club)
    trialPeople=visitors(data.memberProfiles,state.club)
    const select=$('[name=portraitPerson]')
    select.innerHTML=`<option value="">全部会员（${count(rows.length)} 人）</option>`+
      rows.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.id)}</option>`).join('')
    selectPortrait(state.portraitPerson)
  }
  function showDirectory(){
    const portrait=!official&&!!state.portraitView
    $('.yr-members').hidden=!!state.certView||portrait
    if(!official)$('.yr-portrait').hidden=!portrait
    $('.yr-certificates').hidden=!state.certView
    if(portrait)return showPortrait()
    onPortrait?.(null)
    if(!state.certView)return
    const person=rows.find(p=>p.id===state.certPerson)
    if(!person)state.certPerson=''
    const chip=$('[data-cert-all]')
    chip.hidden=!person
    chip.innerHTML=person?`${esc(person.name)} · ${esc(person.id)} ${icon('close',14)}`:''
    chip.title='清除持证人筛选'
    listCertificates()
  }
  function listCertificates(){
    const q=state.certQuery?.trim().toLowerCase()
    const records=rosterCertificates(data.certificates,{official,club:state.club,personId:state.certPerson})
    const matches=records.filter(r=>!q||[r.name,r.personName,r.personId,r.profileId,r.issuer,r.issued,r.source,r.row,
      ...r.clubIds,...r.clubIds.map(id=>names.get(id))].join(' ').toLowerCase().includes(q))
    $('#yr-cert-total').textContent=count(matches.length)+' 张'
    const list=$('.yr-cert-list')
    list.innerHTML=matches.map(r=>{
      const id=esc(r.id)
      const holderId=r.personId||r.profileId
      const holder=esc(r.personName?.includes(holderId)?r.personName:[r.personName,holderId].filter(Boolean).join(' · '))
      const clubs=r.clubIds.map(id=>esc(names.get(id)||id)).join('、')||'未关联俱乐部'
      const source=esc(r.source)+(r.row?` · 持证情况 第 ${esc(r.row)} 行`:'')
      return `<article data-cert-record="${id}">
        <div><h3>${esc(r.name)}</h3><p>${holder}　${clubs}</p>
          <p>发证单位　${esc(r.issuer||'未填')}　·　发证日期　${esc(r.issued||'未填')}</p></div>
        <div class="yr-cert-actions"><small>${source}</small>
          ${r.hasImage?`<button data-cert-photo="${id}" aria-haspopup="dialog">查看照片</button>`:''}
          ${canEdit(r)?`<button data-cert-edit="${id}" aria-haspopup="dialog">编辑</button><button data-cert-delete="${id}">删除</button>`:''}
        </div>
      </article>`
    }).join('')||`<p class="yr-empty">${q?'没有符合条件的证书<button data-cert-clear>清除搜索</button>':'暂无证书登记'}</p>`
    list.scrollTop=0
  }
  function canEdit(r){
    return !official&&r.source==='管理员登记'&&r.id.startsWith('member-')
  }
  async function certificateAction(button){
    const {certPhoto,certEdit,certDelete,certAdd}=button.dataset
    button.disabled=true
    try{
      const {editCertificate,viewCertificate,deleteCertificate}=await import('./certificates.js')
      if(certAdd!=null&&!official){
        await editCertificate(vm.ctx,{personId:state.certPerson,clubId:state.club})
        return
      }
      const record=data.certificates.find(r=>r.id===(certPhoto||certEdit||certDelete))
      if(!record)return
      if(certPhoto)await viewCertificate(vm.ctx,record)
      else if(canEdit(record)){
        if(certEdit)await editCertificate(vm.ctx,{record})
        else await deleteCertificate(vm.ctx,record)
      }
    }catch(err){vm.ctx.toast(err.message)}
    finally{button.disabled=false}
  }
  root.addEventListener('click',e=>{
    const slice=e.target.closest('[data-portrait-slice]')
    if(!official&&slice)return filterPortrait('tier',slice.dataset.portraitSlice)
    const b=e.target.closest('button')
    if(!b)return
    const key=b.dataset
    if('rosterBack' in key)return back()
    if('showDemo' in key)return switchSource('all')
    if(key.source)return switchSource(key.source)
    if(!official&&'portraitTier' in key)return filterPortrait('tier',key.portraitTier)
    if(!official&&'portraitTalent' in key)return filterPortrait('talent',key.portraitTalent)
    if(!official&&'portraitRecorded' in key)return filterPortrait('recorded',key.portraitRecorded)
    if(!official&&'portraitClear' in key)return filterPortrait('clear')
    if(!official&&'portraitPick' in key){
      selectPortrait(key.portraitPick)
      $('[name=portraitPerson]').focus()
      return
    }
    if(!official&&('portraitOpen' in key||'portraitPerson' in key||'portraitBack' in key)){
      state.portraitFilters={}
      state.portraitView=!('portraitBack' in key)
      if(state.portraitView)portraitOrigin=b
      state.portraitPerson=key.portraitPerson||''
      showDirectory()
      const origin=portraitOrigin?.isConnected?portraitOrigin:$('[data-portrait-open]')
      if(state.portraitView)$('[name=portraitPerson]').focus()
      else origin.focus()
      return
    }
    if('certClear' in key){
      const input=$('[data-cert-search]')
      state.certQuery=input.value=''
      listCertificates()
      input.focus()
      return
    }
    if('certLibrary' in key||key.certPerson||'certAll' in key||'certBack' in key){
      state.portraitView=false
      const previous=state.certPerson
      state.certView=!('certBack' in key)
      state.certPerson=key.certPerson||''
      state.certQuery=$('[data-cert-search]').value=''
      showDirectory()
      const member=previous&&$(`[data-cert-person="${CSS.escape(previous)}"]`)
      const target=state.certView?$('[data-cert-back]'):member||$('[data-cert-library]')
      target.focus()
      return
    }
    if('certAdd' in key||key.certPhoto||key.certEdit||key.certDelete)return certificateAction(b)
    if(b.matches('.yr-expand')){
      const opened=$('.yr-directory').classList.toggle('yr-open')
      if(opened)revealClub()
      b.setAttribute('aria-expanded',opened)
      b.innerHTML=`${opened?'收起':'展开'} ${icon('down',16)}`
    }
    if('step' in key){state.page+=Number(key.step);listMembers()}
    if(key.scope){state.scope=key.scope;state.page=1;listMembers()}
    if('clear' in key||'affiliation' in key||'pickClub' in key){
      if('clear' in key||'affiliation' in key){
        state.scope='all'
        state.query=$('[name=memberSearch]').value=''
      }
      pick(key.affiliation||key.pickClub||'')
    }
  })
  function pick(id){
    if(state.club!==id){
      state.portraitPerson=''
      state.portraitFilters={}
    }
    state.club=id
    state.page=1
    if(state.clubQuery){
      state.clubQuery=$('[name=clubSearch]').value=''
      filterClubs()
    }
    const url=new URL(location.href)
    if(id)url.searchParams.set('club',id)
    else url.searchParams.delete('club')
    history.replaceState(history.state,'',url)
    selectClub()
    if($('.yr-directory').classList.contains('yr-open'))$('.yr-expand').click()
  }
  $('[name=rosterClub]').onchange=e=>pick(e.target.value)
  if(!official)$('[name=portraitPerson]').onchange=e=>selectPortrait(e.target.value)
  if(!official)$('.yr-portrait-content').onchange=e=>{
    if(e.target.matches('[data-portrait-tag]'))filterPortrait('tag',e.target.value)
  }
  $('[name=clubSearch]').oninput=e=>{state.clubQuery=e.target.value;filterClubs()}
  $('[data-cert-search]').oninput=e=>{state.certQuery=e.target.value;listCertificates()}
  if(!official)$('[name=memberSearch]').oninput=e=>{state.query=e.target.value;state.page=1;listMembers()}
  filterClubs()
  selectClub()
}
