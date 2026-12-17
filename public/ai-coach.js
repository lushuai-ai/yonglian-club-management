import {personName} from './member.js'
import {activityArt} from './activity-art.js'
const icons={
  star:'M10 4Q10 12 2 13 10 14 10 22 11 14 19 13 11 12 10 4ZM19 2v6m-3-3h6',
  send:'M12 20V4m-7 7 7-7 7 7',
  newChat:'M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6M16 5l3 3M9 11l9-9 3 3-9 9-4 1z',
  next:'M9 5l7 7-7 7',
  clock:'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  explore:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 8l-3 6-5 2 2-6z',
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-3v6m10-6v6M3 11h18m-13 5h4',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  person:'M17 7a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM3 22a9 7 0 0 1 18 0'
}
const icon=key=>`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`
const prompts=[
  ['calendar','帮我安排近期计划','结合我的参与记录和已报名的安排，推荐已加入俱乐部的活动或训练，也推荐未加入俱乐部的体验活动，告诉我理由。'],
  ['clock','下班后练一练','我想下班后练一练，帮我选几场晚上的活动或训练。'],
  ['sun','周末轻松一点','周末想轻松一点，有哪些适合新手的场次？'],
  ['explore','体验新俱乐部','想体验其他俱乐部的活动，推荐几场并告诉我理由。']
]
// Keep conversation data in this tab only. Never move a thread between members or providers.
let thread
function session(ctx){
  const profile=JSON.stringify(ctx.data.coachProfile)
  const service=ctx.data.coachProvider
  if(!thread||thread.person!==ctx.personId||thread.profile!==profile||thread.service!==service){
    const draft=thread?.person===ctx.personId?thread.draft:''
    thread={person:ctx.personId,profile,service,draft,messages:[],pending:false,mode:null,scroll:0}
  }
  return thread
}
function welcome(ctx){
  const name=ctx.esc(personName(ctx))
  const filled=!!ctx.data.coachProfile
  return `<div class="ac-hello">
    <div class="ac-picture"><img alt="" src="/coach-avatar.svg"></div>
    <h3>你好，${name}！最近想练点什么？</h3>
    <p>告诉我想参加的项目和空闲时间。<br>我会参考你参加过的项目和已报名的安排，推荐本队活动、训练与其他俱乐部的体验场次。</p>
    ${filled?'':`<button class="ac-fill" data-ac="profile">${icon('person')}去「我的」填写身高、体重、年龄和性别${icon('next')}</button>`}
  </div>`
}
function sessionInfo(ctx,item){
  const {id,kind,date,time}=item
  const {data}=ctx
  const training=kind==='training'
  const entry=training?data.trainingHub.sessions.find(t=>t.id===id):
    [...data.events,...data.showcase,...data.otherActivities].find(e=>e.id===id)
  if(!entry)return {status:training&&data.trainingHub.cancelled?.some(t=>t.id===id)?'训练已取消':'排期有变'}
  const result=status=>({status,entry})
  if(training?entry.member:entry.checkedIn)return result('已签到')
  if(training?entry.completed||!entry.notified:entry.status!=='报名中')return result('已结束')
  const mine=training?entry.registered&&'已报名':entry.signups.find(s=>s.id===ctx.personId)?.status
  if(mine)return result(mine)
  const now=Date.now()
  if(now>=Date.parse(date+'T'+time.slice(0,5)+':00+08:00'))return result('已开始')
  if(entry.deadline&&now>=Date.parse(entry.deadline.slice(0,16)+':00+08:00')+60000)return result('报名截止')
  if(!training&&entry.signups.filter(s=>s.status==='已报名').length>=entry.capacity)return result('可候补')
  return result('可报名')
}
function pickCard(ctx,item,states){
  const {esc}=ctx
  const {kind,id,scope,clubName,title,date,time,location,reason}=item
  const training=kind==='training'
  const {entry,status:current}=states.get(item.key)
  const conflict=states.get(item.alternativeKey)?.status==='已报名'
  const status=conflict&&['可报名','可候补'].includes(current)?'与已报名场次冲突':current
  const trial=entry?!!entry.outsideClub:scope==='trial'
  const badge=trial?'未加入':training?'已加入 · 训练':'已加入'
  const day='周'+'日一二三四五六'[new Date(date).getUTCDay()]
  const art=activityArt({name:title},clubName)
  const action=training?`data-module="sessions" data-session="${esc(id)}"`:`data-go="detail" data-id="${esc(id)}"`
  const signup=training?`data-roster-action="signup" data-kind="training" data-roster-id="${esc(id)}"`:`data-do="signup" data-id="${esc(id)}"`
  const label=status==='可候补'?'加入候补':training?'报名训练':trial?'报名体验':'立即报名'
  return `<article class="ac-pick" data-scope="${trial?'trial':'joined'}">
    <div class="ac-pick-head"><span class="ac-art">${art}</span><div>
      <small>${esc(clubName)} · ${badge}</small><h3>${esc(title)}</h3>
      <span>${esc(date.slice(5))} ${day}　${esc(time)}</span>
    </div></div>
    ${location?`<div class="ac-place">${esc(location)}</div>`:''}
    <p><b>推荐理由</b>${esc(reason)}</p>
    <div class="ac-pick-foot">
      ${entry?`<button type="button" ${action}>查看详情${icon('next')}</button>`:''}
      ${['可报名','可候补'].includes(status)?
        `<button type="button" class="ac-signup" ${signup}>${label}</button>`:`<span>${esc(status)}</span>`}
    </div>
  </article>`
}
function message(ctx,m){
  if(m.role==='user')return `<div class="ac-user"><div>${ctx.esc(m.content)}</div></div>`
  const states=new Map(m.picks?.map(item=>[item.key,sessionInfo(ctx,item)]))
  return `<div class="ac-answer">
    <img alt="" src="/coach-avatar.svg">
    <div class="ac-response">
      <small>${m.error?'请求未完成':m.source==='model'?'AI教练 · 外部 AI 分析':'AI教练 · 本机推荐'}</small>
      <div class="ac-bubble">${ctx.esc(m.content)}</div>
      ${m.picks?.length?`<div class="ac-picks">${m.picks.map(item=>pickCard(ctx,item,states)).join('')}</div>`:''}
      ${m.notice?`<p class="ac-notice">${ctx.esc(m.notice)}</p>`:''}
    </div>
  </div>`
}
function log(ctx,t){
  return t.messages.length?t.messages.map(m=>message(ctx,m)).join('')+
    (t.pending?`<div class="ac-loading" role="status">${icon('star')}${t.mode==='external'?'正在分析个人资料和俱乐部排期…':'正在查找合适的场次…'}</div>`:''):welcome(ctx)
}
function privacy(ctx,t){
  if(!t.service)return '当前使用本机推荐，参考个人签到、报名和俱乐部排期。'
  const mode=t.mode==='local'?'本机推荐':t.mode==='external'?'已同意外部分析':'发送前将确认资料使用范围'
  return `<button type="button" data-ac="privacy">${mode} · ${ctx.esc(t.service)} ${icon('next')}</button>`
}
function coachPage(ctx){
  const t=session(ctx)
  return `<section class="ac-room" aria-label="AI教练">
    <div class="ac-head"><h2>${icon('star')}AI教练</h2>
      <span>${t.service&&t.mode!=='local'?'外部 AI':'本机推荐'}</span>
      ${ctx.data.coachProfile?`<button data-ac="profile">${icon('person')}个人资料</button>`:''}
      <button data-ac="new" ${t.messages.length&&!t.pending?'':'hidden'}>${icon('newChat')}新对话</button>
    </div>
    <div class="ac-log" role="log" aria-label="教练对话" aria-live="polite" tabindex="0"><div class="ac-thread"></div></div>
    <div class="ac-controls">
      <div class="ac-suggestions">${prompts.map(([key,label],i)=>`<button data-ac="prompt" data-index="${i}">${icon(key)}${label}</button>`).join('')}</div>
      <form class="ac-form">
        <textarea rows="1" maxlength="500" autocomplete="off" aria-label="向AI教练提问" placeholder="例如，周末有空，想试试球类运动…">${ctx.esc(t.draft)}</textarea>
        <button type="submit" aria-label="发送问题">${icon('send')}</button>
      </form>
      <div class="ac-privacy">${privacy(ctx,t)}</div>
    </div>
  </section>`
}
function consent(ctx,t){
  const d=document.createElement('dialog')
  d.className='ac-confirm'
  d.setAttribute('aria-labelledby','ac-confirm-title')
  d.innerHTML=`<form method="dialog"><h2 id="ac-confirm-title">使用外部 AI 分析？</h2>
    <p>同意后，本次对话每次提问都会将身高、体重、年龄、性别、问题、最近 3 轮提问与推荐场次和可选场次发送至 <b>${ctx.esc(t.service)}</b>，用于制定个人计划。</p>
    <p>签到历史只在本机用于说明推荐理由。系统不附加姓名和联系方式，请勿在提问中填写敏感信息。</p>
    <div><button value="cancel">取消</button><button value="local">本机推荐</button><button value="external">同意分析</button></div></form>`
  document.body.append(d)
  d.showModal()
  return new Promise(resolve=>d.onclose=()=>{
    d.remove()
    resolve(['external','local'].includes(d.returnValue)?d.returnValue:null)
  })
}
function bindCoach(root,ctx,editProfile){
  const room=root.querySelector('.ac-room'),t=session(ctx)
  const area=room.querySelector('textarea'),form=room.querySelector('form'),list=room.querySelector('.ac-log')
  const draw=(move=false)=>{
    if(!room.isConnected||thread!==t)return
    list.firstElementChild.innerHTML=log(ctx,t)
    room.querySelector('[data-ac=new]').hidden=!t.messages.length||t.pending
    room.querySelector('.ac-head span').textContent=t.service&&t.mode!=='local'?'外部 AI':'本机推荐'
    room.querySelector('.ac-privacy').innerHTML=privacy(ctx,t)
    for(const el of room.querySelectorAll('button[data-ac]'))el.disabled=t.pending
    if(move){
      const bottom=list.querySelector('.ac-loading')||list.querySelector('.ac-answer:last-child')
      list.scrollTop=bottom?bottom.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop-14:0
    }else list.scrollTop=t.scroll
    resize()
  }
  function resize(){
    area.style.height='auto'
    area.style.height=Math.min(108,area.scrollHeight)+'px'
    form.querySelector('button').disabled=t.pending||!area.value.trim()
  }
  async function chooseMode(){
    const mode=await consent(ctx,t)
    if(!mode||!room.isConnected||t!==thread)return false
    t.mode=mode
    draw()
    return true
  }
  async function send(){
    const question=area.value.trim()
    if(!question||t.pending)return
    if(!ctx.data.coachProfile)return editProfile()
    if(t.service&&!t.mode&&!await chooseMode())return
    // Locally generated explanations can cite private attendance. Only echo
    // user messages and public session titles/dates back in later turns.
    const history=t.messages.filter(m=>!m.error).slice(-6).map(({role,content,picks})=>({
      role,content:role==='user'?content:(picks||[]).map(p=>`${p.date} ${p.title}`).join('\n')
    })).filter(m=>m.content)
    t.pending=true
    t.messages.push({role:'user',content:question})
    t.draft=area.value=''
    draw(true)
    try{
      const result=await ctx.act('coach.ask',{question,history,provider:t.service,external:t.mode==='external'})
      t.messages.push({role:'assistant',content:result.reply,source:result.source,picks:result.picks,notice:result.notice})
    }catch(err){
      t.messages.push({role:'assistant',content:err.message,error:true})
      if(!t.draft)t.draft=question
    }finally{
      t.pending=false
      if(t.messages.length>24)t.messages.splice(0,2)
      t.update?.()
    }
  }
  t.update=()=>{
    if(!room.isConnected||thread!==t)return
    area.value=t.draft
    draw(true)
  }
  list.onscroll=()=>t.scroll=list.scrollTop
  area.oninput=()=>{t.draft=area.value;resize()}
  area.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
      e.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit=e=>{e.preventDefault();send()}
  room.onclick=e=>{
    const btn=e.target.closest('[data-ac]')
    if(!btn||t.pending)return
    switch(btn.dataset.ac){
      case 'profile':return editProfile()
      case 'privacy':return chooseMode()
      case 'new':
        t.messages=[]
        t.scroll=0
        t.mode=null
        area.value=t.draft=''
        draw(true)
        return area.focus()
      case 'prompt':
        area.value=t.draft=prompts[Number(btn.dataset.index)][2]
        resize()
        return send()
    }
  }
  draw()
}
export {coachPage,bindCoach}
