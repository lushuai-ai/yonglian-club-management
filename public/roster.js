// A member can have several membership periods in one club. Count people once,
// group their clubs by ID, and retain all periods for the membership totals.
export function rosterRows({ctx:{data},clubs,official}) {
  if(official)return []
  const names=new Map(clubs.map(c=>[c.id,c.name]))
  const people=new Map(data.people.map(p=>[p.id,{id:p.id,name:p.name,clubs:new Map()}]))
  for(const m of data.memberships){
    const person=people.get(m.person_id)
    if(!person)continue
    const id=m.club_id
    const entry=person.clubs.get(id)||{id,name:names.get(id)||id,terms:0,imports:0}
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

export function renderRoster(root,vm,state,{icon,segments,count,back,switchSource}) {
  const {clubs,official,stats,ctx:{data,esc}}=vm
  const people=rosterRows(vm)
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
          <footer>已录入 ${clubs.length} 家${clubs.length<33?`，另有 ${33-clubs.length} 家待确认`:''}。缺少训练记录时显示“未填”。</footer>
        </div>
      </section>
      <section class="yr-panel yr-members" aria-label="会员名单">
        <div class="yr-tools"><h2>会员名单</h2><span class="yr-badge" id="yr-total" role="status"></span>
          ${official?'':segments([['all','全部'],['multi','跨会会员'],['import','Excel 导入']],'scope',state.scope)+search('memberSearch','搜索姓名、编号或俱乐部',state.query)}
        </div>
        <div class="yr-scroll yr-table">
          <table><thead><tr><th>会员姓名</th><th>人员编号</th><th>所属俱乐部</th><th>加入家数</th><th>来源</th></tr></thead><tbody></tbody></table>
          <div class="yr-empty" hidden></div>
        </div>
        <footer class="yr-pager"></footer>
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
    const recorded=!c||c.sessions>0
    $('.yr-metrics').innerHTML=
      metric('users',c?'本会会员':'去重会员',official?null:rows.length,'人',official?'会籍未填':`${count(terms)} 条会籍`)+
      metric('clubs','跨会会员',official?null:multi,'人',official?'会籍未填':`占比 ${rows.length?Math.round(1000*multi/rows.length)/10:0}%`)+
      metric('calendar','训练次数',recorded?totals.sessions:null,'次',recorded?`${count(totals.hours)} 课时`:'暂无记录')+
      metric('training','参训人次',recorded?totals.attendances:null,'人次',c?esc(c.name):`${clubs.filter(x=>x.sessions).length} 家已登记`)
    listMembers()
    revealClub()
  }
  function memberRow(p){
    const all=[...p.clubs.values()].sort((a,b)=>Number(b.id===state.club)-Number(a.id===state.club))
    const tags=all.map(c=>`<button data-affiliation="${esc(c.id)}" aria-pressed="${state.club===c.id}" title="查看${esc(c.name)}的会员">${esc(c.name)}</button>`).join('')
    return `<tr data-member="${esc(p.id)}">
      <td><div class="yr-name"><i aria-hidden="true">${esc(Array.from(p.name)[0])}</i><strong>${esc(p.name)}</strong></div></td>
      <td>${esc(p.id)}</td><td><div class="yr-tags">${tags}</div></td>
      <td>${all.length} 家</td><td>${p.imports?`<span class="yr-import">${p.imports===p.terms?'Excel 导入':'演示＋导入'}</span>`:'演示'}</td>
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
  root.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(!b)return
    const key=b.dataset
    if('rosterBack' in key)return back()
    if('showDemo' in key)return switchSource('all')
    if(key.source)return switchSource(key.source)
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
  $('[name=clubSearch]').oninput=e=>{state.clubQuery=e.target.value;filterClubs()}
  if(!official)$('[name=memberSearch]').oninput=e=>{state.query=e.target.value;state.page=1;listMembers()}
  filterClubs()
  selectClub()
}
