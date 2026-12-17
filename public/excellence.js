const trophy=`<svg viewBox="0 0 36 36" aria-hidden="true" width="36" height="36" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round">
  <path d="M11 8H4q0 9 9 10m12-10h7q0 9-9 10M18 23v6m-7 2h14" stroke-linecap="round"/>
  <path d="M9 5h18v6q0 9-9 12-9-3-9-12z" fill="#fff3cf"/>
  <path fill="currentColor" stroke="none" d="m18 8 1.6 3.3 3.6.5-2.6 2.6.6 3.5-3.2-1.7-3.2 1.7.6-3.5-2.6-2.6 3.6-.5z"/>
</svg>`
const labels={activity:'活动到场',training:'训练签到',daily:'历史打卡'}
const searchable=value=>String(value).normalize('NFKC').trim().toLowerCase()
const num=n=>n.toLocaleString('zh-CN')
const attended=items=>items.filter(item=>item.attended).length
const pending=r=>r.nomination?.status==='待审核'
const status=r=>r.award?'已通过':r.nomination?.status||'未提报'
export async function openExcellence(ctx){
  if(ctx.role!=='M004')throw Error('仅管理员可进行年度评优')
  const {act,esc}=ctx
  const clubs=new Map(ctx.data.clubs.map(c=>[c.id,c.name]))
  const names=r=>r.clubIds.map(id=>clubs.get(id)||id).join('、')||'暂无所属俱乐部'
  let board=await act('merit.board')
  let group=board.rows.some(pending)?'pending':'all',current='',descending=true,busy=false,changed=false
  const d=document.createElement('dialog')
  d.className='yxm'
  d.setAttribute('aria-labelledby','yxm-title')
  d.innerHTML=`<header>
    <span class="yxm-trophy">${trophy}</span>
    <div><h2 id="yxm-title">${esc(board.year)} 年度优秀会员评选</h2><p>俱乐部提报 · 管理员直接审核</p></div>
    <button data-merit="reload">刷新</button>
    <button data-merit="close" aria-label="关闭评选窗口">×</button>
  </header>
  <div class="yxm-rules"></div>
  <div class="yxm-main">
    <section class="yxm-roster" aria-label="会员积分排名">
      <div class="yxm-tools">
        <div class="yxm-tabs"></div>
        <div class="yxm-controls">
          <select aria-label="所属俱乐部" name="meritClub"><option value="">全部俱乐部</option>${[...clubs].map(([id,name])=>'<option value="'+esc(id)+'">'+esc(name)+'</option>').join('')}</select>
          <input type="search" name="meritSearch" maxlength="80" autocomplete="off" placeholder="搜索姓名或编号" aria-label="搜索姓名或编号">
        </div>
      </div>
      <div class="yxm-grid yxm-head">
        <span>序号</span><span class="yxm-left">会员 / 所属俱乐部</span>
        <span class="yxm-count">活动到场</span><span class="yxm-count">训练签到</span><span class="yxm-count">关联荣誉</span>
        <button data-merit="sort" title="切换积分排序"></button><span>评选状态</span>
      </div>
      <div class="yxm-list"></div>
      <p class="yxm-foot"></p>
    </section>
    <section class="yxm-detail" aria-label="会员明细"></section>
  </div>
  <div class="yxm-message" role="status" aria-live="polite"></div>`
  const $=selector=>d.querySelector(selector)
  const select=$('select'),search=$('input'),list=$('.yxm-list'),detail=$('.yxm-detail')
  const message=$('.yxm-message')
  const chosen=()=>board.rows.find(r=>r.id===current)
  const groups={pending:['待审核',pending],awarded:['已通过',r=>!!r.award],
    returned:['已退回',r=>status(r)==='已退回'],all:['全部会员',()=>true],positive:['有积分',r=>r.points>0]}
  const clubName=id=>clubs.get(id)||id
  const affiliation=r=>r.nomination?clubName(r.nomination.clubId)+' 提报':names(r)
  function participation(key,title,items){
    const signed=items.filter(i=>i.registered).length
    return `<h4 id="yxm-${key}" tabindex="-1">${title}<small>报名 ${signed} 场 · 参与 ${attended(items)} 场</small></h4>
      ${items.map(i=>`<div class="yxm-entry">
        <div><b>${esc(i.title)}</b><p>${esc(i.date)} ${esc(i.slot)} · ${esc(i.clubIds.map(clubName).join('、'))}</p></div>
        <span class="${i.attended?'yxm-badge':''}">${i.attended?'已参与':'已报名'}</span>
      </div>`).join('')||'<p>暂无个人场次明细</p>'}`
  }

  function showPerson(){
    const r=chosen()
    if(!r){
      detail.innerHTML='<p class="yxm-none">暂无符合条件的会员</p>'
      d.classList.remove('yxm-show')
      return
    }
    const ledger=r.details.slice().sort((a,b)=>b.date.localeCompare(a.date))
    const n=r.nomination
    const {activities,trainings,honors}=r.profile
    detail.innerHTML=`<button class="yxm-back" data-merit="back">‹ 返回会员名单</button>
      <div class="yxm-identity">
        <div><h3>${esc(r.name)} <small>${esc(r.id)}</small></h3><p>${esc(names(r))}</p></div>
        <div class="yxm-total"><strong>${num(r.points)}</strong> 分</div>
      </div>
      <div class="yxm-parts">
        <button data-jump="activities"><span>活动到场 ›</span><strong>${attended(activities)}</strong> 场</button>
        <button data-jump="trainings"><span>训练签到 ›</span><strong>${attended(trainings)}</strong> 场</button>
        <button data-jump="honors"><span>关联荣誉 ›</span><strong>${honors.length}</strong> 项</button>
      </div>
      <div class="yxm-records">
        ${n?`<section class="yxm-reason"><b>${esc(affiliation(r))}</b><p>${esc(n.submittedAt)} · ${esc(n.status)}</p>
          ${n.reason?`<div>推荐理由　${esc(n.reason)}</div>`:''}
          ${n.reviewedAt?`<p>${esc(n.reviewedAt)} · ${esc(n.status==='已撤销'?'撤销评优':'完成审核')}</p>`:''}
          ${n.note?`<div>审核意见　${esc(n.note)}</div>`:''}</section>`:''}
        ${participation('activities','活动场次',activities)}
        ${participation('trainings','训练场次',trainings)}
        <h4 id="yxm-honors" tabindex="-1">关联荣誉 <small>${honors.length} 项</small></h4>
        ${honors.map(v=>`<div class="yxm-entry"><div><b>${esc(v.name)}</b>
          <p>${v.personal?'个人获奖':'参与活动的集体荣誉'} · ${esc(v.activityName||v.activityId||'未关联活动')}</p>
          <p>${esc([v.date,v.level,v.issuer].filter(Boolean).join(' · '))}</p></div></div>`).join('')||'<p>暂无关联荣誉</p>'}
        <details><summary>积分明细 · ${ledger.length} 条</summary>
          ${ledger.map(v=>`<div class="yxm-entry"><div><b>${esc(v.title)}</b><p>${esc(v.date)} · ${labels[v.kind]||'积分'}</p></div><strong>+${num(v.points)}</strong></div>`).join('')||'<p>暂无计分记录</p>'}
        </details>
      </div>
      <div class="yxm-decision">
        ${r.award?`<b>已评为年度优秀会员</b><p>${esc(r.award.at)} · ${esc(r.award.by)} · 评选时 ${num(r.award.points)} 分</p>
          <button data-merit="revoke">撤销评优</button>`:
          pending(r)?`<textarea name="meritNote" aria-label="审核意见" maxlength="300" rows="2" placeholder="审核意见（选填，负责人可见）"></textarea>
          <div class="yxm-actions"><button data-merit="return">退回</button>
          <button data-merit="approve">通过并评为优秀会员</button></div>`:
          `<p>${n?'本次提报'+esc(n.status)+'，负责人可重新提报。':'等待俱乐部负责人提报。'}</p>`}
      </div>`
  }
  function render(reset=false){
    const {rows,rules}=board
    $('.yxm-rules').innerHTML=`<b>积分规则</b>
      <span>正式活动结束并到场 <strong>+${num(rules.activity)}</strong> / 场</span>
      <span>训练签到 <strong>+${num(rules.training)}</strong> / 场</span>
      <span>旧版打卡积分保留</span>
      <small>每队按会员数的 10% 向下取整，有会员至少 1 名。积分供参考。</small>`
    const term=searchable(search.value)
    const subset=rows.filter(r=>!term||searchable(r.name).includes(term)||searchable(r.id).includes(term))
    const matches=(r,key)=>!select.value||(['all','positive'].includes(key)||!r.nomination?
      r.clubIds.includes(select.value):r.nomination.clubId===select.value)
    $('.yxm-tabs').innerHTML=Object.entries(groups).map(([id,[name,test]])=>
      `<button data-group="${id}" aria-pressed="${id===group}">${name} <b>${num(subset.filter(r=>test(r)&&matches(r,id)).length)}</b></button>`).join('')
    const sorted=subset.filter(r=>groups[group][1](r)&&matches(r,group)).sort((a,b)=>
      (descending?b.points-a.points:a.points-b.points)||a.id.localeCompare(b.id,'zh-CN',{numeric:true}))
    if(!sorted.some(r=>r.id===current))current=sorted[0]?.id||''
    $('[data-merit=sort]').textContent='积分 '+(descending?'↓':'↑')
    list.innerHTML=sorted.map((r,i)=>`<button class="yxm-grid" data-person="${esc(r.id)}" aria-pressed="${r.id===current}">
        <span>${i+1}</span>
        <span class="yxm-left"><b>${esc(r.name)}</b> <small>${esc(r.id)}</small><span title="${esc(names(r))}">${esc(affiliation(r))}</span></span>
        <span class="yxm-count">${attended(r.profile.activities)}</span><span class="yxm-count">${attended(r.profile.trainings)}</span>
        <span class="yxm-count">${num(r.profile.honors.length)}</span><b class="${r.points?'yxm-score':''}">${num(r.points)}</b>
        <span><span class="${r.award?'yxm-badge':pending(r)?'yxm-wait':''}">${esc(status(r))}</span></span>
      </button>`).join('')||`<p class="yxm-none">${group==='pending'?'暂无待审核提报。负责人可在「我的」中提报优秀会员。':'没有匹配的会员，请调整筛选条件。'}</p>`
    if(reset)list.scrollTop=0
    $('.yxm-foot').textContent='共 '+num(sorted.length)+' 人 · '+(['all','positive'].includes(group)?'按所属俱乐部筛选':'按提报俱乐部筛选')+'，场次和积分按会员全年汇总。'
    showPerson()
  }
  function filter(){
    current=''
    message.textContent=''
    render(true)
  }
  search.oninput=filter
  select.onchange=filter
  d.oncancel=e=>{if(busy)e.preventDefault()}
  d.onclick=async e=>{
    const button=e.target.closest('button')
    if(!button||button.disabled||busy)return
    const {person,group:next,merit,jump}=button.dataset
    if(merit==='close')return d.close()
    if(jump){
      const section=$('#yxm-'+jump)
      section.focus({preventScroll:true})
      section.scrollIntoView({block:'start'})
      return
    }
    message.textContent=''
    if(merit==='back'){d.classList.remove('yxm-show');return}
    if(person){
      current=person
      list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false')
      button.setAttribute('aria-pressed','true')
      showPerson()
      d.classList.add('yxm-show')
      return
    }
    if(next){group=next;return filter()}
    if(merit==='sort'){descending=!descending;return filter()}
    const r=chosen()
    if(merit!=='reload'&&(!r||e.detail>1||
      !(merit==='revoke'&&r.award||['approve','return'].includes(merit)&&pending(r))))return
    busy=true
    d.inert=true
    message.textContent=merit==='reload'?'正在读取积分…':'正在保存评选结果…'
    try{
      if(merit==='reload'){
        board=await act('merit.board')
        message.textContent='提报和评选结果已刷新。'
      }else if(merit==='revoke'&&r.award){
        board=await act('merit.recognize',{person:r.id,selected:false,expected:r.points})
        changed=true
        message.textContent=r.name+' 的评优已撤销。'
        if(group==='awarded')d.classList.remove('yxm-show')
      }else{
        const approve=merit==='approve'
        board=await act('merit.review',{id:r.nomination.id,approve,note:$('[name=meritNote]').value.trim()})
        changed=true
        message.textContent=r.name+(approve?' 已评为年度优秀会员。':' 的提报已退回，名额已释放。')
        if(group==='pending'){
          if(!board.rows.some(pending))group=approve?'awarded':'returned'
          else d.classList.remove('yxm-show')
        }
      }
      render()
    }catch(err){
      message.textContent=err.message
    }finally{busy=false;d.inert=false}
  }
  d.onclose=()=>{
    d.remove()
    if(changed)ctx.refresh().catch(e=>ctx.toast(e.message))
  }
  render()
  document.body.append(d)
  d.showModal()
}
