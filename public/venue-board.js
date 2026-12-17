const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10)
const isDate=value=>/^20\d\d-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value

function occupancy(row){
  if(!row)return ['free','空闲']
  if(row.kind==='training')return ['training','训练']
  if(row.kind==='event')return row.status==='待审批'?['pending','活动预占']:['event','活动占用']
  if(row.name==='场馆自留')return ['held','场馆自留']
  return ['booking','历史预约']
}

export async function openBoard(ctx,requested,openWechat){
  const {esc}=ctx
  let date=isDate(requested)?requested:today(),data=ctx.data,loading=false
  const d=document.createElement('dialog')
  d.className='vb-board'
  d.setAttribute('aria-label','场地情况')
  d.innerHTML=`<header><div>
    <button data-vb="back">‹ 返回</button><h2>场地情况</h2>
    <button data-vb="refresh">刷新</button>
  </div></header>
  <section class="vb-body">
    <div class="vb-top">
      <div><h3>本机排期 <span>本地演示</span></h3>
      <p>仅显示本机占用，不代表微信余量。请在训练申请中预约场地。</p></div>
      <button data-vb="wechat">永联文体馆 · 微信小程序场次 <span aria-hidden="true">→</span></button>
    </div>
    <div class="vb-tools">
      <div class="vb-date">
        <button data-vb="prev" aria-label="前一天">‹</button>
        <input type="date" data-vb="date" aria-label="排期日期" min="2000-01-01" max="2099-12-31">
        <button data-vb="next" aria-label="后一天">›</button>
        <button data-vb="today">今天</button>
      </div>
      <div class="vb-count" aria-live="polite"></div>
    </div>
    <p class="vb-notice" role="status"></p>
    <div class="vb-matrix" role="region" aria-label="场地时段表" tabindex="0"></div>
  </section>`
  const $=s=>d.querySelector(s)
  const input=$('[data-vb=date]'),notice=$('.vb-notice')
  function render(){
    input.value=date
    $('[data-vb=prev]').disabled=date===input.min
    $('[data-vb=next]').disabled=date===input.max
    $('[data-vb=today]').setAttribute('aria-pressed',date===today())
    const {venues,slots,occupied}=data.leisure
    const clubs=new Map(data.clubs.map(c=>[c.id,c.name]))
    const day=new Map(occupied.filter(r=>r.date===date).map(r=>[r.venueId+'|'+r.slot,r]))
    let used=0
    function cell(venue,slot){
      const item=day.get(venue.id+'|'+slot)
      const [state,label]=occupancy(item)
      if(item)used++
      const name=item?.name,club=clubs.get(item?.clubId)||item?.clubId
      return `<td data-slot="${esc(slot)}" data-state="${state}">
        <time>${esc(slot)}</time><span>${label}</span>
        ${name&&name!==label?`<strong>${esc(name)}</strong>`:''}
        ${club?`<small>${esc(club)}</small>`:''}
      </td>`
    }
    $('.vb-matrix').innerHTML=`<table aria-label="${date} 场馆排期">
      <thead><tr><th scope="col">场地 / 北京时间</th>${slots.map(s=>`<th scope="col">${esc(s)}</th>`).join('')}</tr></thead>
      <tbody>${venues.map(v=>`<tr data-venue-id="${esc(v.id)}"><th scope="row">${esc(v.name)}</th>${slots.map(s=>cell(v,s)).join('')}</tr>`).join('')}</tbody>
    </table>`
    $('.vb-count').innerHTML=`${venues.length} 处场地 <span>空闲 <b>${venues.length*slots.length-used}</b> 场次</span><span>占用 <b>${used}</b> 场次</span>`
  }
  async function refresh(){
    if(loading||!d.open)return
    loading=true
    $('[data-vb=refresh]').disabled=true
    notice.textContent=''
    try{
      data=await ctx.fresh()
      if(d.open)render()
    }catch{
      notice.textContent='刷新失败，当前显示上次读取的排期，请稍后重试。'
    }finally{
      loading=false
      $('[data-vb=refresh]').disabled=false
    }
  }
  function onRevision(e){
    if(data.revision!==e.detail&&!document.hidden)refresh()
  }
  input.addEventListener('change',()=>{
    if(input.validity.valid&&isDate(input.value))date=input.value
    render()
  })
  d.addEventListener('click',e=>{
    const action=e.target.closest('button')?.dataset.vb
    if(action==='back')return d.close()
    if(action==='refresh')return refresh()
    if(action==='wechat')return openWechat(date)
    if(!['prev','next','today'].includes(action))return
    date=action==='today'?today():new Date(Date.parse(date)+(action==='next'?1:-1)*86400000).toISOString().slice(0,10)
    render()
  })
  d.addEventListener('close',()=>{
    document.removeEventListener('yl-revision',onRevision)
    d.remove()
  },{once:true})
  document.addEventListener('yl-revision',onRevision)
  document.body.append(d)
  render()
  d.showModal()
  await refresh()
}
