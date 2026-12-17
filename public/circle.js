import {activityArt} from './activity-art.js'
import {observeViews} from './circle-views.js'
import {toJpeg,nameOf as person} from './leisure.js'

const paths={
  eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  camera:'M3 8a2 2 0 0 1 2-2h3l2-3h4l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  heart:'M12 21 3.7 12.4A5.7 5.7 0 0 1 12 4.7a5.7 5.7 0 0 1 8.3 7.7Z',
  comment:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M8 11h.1 M12 11h.1 M16 11h.1',
  photo:'M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4 M15 8h.1',
  close:'m6 6 12 12M18 6 6 18'
}
const icon=k=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`
const clubName=(ctx,id)=>ctx.data.clubs.find(c=>c.id===id)?.name||id
const options=(ctx,id)=>ctx.data.clubs.map(c=>`<option value="${ctx.esc(c.id)}" ${id===c.id?'selected':''}>${ctx.esc(c.name)}</option>`).join('')
const portraits={
    M001:['#ffe3be','#fb6740','#433549'], M002:['#e5ddff','#7663dc','#30284c'],
    M003:['#dff2ea','#249879','#4e392e'], M004:['#dfeeff','#4481df','#253657']
}
function avatar(ctx,id){
  if(!Object.hasOwn(portraits,id)){
    const hue=[...id].reduce((n,ch)=>(31*n+ch.codePointAt(0))%360,0)
    return `<svg class="cc-avatar" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill="hsl(${hue} 78% 93%)"/>
      <text x="24" y="24" text-anchor="middle" dominant-baseline="central" fill="hsl(${hue} 60% 32%)" font-size="21" font-weight="700">${person(ctx,id,true)}</text>
    </svg>`
  }
  const [bg,shirt,hair]=portraits[id]
  return `<svg class="cc-avatar" viewBox="0 0 48 48" aria-hidden="true">
    <rect width="48" height="48" rx="24" fill="${bg}"/>
    ${id==='M002'||id==='M004'?`<path fill="${hair}" d="M10 34V21C10-1 38 0 38 21V34Z"/>`:''}
    <path d="M5 48Q6 33 24 33T43 48" fill="${shirt}"/><path fill="#ffc190" d="M20 29h8v7q-4 5-8 0Z"/>
    <path fill="#ffcd9e" d="M13 19Q10 20 11 23T14 26C17 37 31 37 34 26Q37 26 37 23T35 19Q34 7 24 7T13 19"/>
    <path d="M12 23C7 9 20 3 27 7Q40 6 36 23L31 15Q25 20 20 17L22 14Q18 18 14 18Z" fill="${hair}"/>
    <path d="M20 22v1m8-1v1m-6 5q2 2 4 0" fill="none" stroke="#4b2a27" stroke-width="1.6" stroke-linecap="round"/>
    ${id==='M003'||id==='M004'?'<path d="M15 21h7v4h-7zM26 21h7v4h-7zm-4 1h4" stroke="#4b2a27" fill="none"/>':''}
  </svg>`
}

// 按会员隔离内存草稿和筛选状态，切换栏目或收到新动态时保留编辑内容。
const pages=new Map()
function defaultTag(ctx,id) {
  return ctx.data.managedClubId||ctx.data.memberships?.find(m=>m.person_id===id)?.club_id||ctx.data.clubs[0]?.id||''
}
function page(ctx){
  const id=ctx.personId??ctx.role
  if(!pages.has(id)){
    const club=defaultTag(ctx,id)
    pages.set(id,{filter:'',scope:'all',club,text:'',image:'',reply:0,comments:new Map(),busy:false})
  }
  return pages.get(id)
}
export {avatar,options,clubName}
export function postMedia(ctx,p){
  const {esc}=ctx
  return p.hasImage?`<button class="cc-photo" data-photo="${p.id}" aria-label="查看动态大图">正在载入图片…</button>`:
    p.sample?`<div class="cc-art" role="img" aria-label="${esc(clubName(ctx,p.clubId))}示意图">${activityArt({},clubName(ctx,p.clubId))}</div>`:''
}
function item(ctx,p,ui){
  const {esc,personId=ctx.role}=ctx
  const liked=p.likedBy.includes(personId), expanded=p.id===ui.reply
  const club=clubName(ctx,p.clubId)
  return `<article class="cc-post" data-post="${p.id}">
    <header>${avatar(ctx,p.author)}
      <div><strong>${person(ctx,p.author)}</strong><small>${esc(p.at.slice(5,16))}${p.sample?' · 示例':''}</small></div>
      <button type="button" data-tag="${esc(p.clubId)}"># ${esc(club)}</button>
    </header>
    ${p.text?`<p>${esc(p.text)}</p>`:''}${postMedia(ctx,p)}
    <div class="cc-actions">
      <button type="button" data-like="${p.id}" aria-pressed="${liked}">${icon('heart')}${liked?'已赞':'点赞'}${p.likedBy.length?' '+p.likedBy.length:''}</button>
      <button type="button" data-reply="${p.id}" aria-expanded="${expanded}">${icon('comment')}评论${p.comments.length?' '+p.comments.length:''}</button>
    </div>
    ${p.likedBy.length||p.comments.length?`<div class="cc-thread">
      ${p.likedBy.length?`<div class="cc-likes">${icon('heart')} ${p.likedBy.map(id=>person(ctx,id)).join('、')}</div>`:''}
      ${p.comments.map(c=>`<div><strong>${person(ctx,c.author)}</strong>　${esc(c.text)}</div>`).join('')}
    </div>`:''}
    <div class="cc-reply" ${expanded?'':'hidden'}>
      <input type="text" aria-label="评论内容" data-comment="${p.id}" maxlength="200" value="${esc(ui.comments.get(p.id)||'')}" placeholder="写下评论…" autocomplete="off">
      <button type="button" data-send="${p.id}">发送</button>
    </div>
  </article>`
}
function totals(ctx){
  const id=ctx.personId??ctx.role
  const posts=ctx.data.leisure.posts.filter(p=>p.author===id)
  const views=posts.reduce((sum,p)=>sum+(p.views||0),0)
  const likes=posts.reduce((sum,p)=>sum+p.likedBy.length,0)
  const samples=posts.filter(p=>p.sample).length
  const metric=(key,label,count,unit,symbol)=>`<div data-metric="${key}">
    <dt><span>${icon(symbol)}</span>${label}</dt>
    <dd><b>${count.toLocaleString('zh-CN')}</b>${unit}</dd>
  </div>`
  return `<section class="cc-stats" aria-label="我的文体圈">
    <header><h3>我的文体圈</h3>${samples?`<small>含 ${samples} 条示例</small>`:''}</header>
    <dl>
      ${metric('posts','累计发布',posts.length,'条','camera')}
      ${metric('views','浏览量',views,'次','eye')}
      ${metric('likes','获得点赞',likes,'个','heart')}
    </dl>
  </section>`
}

export function circle(ctx){
  const {data,personId=ctx.role}=ctx
  const ui=page(ctx)
  const posts=data.leisure.posts.filter(p=>(!ui.filter||p.clubId===ui.filter)&&(ui.scope==='all'||p.author===personId))
  return `<section class="cc-page" aria-label="文体圈">
    <aside>
      <div class="cc-filter-card">
      <div class="cc-title"><h2>文体圈</h2>
        <button type="button" data-compose>${icon('camera')}${ui.text||ui.image?'继续编辑':'发动态'}</button>
      </div>
      <div class="cc-controls">
        <button type="button" data-scope="all" aria-pressed="${ui.scope==='all'}">全部动态</button>
        <button type="button" data-scope="mine" aria-pressed="${ui.scope==='mine'}">我的动态</button>
        <select data-filter aria-label="筛选俱乐部"><option value="">全部俱乐部</option>${options(ctx,ui.filter)}</select>
      </div>
      <div class="cc-scope" role="status">
        <span>${ui.filter?'已按俱乐部筛选':'所有俱乐部成员可见'} · ${posts.length} 条</span>
        ${ui.filter?'<button type="button" data-clear-filter>清除筛选</button>':''}
      </div>
      </div>
      ${totals(ctx)}
    </aside>
    <div class="cc-feed">${posts.map(p=>item(ctx,p,ui)).join('')||`<div class="cc-empty">${icon('photo')}${ui.filter?'这个俱乐部还没有符合条件的动态':'还没有动态，分享你的第一张照片吧'}</div>`}</div>
  </section>`
}

function compose(ctx){
  const ui=page(ctx), personId=ctx.personId??ctx.role
  if(!ui.text&&!ui.image)ui.club=ui.filter||defaultTag(ctx,personId)
  const d=document.createElement('dialog')
  d.className='cc-editor'
  d.setAttribute('aria-label','发布文体圈动态')
  d.innerHTML=`<header><h2>发动态</h2><button type="button" data-close aria-label="关闭并保留草稿">${icon('close')}</button></header>
    <div class="cc-author">${avatar(ctx,personId)}<strong>${person(ctx,personId)}</strong>
      <select aria-label="俱乐部标签" data-club>${options(ctx,ui.club)}</select></div>
    <small class="cc-audience">所有俱乐部成员都能看到这条动态。标签仅用于分类。</small>
    <textarea autofocus aria-label="动态内容" maxlength="500" rows="4" placeholder="分享训练趣事、活动照片，或约伙伴一起练习…">${ctx.esc(ui.text)}</textarea>
    <div class="cc-attach">
      <input type="file" hidden data-file accept="image/jpeg,image/png,image/webp">
      <button type="button" data-pick>${icon('photo')}<span>添加图片</span></button>
      <small data-count></small>
    </div>
    <figure hidden><img alt="待发布的动态图片"><button type="button" data-remove aria-label="移除图片">${icon('close')}</button></figure>
    <p role="status"></p>
    <footer><small>演示内容仅保存在本机</small><button type="button" data-publish>发布</button></footer>`
  document.body.append(d)
  const get=s=>d.querySelector(s), status=get('[role=status]'), file=get('[data-file]')
  let busy=false
  function update(){
    get('[data-count]').textContent=ui.text.length+' / 500'
    get('[data-publish]').disabled=busy||(!ui.text.trim()&&!ui.image)
    get('[data-pick]').disabled=busy
    get('[data-remove]').disabled=busy
    get('[data-close]').disabled=busy
    get('[data-club]').disabled=busy
    get('textarea').readOnly=busy
  }
  function preview(){
    get('figure').hidden=!ui.image
    if(ui.image)get('img').src=ui.image
    else get('img').removeAttribute('src')
    get('[data-pick] span').textContent=ui.image?'更换图片':'添加图片'
    update()
  }
  get('textarea').oninput=e=>{ui.text=e.target.value;update()}
  get('[data-club]').onchange=e=>ui.club=e.target.value
  get('[data-close]').onclick=()=>d.close()
  get('[data-pick]').onclick=()=>file.click()
  get('[data-remove]').onclick=()=>{ui.image='';status.textContent='';preview()}
  file.onchange=async()=>{
    if(!file.files[0]||busy)return
    busy=true
    update()
    status.textContent='正在处理图片…'
    try{ui.image=await toJpeg(file.files[0]);status.textContent=''}
    catch(e){status.textContent=e.message}
    finally{busy=false;file.value='';preview()}
  }
  get('[data-publish]').onclick=async()=>{
    if(busy)return
    busy=true
    update()
    status.textContent='正在发布…'
    try{
      await ctx.act('leisure.post',{text:ui.text,image:ui.image,clubId:ui.club})
    }catch(e){
      busy=false;update();status.textContent=e.message;return
    }
    ui.text=ui.image=''
    ui.reply=0
    if(ui.filter)ui.filter=ui.club
    d.close()
    try{await ctx.refresh();window.scrollTo(0,0);ctx.toast('动态已发布')}
    catch{ctx.toast('已发布，页面更新失败，请刷新查看')}
  }
  d.oncancel=e=>{if(busy)e.preventDefault()}
  d.onclose=()=>{
    d.remove()
    const label=document.querySelector('.cc-page [data-compose]')
    if(label)label.innerHTML=icon('camera')+(ui.text||ui.image?'继续编辑':'发动态')
  }
  preview()
  d.showModal()
}

function zoom(src){
  const d=document.createElement('dialog')
  d.className='cc-zoom'
  d.setAttribute('aria-label','动态大图')
  d.innerHTML=`<button aria-label="关闭大图">${icon('close')}</button><img alt="文体圈配图">`
  d.querySelector('img').src=src
  d.onclick=()=>d.close()
  d.onclose=()=>d.remove()
  document.body.append(d)
  d.showModal()
}

// 只按需请求图片，保留最近浏览的少量图片，避免点赞刷新时再次下载。
const pictures=new Map()
let watcher
async function loadPhoto(ctx,box){
  const id=Number(box.dataset.photo)
  try{
    let request=pictures.get(id)
    if(!request){
      request=ctx.act('leisure.image',{id})
      pictures.set(id,request)
      if(pictures.size>12)pictures.delete(pictures.keys().next().value)
    }
    const {image}=await request
    if(!box.isConnected)return
    const img=new Image()
    img.alt='文体圈配图'
    img.src=image
    box.replaceChildren(img)
  }catch{
    pictures.delete(id)
    box.textContent='图片未载入，点击重试'
  }
}
export function observePhotos(root,ctx){
  const available=new Set(ctx.data.leisure.posts.filter(p=>p.hasImage).map(p=>p.id))
  for(const id of pictures.keys())if(!available.has(id))pictures.delete(id)
  watcher?.disconnect()
  watcher=new IntersectionObserver((items,self)=>{
    for(const item of items)if(item.isIntersecting){
      self.unobserve(item.target)
      loadPhoto(ctx,item.target)
    }
  },{rootMargin:'200px'})
  for(const box of root.querySelectorAll('[data-photo]'))watcher.observe(box)
}
export function openPhoto(ctx,btn){
  const image=btn.querySelector('img')
  return image?zoom(image.src):loadPhoto(ctx,btn)
}
let stopViews
export function unbindCircle(){
  stopViews?.()
  stopViews=undefined
}
export function bindCircle(host,ctx){
  unbindCircle()
  const root=host.querySelector('.cc-page')
  if(!root)return
  const ui=page(ctx)
  observePhotos(root,ctx)
  stopViews=observeViews(root,ctx)
  function redraw(){
    root.outerHTML=circle(ctx)
    bindCircle(host,ctx)
    window.scrollTo(0,0)
  }
  root.querySelector('[data-filter]').onchange=e=>{ui.filter=e.target.value;redraw()}
  root.oninput=e=>{
    if(e.target.dataset.comment)ui.comments.set(Number(e.target.dataset.comment),e.target.value)
  }
  root.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&e.target.dataset.comment){
      e.preventDefault()
      e.target.nextElementSibling.click()
    }
  }
  root.onclick=async e=>{
    const btn=e.target.closest('button')
    if(!btn||ui.busy)return
    const d=btn.dataset
    if('compose' in d)return compose(ctx)
    if(d.scope){ui.scope=d.scope;ui.filter='';return redraw()}
    if('clearFilter' in d){ui.filter='';return redraw()}
    if(d.tag){ui.scope='all';ui.filter=d.tag;return redraw()}
    if(d.photo)return openPhoto(ctx,btn)
    if(d.reply){
      ui.reply=ui.reply===Number(d.reply)?0:Number(d.reply)
      for(const b of root.querySelectorAll('[data-reply]')){
        const open=Number(b.dataset.reply)===ui.reply
        b.setAttribute('aria-expanded',String(open))
        const row=b.closest('article').querySelector('.cc-reply')
        row.hidden=!open
        if(open){
          row.querySelector('input').focus({preventScroll:true})
          row.scrollIntoView({block:'nearest'})
        }
      }
      return
    }
    if(!d.like&&!d.send)return
    const id=Number(d.like||d.send)
    const input=btn.closest('article').querySelector('[data-comment]')
    if(d.send&&!input.value.trim()){input.focus();return ctx.toast('先写下你的评论')}
    ui.busy=true
    btn.disabled=true
    if(d.send)input.readOnly=true
    try{
      if(d.like)await ctx.act('leisure.like',{id,liked:btn.getAttribute('aria-pressed')!=='true'})
      else{
        await ctx.act('leisure.comment',{id,text:input.value})
        ui.comments.delete(id)
        ui.reply=0
        input.value=''
      }
      try{await ctx.refresh()}
      catch{ctx.toast('已保存，页面更新失败，请刷新查看')}
    }catch(err){ctx.toast(err.message)}
    finally{
      ui.busy=false
      btn.disabled=false
      input.readOnly=false
    }
  }
}
