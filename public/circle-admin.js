import {avatar,options,clubName,postMedia,observePhotos,openPhoto} from './circle.js'
import {nameOf} from './leisure.js'

export function renderCircleAdmin(root,ctx,filters,{icon,back}){
  if(ctx.role!=='M004')return
  const {esc,data}=ctx
  const posts=new Map(data.leisure.posts.map(p=>[p.id,p]))
  const q=s=>root.querySelector(s)
  root.className='yd-admin ca-board'
  root.innerHTML=`<header class="ca-header">
    <button class="yd-return" data-circle-back>${icon('back',18)}返回年度看板</button>
    <h1>文体圈管理</h1>
    <button class="yd-secondary" data-circle-refresh aria-label="刷新动态">${icon('refresh',17)}<span>刷新</span></button>
  </header>
  <main>
    <section class="ca-tools" aria-label="动态筛选">
      <h2>已发布动态 <span class="yr-badge" role="status"></span></h2>
      <select aria-label="筛选俱乐部"><option value="">全部俱乐部</option>${options(ctx,filters.club)}</select>
      <label class="yr-search">${icon('search',17)}
        <input type="search" aria-label="搜索发布人或动态内容" placeholder="搜索发布人或动态内容" value="${esc(filters.query)}" autocomplete="off">
      </label>
    </section>
    <div class="ca-list"></div>
  </main>
  <dialog class="ca-confirm" aria-labelledby="ca-title" aria-describedby="ca-warning">
    <h2 id="ca-title">删除这条动态？</h2>
    <div class="ca-preview"></div>
    <p id="ca-warning">配图、点赞和评论将一并删除，删除后无法撤销。</p>
    <p role="alert"></p>
    <footer><button class="yd-secondary" data-cancel autofocus>取消</button>
      <button class="yd-negative" data-confirm-delete>确认删除</button></footer>
  </dialog>`
  const club=q('select'),search=q('input'),list=q('.ca-list'),dialog=q('dialog')
  const confirm=q('[data-confirm-delete]'),cancel=q('[data-cancel]'),refresh=q('[data-circle-refresh]')
  const meta=p=>`<div class="ca-meta">${avatar(ctx,p.author)}<div>
    <strong>${nameOf(ctx,p.author)}</strong><span>${esc(clubName(ctx,p.clubId))}</span>
    <small>${esc(p.at)}${p.sample?' · 示例':''}</small></div></div>`
  function row(p){
    return `<article data-post="${p.id}">
      <div class="ca-body">${meta(p)}
        ${p.text?`<p>${esc(p.text)}</p>`:''}
        <small>${p.likedBy.length} 次点赞　${p.comments.length} 条评论</small>
      </div>
      ${postMedia(ctx,p)}
      <button class="yd-negative" data-delete-post="${p.id}">${icon('trash',16)}删除动态</button>
    </article>`
  }
  function render(){
    filters.query=search.value
    filters.club=club.value
    const term=search.value.trim().toLowerCase()
    const selected=[...posts.values()].filter(p=>(!club.value||p.clubId===club.value)&&
      (!term||`${nameOf(ctx,p.author)} ${p.author} ${p.text}`.toLowerCase().includes(term)))
    q('[role=status]').textContent=selected.length+' 条'
    list.innerHTML=selected.map(row).join('')||
      `<div class="ca-empty">${icon('camera',32)}${posts.size?'没有符合条件的动态':'文体圈暂无动态'}</div>`
    observePhotos(list,ctx)
  }
  let selectedId
  list.onclick=e=>{
    const btn=e.target.closest('button')
    if(!btn)return
    if(btn.dataset.photo)return openPhoto(ctx,btn)
    const p=posts.get(Number(btn.dataset.deletePost))
    if(!p)return
    selectedId=p.id
    q('.ca-preview').innerHTML=`${meta(p)}<p>${esc(p.text||'图片动态')}</p>`
    q('[role=alert]').textContent=''
    dialog.showModal()
  }
  cancel.onclick=()=>dialog.close()
  dialog.oncancel=e=>{if(confirm.disabled)e.preventDefault()}
  confirm.onclick=async()=>{
    if(confirm.disabled||!dialog.open)return
    const id=selectedId
    confirm.disabled=cancel.disabled=true
    let message='动态已删除'
    try{
      await ctx.act('leisure.deletePost',{id,confirm:true})
    }catch(err){
      if(err.status!==404){
        q('[role=alert]').textContent=err.message
        return
      }
      message='这条动态已被删除'
    }finally{confirm.disabled=cancel.disabled=false}
    dialog.close()
    posts.delete(id)
    render()
    try{await ctx.refresh();ctx.toast(message)}
    catch{ctx.toast(message+'，请稍后刷新列表')}
  }
  q('[data-circle-back]').onclick=back
  refresh.onclick=async()=>{
    refresh.disabled=true
    try{await ctx.refresh();ctx.toast('动态已刷新')}
    catch(err){ctx.toast(err.message)}
    finally{refresh.disabled=false}
  }
  search.oninput=club.onchange=render
  render()
}
