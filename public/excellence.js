const trophy=`<svg viewBox="0 0 36 36" aria-hidden="true" width="36" height="36" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round">
  <path d="M11 8H4q0 9 9 10m12-10h7q0 9-9 10M18 23v6m-7 2h14" stroke-linecap="round"/>
  <path d="M9 5h18v6q0 9-9 12-9-3-9-12z" fill="#fff3cf"/>
  <path fill="currentColor" stroke="none" d="m18 8 1.6 3.3 3.6.5-2.6 2.6.6 3.5-3.2-1.7-3.2 1.7.6-3.5-2.6-2.6 3.6-.5z"/>
</svg>`
const labels={activity:'活动到场',training:'训练签到',daily:'每日打卡'}
const searchable=value=>String(value).normalize('NFKC').trim().toLowerCase()
const num=n=>n.toLocaleString('zh-CN')
export async function openExcellence(ctx){
  if(ctx.role!=='M004')throw Error('仅管理员可进行年度评优')
  const {act,esc}=ctx
  const clubs=new Map(ctx.data.clubs.map(c=>[c.id,c.name]))
  const names=r=>r.clubIds.map(id=>clubs.get(id)||id).join('、')||'暂无所属俱乐部'
  let board=await act('merit.board')
  let group='all',current='',descending=true,busy=false,changed=false
  const d=document.createElement('dialog')
  d.className='yxm'
  d.setAttribute('aria-labelledby','yxm-title')
  d.innerHTML=`<header>
    <span class="yxm-trophy">${trophy}</span>
    <div><h2 id="yxm-title">${esc(board.year)} 年度优秀会员评选</h2><p>本机演示 · 按会员编号汇总全年积分</p></div>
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
        <span class="yxm-count">活动</span><span class="yxm-count">训练</span><span class="yxm-count">打卡</span>
        <button data-merit="sort" title="切换积分排序"></button><span>评选结果</span>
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
  const groups={all:['全部会员',()=>true],positive:['有积分',r=>r.points>0],awarded:['已评优',r=>!!r.award]}

  function showPerson(){
    const r=chosen()
    if(!r){
      detail.innerHTML='<p class="yxm-none">暂无符合条件的会员</p>'
      d.classList.remove('yxm-show')
      return
    }
    const ledger=r.details.slice().sort((a,b)=>b.date.localeCompare(a.date))
    const parts=Object.entries(labels).map(([key,label])=>
      `<div><span>${label}</span><strong>${num(r[key])}</strong> ${key==='daily'?'天':'场'}</div>`).join('')
    detail.innerHTML=`<button class="yxm-back" data-merit="back">‹ 返回会员名单</button>
      <div class="yxm-identity">
        <div><h3>${esc(r.name)} <small>${esc(r.id)}</small></h3><p>${esc(names(r))}</p></div>
        <div class="yxm-total"><strong>${num(r.points)}</strong> 分</div>
      </div>
      <div class="yxm-parts">${parts}</div>
      <div class="yxm-records">
        <h4>积分明细 <small>${ledger.length} 条</small></h4>
        ${ledger.map(v=>`<div class="yxm-entry"><div><b>${esc(v.title)}</b><p>${esc(v.date)} · ${labels[v.kind]||'积分'}</p></div><strong>+${num(v.points)}</strong></div>`).join('')||'<p>暂无有效到场、签到或打卡记录。</p>'}
        <h4>个人荣誉 <small>${r.honors.length} 项</small></h4>
        ${r.honors.map(v=>`<div class="yxm-entry"><div><b>${esc(v.name)}</b><p>${esc([v.date,v.level].filter(Boolean).join(' · '))}</p></div></div>`).join('')||'<p>暂无个人荣誉记录。</p>'}
      </div>
      <div class="yxm-decision">
        ${r.award?`<b>已评为年度优秀会员</b><p>${esc(r.award.at)} · ${esc(r.award.by)} · 评选时 ${num(r.award.points)} 分</p>
          <button data-merit="revoke">撤销评优</button>`:
          `<p>${r.points>0?'请核对积分记录，点击下方按钮评定该会员。':'积分大于 0 才可参与评选。'}</p>
           <button data-merit="recognize" ${r.points>0?'':'disabled'}>评为优秀会员</button>`}
      </div>`
  }
  function render(reset=false){
    const {rows,rules}=board
    $('.yxm-rules').innerHTML=`<b>积分规则</b>
      <span>活动到场 <strong>+${num(rules.activity)}</strong> / 场</span>
      <span>训练签到 <strong>+${num(rules.training)}</strong> / 场</span>
      <span>每日打卡 <strong>+${num(rules.daily)}</strong> / 天</span>
      <small>活动结束后由负责人确认到场。积分供参考，评优由管理员决定。</small>`
    const term=searchable(search.value)
    const subset=rows.filter(r=>(!select.value||r.clubIds.includes(select.value))&&
      (!term||searchable(r.name).includes(term)||searchable(r.id).includes(term)))
    $('.yxm-tabs').innerHTML=Object.entries(groups).map(([id,[name,test]])=>
      `<button data-group="${id}" aria-pressed="${id===group}">${name} <b>${num(subset.filter(test).length)}</b></button>`).join('')
    const sorted=subset.filter(groups[group][1]).sort((a,b)=>
      (descending?b.points-a.points:a.points-b.points)||a.id.localeCompare(b.id,'zh-CN',{numeric:true}))
    if(!sorted.some(r=>r.id===current))current=sorted[0]?.id||''
    $('[data-merit=sort]').textContent='积分 '+(descending?'↓':'↑')
    list.innerHTML=sorted.map((r,i)=>`<button class="yxm-grid" data-person="${esc(r.id)}" aria-pressed="${r.id===current}">
        <span>${i+1}</span>
        <span class="yxm-left"><b>${esc(r.name)}</b> <small>${esc(r.id)}</small><span title="${esc(names(r))}">${esc(names(r))}</span></span>
        <span class="yxm-count">${num(r.activity)}</span><span class="yxm-count">${num(r.training)}</span>
        <span class="yxm-count">${num(r.daily)}</span><b class="${r.points?'yxm-score':''}">${num(r.points)}</b>
        <span>${r.award?'<b class="yxm-badge">已评优</b>':r.points>0?'可评选':'—'}</span>
      </button>`).join('')||'<p class="yxm-none">没有匹配的会员，请调整筛选条件。</p>'
    if(reset)list.scrollTop=0
    $('.yxm-foot').textContent='共 '+num(sorted.length)+' 人 · 俱乐部筛选仅影响名单，积分按会员全年累计。'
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
    const {person,group:next,merit}=button.dataset
    if(merit==='close')return d.close()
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
    const setting=merit==='recognize'
    if(merit!=='reload'&&(!r||(!setting&&merit!=='revoke')||setting===!!r.award||(setting&&r.points<=0)||e.detail>1))return
    busy=true
    d.inert=true
    message.textContent=merit==='reload'?'正在读取积分…':'正在保存评选结果…'
    try{
      if(merit==='reload'){
        board=await act('merit.board')
        message.textContent='积分和评选结果已刷新。'
      }else{
        board=await act('merit.recognize',{person:r.id,selected:setting,expected:r.points})
        changed=true
        message.textContent=r.name+(setting?'已评为年度优秀会员。':'的评优已撤销。')
        if(!setting&&group==='awarded')d.classList.remove('yxm-show')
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
