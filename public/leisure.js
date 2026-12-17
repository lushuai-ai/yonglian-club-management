import {observeViews} from './circle-views.js'

const icons={
  photo:'M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4 M15 8h.1',
  like:'M12 21 3.7 12.4A5.7 5.7 0 0 1 12 4.7a5.7 5.7 0 0 1 8.3 7.7Z',
  comment:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  refresh:'M20 10a8 8 0 1 0-.5 6 M20 4v6h-6',
  close:'m6 6 12 12M18 6 6 18'
}
const icon=k=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`
export function nameOf(ctx,id,initial=false){
  const name=ctx.data.people?.find(p=>p.id===id)?.name||ctx.roles?.[id]?.name||id
  return ctx.esc(initial?[...name][0]:name)
}
const option=(id,label,current)=>`<option value="${id}" ${id===current?'selected':''}>${label}</option>`

export async function toJpeg(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('请选择 JPG、PNG 或 WebP 图片')
  const bitmap=await createImageBitmap(file).catch(()=>null)
  if (!bitmap) throw Error('图片无法读取，请改用其他照片')
  try {
    const canvas=document.createElement('canvas')
    const g=canvas.getContext('2d',{alpha:false})
    const longest=Math.max(bitmap.width,bitmap.height)
    for (const target of [1280,960,720,480]) {
      const scale=Math.min(1,target/longest)
      canvas.width=Math.max(1,Math.round(bitmap.width*scale))
      canvas.height=Math.max(1,Math.round(bitmap.height*scale))
      g.fillStyle='white'
      g.fillRect(0,0,canvas.width,canvas.height)
      g.drawImage(bitmap,0,0,canvas.width,canvas.height)
      const image=canvas.toDataURL('image/jpeg',0.84)
      if (image.length<=850000 && image.startsWith('data:image/jpeg;base64,')) return image
    }
    throw Error('图片过大，请改用其他照片')
  } finally { bitmap.close() }
}

function feedView(ctx,ui) {
  const {data,esc,personId=ctx.role}=ctx
  const clubs=current=>data.clubs.map(c=>option(esc(c.id),esc(c.name),current)).join('')
  const posts=data.leisure.posts.filter(p=>!ui.filter || p.clubId===ui.filter)
  const item=p=>{
    const liked=p.likedBy.includes(personId)
    const club=data.clubs.find(c=>c.id===p.clubId)
    return `<article class="lx-card" data-post="${p.id}">
      <div class="lx-row"><span class="lx-avatar">${nameOf(ctx,p.author,true)}</span>
        <div class="lx-grow"><strong>${nameOf(ctx,p.author)}</strong><small>${esc(p.at.slice(5,16))}${p.sample?' · 示例':''}</small></div>
        <button type="button" class="lx-tag" data-tag="${esc(p.clubId)}"># ${esc(club?.name)}</button>
      </div>
      ${p.text?`<p>${esc(p.text)}</p>`:''}
      ${p.hasImage?`<div data-photo="${p.id}" class="lx-photo">图片载入中…</div>`:''}
      <div class="lx-row lx-reactions">
        <button type="button" data-like="${p.id}" aria-pressed="${liked}">${icon('like')}${liked?'已赞':'点赞'} ${p.likedBy.length}</button>
        <button type="button" data-reply="${p.id}" aria-expanded="${ui.reply===p.id}">${icon('comment')}评论 ${p.comments.length}</button>
      </div>
      ${p.comments.length?`<div class="lx-thread">${p.comments.map(c=>`<div><strong>${nameOf(ctx,c.author)}</strong> ${esc(c.text)}</div>`).join('')}</div>`:''}
      ${ui.reply===p.id?`<div class="lx-row lx-reply">
        <input aria-label="评论内容" maxlength="200" data-comment="${p.id}" value="${esc(ui.comments[p.id])}" placeholder="写下评论">
        <button type="button" class="lx-primary" data-send="${p.id}">发送</button>
      </div>`:''}
    </article>`
  }
  return `<section class="lx-card lx-compose">
      <textarea aria-label="动态内容" rows="3" maxlength="500" placeholder="分享一段训练趣事或一张活动照片…">${esc(ui.text)}</textarea>
      ${ui.image?`<figure><img alt="待发布图片" src="${ui.image}"><button type="button" aria-label="移除图片" data-remove>${icon('close')}</button></figure>`:''}
      <div class="lx-row">
        <input type="file" hidden accept="image/jpeg,image/png,image/webp" data-file>
        <button type="button" data-pick>${icon('photo')}${ui.image?'换图':'配图'}</button>
        <select aria-label="俱乐部标签" data-club>${clubs(ui.clubId)}</select>
        <button type="button" class="lx-primary" data-publish>发布</button>
      </div>
    </section>
    <div class="lx-row lx-feed-title">
      <h3>最新动态 <small>${posts.length}</small></h3>
      <select aria-label="筛选俱乐部" data-filter>${option('','全部俱乐部',ui.filter)}${clubs(ui.filter)}</select>
    </div>
    ${posts.map(item).join('')||'<div class="lx-empty">还没有这家俱乐部的动态。</div>'}`
}

function venuesView(ctx,ui) {
  const {esc,role}=ctx
  const admin=role==='M004'
  const {venues,slots,reservations,occupied}=ctx.data.leisure
  const venueName=id=>esc(venues.find(v=>v.id===id)?.name||id)
  const today=occupied.filter(item=>item.venueId===ui.venueId && item.date===ui.date)
  const mine=reservations.filter(item=>admin || item.member===role)
  const active=mine.filter(r=>!r.cancelledAt)
  const cancelled=mine.filter(r=>r.cancelledAt)
  const slotButton=slot=>{
    const conflict=today.find(r=>r.slot===slot)
    return `<button type="button" data-slot="${esc(slot)}" aria-pressed="${slot===ui.slot}" ${conflict?'disabled':''}>
      <b>${esc(slot)}</b><small>${conflict?esc(conflict.name):slot===ui.slot?'已选':admin?'空闲':'可预约'}</small></button>`
  }
  const ticket=r=>`<article class="lx-ticket">
    <div class="lx-row"><strong class="lx-grow">${venueName(r.venueId)}</strong>
      <small>${r.member==='M004'?(r.cancelledAt?'已释放':'已自留'):r.cancelledAt?(r.cancelledBy==='M004'?'场馆端已取消':'已取消'):'已预约'}</small></div>
    <div>${esc(r.date)}　${esc(r.slot)}</div>
    <div class="lx-row"><small class="lx-grow">${r.member==='M004'?'场馆自留':nameOf(ctx,r.member)+' · '+(r.bookedBy==='M002'?'俱乐部负责人':'历史预约')}</small>
    ${r.cancelledAt?'':ui.cancel===r.id?
      `<button type="button" data-keep>保留</button><button type="button" data-release="${r.id}">确认${r.member==='M004'?'释放':'取消'}</button>`:
      `<button type="button" data-cancel="${r.id}">${r.member==='M004'?'释放自留':'取消预约'}</button>`}
    </div></article>`
  return `<div class="lx-layout">
    <section class="lx-card lx-schedule">
      <div class="lx-row lx-between"><h3>${admin?'场馆自留':'查询场地'}</h3><button type="button" data-orders>${admin?'占用记录':'我的预约'} ${active.length}</button></div>
      <div class="lx-selectors">
        <label>场馆<select data-venue>${venues.map(v=>option(esc(v.id),esc(v.name),ui.venueId)).join('')}</select></label>
        <label>日期<input type="date" data-date min="2026-01-01" max="2026-12-31" value="${esc(ui.date)}"></label>
      </div>
      <h4>选择时段 <small>空闲 ${slots.length-today.length} 个时段</small></h4>
      <div class="lx-slots">${slots.map(slotButton).join('')}</div>
      <button type="button" ${admin?'data-hold':'data-book'} class="lx-primary" ${ui.slot?'':'disabled'}>${admin?'确认场馆自留':'模拟预约'}${ui.slot?' · '+esc(ui.slot):''}</button>
    </section>
    <section class="lx-card lx-tickets">
      <h3>${admin?'预约与场馆自留':'我的预约'} <small>${active.length} 条有效</small></h3>
      ${active.map(ticket).join('')||'<div class="lx-empty">暂无有效记录</div>'}
      ${cancelled.length?`<details><summary>已取消 · ${cancelled.length} 条</summary>${cancelled.map(ticket).join('')}</details>`:''}
    </section>
  </div>`
}

// 弹层内保留编辑中的文字与选图。保存后重新读取服务器状态，不改动底页草稿。
export function openLeisure(ctx,section) {
  const feed=section==='feed'
  const admin=ctx.role==='M004'
  if(!feed&&!admin&&ctx.role!=='M002')return ctx.toast('场地预约由俱乐部负责人办理')
  const title=feed?'文体圈':'本地排期演示'
  const dialog=document.createElement('dialog')
  dialog.className='lx '+(feed?'lx-feed':'lx-venues')
  dialog.setAttribute('aria-label',title)
  dialog.innerHTML=`<header>
    <div class="lx-row"><h2 class="lx-grow">${title}</h2>
      <button type="button" data-refresh>${icon('refresh')}刷新</button>
      <button type="button" data-close aria-label="关闭">${icon('close')}</button></div>
    <small>${feed?'本地演示 · 动态和图片仅保存在本机':'本地演示 · '+(admin?'场馆管理端':'俱乐部负责人端')+'，未连接外部场馆'}</small>
    <div role="status" hidden></div>
  </header><main></main>`
  const main=dialog.querySelector('main')
  const status=dialog.querySelector('[role=status]')
  const ui={
    text:'',image:'',clubId:'C21',filter:'',comments:{},reply:null,
    date:feed?'':ctx.data.training.date,venueId:feed?'':ctx.data.leisure.venues[0].id,
    slot:'',cancel:null
  }
  const cache=new Map()
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('yl-demo'):null
  let busy=false,dirty=false,revision=0
  let stopViews
  const images=new IntersectionObserver(items=>{
    for (const item of items) if (item.isIntersecting) {
      const box=item.target,id=Number(box.dataset.photo)
      images.unobserve(box)
      if (!cache.has(id)) cache.set(id,ctx.act('leisure.image',{id}))
      cache.get(id).then(({image})=>{
        const img=new Image()
        img.alt='文体圈配图'
        img.src=image
        box.replaceChildren(img)
      }).catch(()=>{cache.delete(id);box.textContent='图片加载失败，请刷新'})
    }
  },{root:main,rootMargin:'320px'})

  function message(text='',error=false) {
    status.hidden=!text
    status.textContent=text
    status.className=error?'lx-error':''
  }
  function paint() {
    const top=main.scrollTop
    main.innerHTML=feed?feedView(ctx,ui):venuesView(ctx,ui)
    main.scrollTop=top
    stopViews?.()
    if(feed)stopViews=observeViews(main,ctx)
    images.disconnect()
    for (const node of main.querySelectorAll('[data-photo]')) images.observe(node)
  }
  async function sync() {
    const current=++revision
    const data=await ctx.fresh()
    if (current!==revision || !dialog.open) return
    ctx={...ctx,data}
    if (ui.slot && data.leisure.occupied.some(o=>o.venueId===ui.venueId && o.date===ui.date && o.slot===ui.slot)) {
      ui.slot=''
      message('所选时段已被占用，请重新选择。',true)
    }
    paint()
  }
  async function save(action,args,success,after) {
    const result=await ctx.act('leisure.'+action,args)
    dirty=true
    after?.(result)
    try {
      await sync()
      message(success)
    } catch {
      paint()
      message('操作已保存，页面更新失败，请刷新。',true)
    }
  }
  async function run(fn) {
    if (busy) return
    busy=true
    ++revision
    main.inert=true
    message()
    try {await fn()}
    catch(err) {
      if (!feed) await sync().catch(()=>{})
      message(err.message,true)
    } finally {
      busy=false
      main.inert=false
    }
  }
  function query() {
    ui.slot=''
    message()
    paint()
    sync().catch(e=>message(e.message,true))
  }

  dialog.addEventListener('input',e=>{
    const node=e.target
    if (node.matches('textarea')) ui.text=node.value
    if (node.dataset.comment) ui.comments[node.dataset.comment]=node.value
  })
  dialog.addEventListener('change',e=>{
    const {dataset:d,value,files}=e.target
    if ('club' in d) ui.clubId=value
    if ('filter' in d) { ui.filter=value; paint() }
    if ('date' in d) {
      if (!value || !e.target.validity.valid) {
        e.target.value=ui.date
        message('日期未更改，请选择 2026 年内的有效日期。',true)
      } else { ui.date=value; query() }
    }
    if ('venue' in d) { ui.venueId=value; query() }
    if ('file' in d && files[0]) run(async()=>{
      message('正在处理图片…')
      ui.image=await toJpeg(files[0])
      message()
      paint()
    })
  })
  dialog.addEventListener('keydown',e=>{
    if (e.key==='Enter' && !e.isComposing && e.target.dataset.comment) {
      e.preventDefault()
      main.querySelector('[data-send]').click()
    }
  })
  dialog.addEventListener('click',e=>{
    const button=e.target.closest('button')
    if (!button || busy) return
    const d=button.dataset
    message()
    if ('close' in d) return dialog.close()
    if ('refresh' in d) return run(sync)
    if ('pick' in d) return main.querySelector('[data-file]').click()
    if ('remove' in d) { ui.image=''; return paint() }
    if ('tag' in d) { ui.filter=d.tag; ui.clubId=d.tag; paint(); main.scrollTop=0; return }
    if ('reply' in d) {
      ui.reply=ui.reply===Number(d.reply)?null:Number(d.reply)
      paint()
      main.querySelector('[data-comment]')?.focus()
      return
    }
    if ('orders' in d) return main.querySelector('.lx-tickets').scrollIntoView({block:'nearest'})
    if ('cancel' in d || 'keep' in d) { ui.cancel=Number(d.cancel)||null; return paint() }
    if ('slot' in d) {
      ui.slot=d.slot
      paint()
      main.querySelector('[data-book],[data-hold]').scrollIntoView({block:'nearest'})
      return
    }
    run(async()=>{
      if ('publish' in d) {
        await save('post',{text:ui.text,image:ui.image,clubId:ui.clubId},'动态已发布',()=>{
          ui.text='';ui.image='';ui.filter=''
        })
        main.scrollTop=0
      }
      if ('like' in d) {
        await save('like',{id:Number(d.like),liked:button.getAttribute('aria-pressed')!=='true'},'')
      }
      if ('send' in d) {
        await save('comment',{id:Number(d.send),text:ui.comments[d.send]},'评论已发送',()=>{
          delete ui.comments[d.send]
          ui.reply=null
        })
      }
      if (!feed && (admin?'hold':'book') in d) {
        const {date,slot,venueId}=ui
        await save(admin?'hold':'book',{date,slot,venueId},admin?'已自留本地场馆时段。':'已锁定本地演示时段，未向小程序订场。',()=>{ui.slot=''})
        main.querySelector('.lx-tickets')?.scrollIntoView({block:'nearest'})
      }
      if (!feed && 'release' in d) {
        await save('cancel',{id:Number(d.release)},'时段已释放。',()=>{ui.cancel=null})
      }
    })
  })
  channel?.addEventListener('message',()=>{
    if (busy || main.querySelector('textarea:focus,input:focus,select:focus')) return
    sync().catch(e=>message(e.message,true))
  })
  dialog.addEventListener('cancel',e=>{ if (busy) e.preventDefault() })
  dialog.addEventListener('close',()=>{
    channel?.close()
    stopViews?.()
    images.disconnect()
    dialog.remove()
    if (dirty) ctx.refresh().catch(e=>ctx.toast(e.message))
  },{once:true})
  document.body.append(dialog)
  dialog.showModal()
  paint()
  sync().catch(e=>message(e.message,true))
  return dialog
}
