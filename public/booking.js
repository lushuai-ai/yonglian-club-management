import {trainingDates} from './training-dates.js'

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const pageSize=6
export function choice(name,label,items,value){
  const options=items.map(item=>({id:String(item.id??item),name:String(item.name??item)}))
  const chosen=options.findIndex(o=>o.id===String(value))
  const paged=options.length>8, page=paged?Math.floor(Math.max(chosen,0)/pageSize):0
  return `<div class="bk-choice" data-choice="${esc(name)}" data-page="${page}" role="group" aria-label="${esc(label)}">
    <input type="hidden" name="${esc(name)}" value="${esc(value)}">
    <div class="bk-caption"><strong>${esc(label)}</strong>${paged?`<b data-current>${esc(options[chosen]?.name)}</b>`:''}</div>
    ${paged?`<div class="bk-picker">
      <input type="search" data-search-choice autocomplete="off" aria-label="搜索${esc(label)}" placeholder="搜索${esc(label)}">
      <button type="button" data-turn="-1" aria-label="上一页" ${page===0?'disabled':''}>‹</button>
      <span data-page-count>${page+1} / ${Math.ceil(options.length/pageSize)}</span>
      <button type="button" data-turn="1" aria-label="下一页" ${page===Math.floor((options.length-1)/pageSize)?'disabled':''}>›</button>
    </div>`:''}
    <div class="bk-options ${paged?'bk-many':''}">${options.map((o,i)=>`<button type="button" data-option="${esc(o.id)}" aria-pressed="${chosen===i}" ${paged&&Math.floor(i/pageSize)!==page?'hidden':''}>${esc(o.name)}</button>`).join('')}</div>
  </div>`
}
function showPage(box,offset){
  const query=box.querySelector('[data-search-choice]').value.trim().toLowerCase()
  const buttons=[...box.querySelectorAll('[data-option]')]
  const matches=buttons.filter(b=>(b.textContent+' '+b.dataset.option).toLowerCase().includes(query))
  const n=Math.ceil(matches.length/pageSize)
  const page=offset?Math.max(0,Math.min(n-1,Number(box.dataset.page||0)+offset)):0
  box.dataset.page=page
  buttons.forEach(b=>b.hidden=true)
  matches.slice(page*pageSize,(page+1)*pageSize).forEach(b=>b.hidden=false)
  box.querySelector('[data-page-count]').textContent=n?`${page+1} / ${n}`:'无匹配'
  box.querySelector('[data-turn="-1"]').disabled=!page
  box.querySelector('[data-turn="1"]').disabled=page+1>=n
}
function setField(field,value){
  if(!field || field.value===value)return
  field.value=value
  for(const type of ['input','change'])field.dispatchEvent(new Event(type,{bubbles:true}))
}
function pick(box,id){
  const buttons=[...box.querySelectorAll('[data-option]')]
  for(const b of buttons)b.setAttribute('aria-pressed',b.dataset.option===id)
  const current=box.querySelector('[data-current]')
  if(current)current.textContent=buttons.find(b=>b.dataset.option===id)?.textContent||''
  setField(box.querySelector('input[type=hidden]'),id)
}
export function bindChoices(form){
  form.addEventListener('input',({target})=>{
    if(target.matches('[data-search-choice]'))showPage(target.closest('[data-choice]'),0)
  })
  form.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.matches('[data-search-choice]'))e.preventDefault()
  })
  form.addEventListener('click',e=>{
    const btn=e.target.closest('button')
    if(!btn||btn.disabled)return
    const box=btn.closest('[data-choice]')
    if(btn.hasAttribute('data-turn'))return showPage(box,Number(btn.dataset.turn))
    if(btn.hasAttribute('data-option')){
      const clear=['activityType','level'].includes(box.dataset.choice)&&btn.getAttribute('aria-pressed')==='true'
      return pick(box,clear?'':btn.dataset.option)
    }
  })
}
function trainingRange(form){
  const start=form.elements.namedItem('date')
  const end=form.elements.namedItem('endDate')
  const repeat=form.elements.namedItem('frequency')
  let previous=start.value
  return ()=>{
    const date=start.value
    // Moving a single session should require only one date selection.
    if(date&&date!==previous&&(end.value===previous||end.value<date))end.value=date
    if(date)previous=date
    end.min=date||start.min
    if(date===end.value)repeat.value='daily'
    const range=trainingDates({date,endDate:end.value,frequency:repeat.value})
    const n=range.days?.length
    repeat.hidden=!n||date===end.value
    if(n)repeat.options[1].textContent='每周'+'日一二三四五六'[new Date(date).getUTCDay()]
    return range
  }
}
export function mountBooking(form,ctx,{venueId,slots=[],cache={}}){
  const host=form.querySelector('[data-booking]')
  bindChoices(form)
  const field=name=>form.querySelector(`[name="${name}"]`)
  const val=name=>field(name)?.value||''
  const {leisure,trainingHub}=ctx.data
  const getRange=trainingRange(form)
  const selected=new Set(slots)
  const count=form.querySelector('[data-count]')
  const times=form.querySelector('[data-times]')
  const rule=ctx.role==='M004'?'保存排期后锁定场次':'审批通过后锁定场次'
  const venues=leisure.venues
  const venue=venueId||venues[0]?.id||''
  host.innerHTML=`<div class="bk-caption bk-top"><strong>场地预约</strong>
      <button type="button" data-reload-slots>刷新场次</button>
      ${ctx.role==='M002'?'<button type="button" data-wechat>微信场次 ↗</button>':''}</div>
    <p class="bk-note">本机排期 · 逐场检查冲突，${rule}。微信小程序需另行确认。</p>
    ${choice('venueId','场馆',venues,venue)}
    <div data-selected hidden></div>
    <div data-slots></div><div data-summary aria-live="polite"></div>`
  const summary=host.querySelector('[data-summary]')
  const grid=host.querySelector('[data-slots]')
  function render(){
    const id=val('venueId')
    const focus=grid.contains(document.activeElement)&&document.activeElement.dataset.slot
    const current=venues.find(v=>v.id===id)
    const {days,frequency,error}=getRange()
    const club=val('clubId')
    const coach=val('coachId')
    const conflicts=new Map()
    if(current&&days)for(const time of leisure.slots){
      for(const day of days){
        const booking=(cache.occupied??leisure.occupied).find(o=>o.venueId===id&&o.date===day&&o.slot===time)
        const session=(cache.sessions??trainingHub.busy??trainingHub.sessions).find(t=>t.date===day&&t.slot===time&&(t.clubId===club||coach&&t.coachId===coach))
        if(booking||session){
          const why=booking?'已占用':coach&&session.coachId===coach?'教练有课':'本队有课'
          conflicts.set(time,{label:days.length>1?day.slice(5)+' '+why:why,title:[day,why,booking?.name||session?.title].filter(Boolean).join(' · ')})
          break
        }
      }
    }
    // Keep the whole selection visible after a refresh, even if one time became unavailable.
    const chosen=leisure.slots.filter(time=>selected.has(time))
    const conflict=chosen.find(time=>conflicts.has(time))
    const valid=!!(current&&days&&chosen.length&&!conflict)
    const when=days?.length>1?`${days[0]} 至 ${days.at(-1)} · ${frequency==='weekly'?'每周':'每天'}`:days?.[0]
    const total=(days?.length||0)*chosen.length
    count.textContent=!days?'请选择有效日期':(days.length===1?'单天':days.length+' 天')+' · '+
      (conflict?'时段冲突':total?'共 '+total+' 场':'待选时段')
    times.innerHTML=chosen.length?chosen.map(time=>`<span${conflicts.has(time)?' class="tr-conflict"':''}>${esc(time)}</span>`).join(''):'请在下方选择预约时段'
    host.querySelector('[data-selected]').innerHTML=chosen.map(time=>`<input type="hidden" name="slots" value="${esc(time)}">`).join('')
    const message=error||(!current?'请选择场馆':conflict?
      `${conflict} · ${conflicts.get(conflict).title}。请取消冲突时段或调整安排。`:
      valid?`${current.name} · ${when} · 共 ${total} 场`:'请选择至少一个可用时段')
    host.dataset.ready=String(valid)
    host.dataset.message=message
    summary.textContent=message
    summary.className='bk-summary'+(valid?' is-ready':error||conflict?' is-error':'')
    grid.innerHTML=current&&days?`<div class="bk-caption"><strong>预约时段（可多选）</strong><span>${chosen.length?'已选 '+chosen.length+' 个时段 · ':''}每个时段 1 场</span></div>
      <div class="bk-slots" role="group" aria-label="预约时段，可多选">${leisure.slots.map(time=>{
        const need=conflicts.get(time)
        const on=selected.has(time)
        const label=need?(on?'冲突 · 点此取消':need.label):on?'✓ 已选择':'可预约'
        return `<button type="button" data-slot="${esc(time)}" aria-pressed="${on}" ${need?(on?'class="bk-conflict"':'disabled')+' title="'+esc(need.title)+'"':''}>
          ${esc(time)}<small>${esc(label)}</small></button>`
      }).join('')}</div>`:''
    if(focus)grid.querySelector(`[data-slot="${focus}"]`)?.focus({preventScroll:true})
  }
  const refreshButton=host.querySelector('[data-reload-slots]')
  async function reload(silent){
    if(refreshButton.disabled)return
    refreshButton.disabled=true
    try{
      const data=await ctx.fresh()
      if(!form.isConnected)return
      cache.occupied=data.leisure.occupied
      cache.sessions=data.trainingHub.busy??data.trainingHub.sessions
      cache.revision=data.revision
      render()
      if(!silent)ctx.toast('场次已刷新')
    }catch(err){
      if(!silent)ctx.toast(err.message)
    }finally{refreshButton.disabled=false}
  }
  host.addEventListener('booking-revision',event=>{
    if(event.detail!==(cache.revision??ctx.data.revision))reload(true)
  })
  form.addEventListener('input',e=>{
    const target=e.target
    if(['venueId','date','endDate','frequency','coachId','clubId','teachingMode'].includes(target.name))render()
  })
  form.addEventListener('click',async e=>{
    const btn=e.target.closest('button')
    if(!btn||btn.disabled)return
    if(btn.hasAttribute('data-slot')){
      const time=btn.dataset.slot
      if(selected.has(time))selected.delete(time)
      else selected.add(time)
      render()
      return
    }
    if(btn===refreshButton)return reload(false)
    if(!btn.hasAttribute('data-wechat'))return
    btn.disabled=true
    try{
      await (await import('./venue.js')).openVenue(ctx,val('date'),{fromApplication:true})
    }catch(err){ctx.toast(err.message)}
    finally{btn.disabled=false}
  })
  render()
}
