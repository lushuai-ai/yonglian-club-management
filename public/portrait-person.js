// Bucket only the person's dated sessions. Some archived entries only have
// a period or year, so keep them in the totals without assigning a month.
function monthlyChart(p,count){
  const months=Array.from({length:12},()=>[0,0])
  let unknown=0
  for(const r of [...p.activities,...p.trainings]){
    const month=/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.exec(r.date)?.[1]
    if(!month){unknown++;continue}
    if(r.registered)months[month-1][0]++
    if(r.attended)months[month-1][1]++
  }
  const max=Math.max(...months.flat())
  if(!max)return ''
  return `<section class="yr-person-chart">
    <h4>月度参与<small>按活动与训练场次日期</small>
      <span class="yr-person-legend"><span>报名</span><span>实到</span></span>
    </h4>
    <div class="yr-person-months">
      ${months.map(([registered,attended],i)=>{
        const label=`${i+1} 月 · 报名 ${count(registered)} 场 · 实到 ${count(attended)} 场`
        return `<div role="img" aria-label="${label}" title="${label}">
          <div>${[registered,attended].map(n=>`<span style="height:${100*n/max}%">${n?`<b>${count(n)}</b>`:''}</span>`).join('')}</div>
          <small>${i+1}<span>月</span></small>
        </div>`
      }).join('')}
    </div>
    ${unknown?`<p>另有 ${count(unknown)} 场缺少确切日期，仅计入年度数据。</p>`:''}
  </section>`
}

// All counts and roles come from the same scoped profile as the group cards.
export function personPortrait(p,{esc,count,icon,names,club}){
  const number=n=>Number.isFinite(n)?count(n):'—'
  const info=items=>items.filter(Boolean).map(esc).join(' · ')
  const clubsFor=item=>(item.clubIds||[]).map(id=>names.get(id)||id).join('、')
  const memberships=[...(p.clubs?.values()||[])]
  const teaching=p.isCoach||p.teachingCount>0
  const lessons=`授课 ${number(p.teachingCount)} 场 · ${number(p.teachingHours)} 课时`
  const card=(symbol,label,value,caption)=>`<div>
    <dt>${icon(symbol,16)}${label}</dt><dd>${value}</dd><dd>${caption}</dd>
  </div>`
  function participation(symbol,label,signups,visits,rate){
    const known=signups&&Number.isFinite(rate)
    const percent=known?Math.round(rate*1000)/10+'%':'—'
    const bar=known?`<span aria-hidden="true" class="yr-person-rate"><i style="width:${Math.min(100,rate*100)}%"></i></span>`:''
    return card(symbol,label,
      `<strong>${number(signups)}</strong> 报名 <strong>${number(visits)}</strong> 实到`,
      `履约率 <b>${percent}</b>${bar}`)
  }
  function credentials(){
    const honors=p.honors.map(h=>`<article><strong>${esc(h.name)}</strong>
      <p>${info([h.personal?'个人荣誉':'所参与活动的集体荣誉',h.activityName,clubsFor(h)])}</p>
      <p>${info([h.date,h.level,h.issuer])}</p></article>`).join('')
    const certs=p.certificates.map(c=>`<article><strong>${esc(c.name)}</strong>
      <p>${info([c.issued,c.issuer,clubsFor(c)])}</p></article>`).join('')
    return `<section><h4>荣誉与专业资质</h4>
      <div class="yr-person-pair">
        <div><h5>关联荣誉 · ${number(p.honors.length)} 项</h5>${honors||'<p>暂无关联荣誉</p>'}</div>
        <div><h5>持有证书 · ${number(p.certificates.length)} 张</h5>${certs||'<p>暂无持证记录</p>'}
          ${teaching?`<p class="yr-person-teaching">本年度${lessons}</p>`:''}</div>
      </div></section>`
  }
  function sessions(label,items){
    return `<div class="yr-person-log"><h5>${label} · ${number(items.length)} 场</h5>
      ${items.map(r=>`<article data-attended="${!!r.attended}"><strong>${esc(r.title)}</strong>
        <p>${info([r.date,r.slot,clubsFor(r)])}</p>
        <div class="yr-person-tags">
          ${r.registered?'<span>已报名</span>':''}
          ${r.attended?'<span class="yr-person-visited">已参与</span>':
            r.ended?'<span class="yr-person-muted">未签到</span>':'<span class="yr-person-upcoming">待参加</span>'}
          ${r.trial?'<span class="yr-person-trial">跨队体验</span>':''}
        </div></article>`).join('')||'<p>暂无报名或参与记录</p>'}
    </div>`
  }
  const metric=(name,value)=>`<div><dt>${name}</dt><dd>${value}</dd></div>`
  return `<div class="yr-person">
    <header>
      <span class="yr-person-avatar" aria-hidden="true">${esc(Array.from(p.name||p.id)[0])}</span>
      <div class="yr-person-head">
        <div class="yr-person-identity">
          <h3>${esc(p.name)}</h3><small>${esc(p.id)}</small>
          ${p.roles.map(role=>`<b>${esc(role)}</b>`).join('')}
        </div>
        <button type="button" data-portrait-pick="">${icon('back',15)}查看全部会员画像</button>
      </div>
      <div class="yr-person-tags">
        <b data-tier="${esc(p.tier)}">${esc(p.tier)}</b>
        ${p.tags.map(tag=>`<span>${esc(tag)}</span>`).join('')}
      </div>
      <p class="yr-person-meta">
        <span>最早入会 ${esc(p.joinedAt||'—')}</span>
        <span>加入 ${number(p.clubCount)} 家俱乐部</span>
        <span>跨队体验 ${number(p.trialCount)} 场</span>
      </p>
      <div class="yr-person-clubs">${memberships.map(c=>`<span class="${c.id===club?'yr-person-selected':''}">
        ${c.organization?`<b>${esc(c.organization)}</b>`:''}${esc(c.name)}</span>`).join('')}</div>
    </header>
    <dl class="yr-person-kpis">
      ${participation('calendar','活动',p.activitySignups,p.activityVisits,p.activityRate)}
      ${participation('training','训练',p.trainingSignups,p.trainingVisits,p.trainingRate)}
      ${card('summary','年度积分',`<strong>${number(p.points)}</strong> 分`,esc(p.meritStatus))}
      ${card('honor','荣誉与持证',`<strong>${number(p.honors.length)}</strong> 荣誉 <strong>${number(p.certificates.length)}</strong> 持证`,
        teaching?lessons:`个人奖 ${number(p.honors.filter(h=>h.personal).length)} 项`)}
    </dl>
    ${monthlyChart(p,number)}
    ${credentials()}
    <section><h4>活动与训练足迹</h4>
      <div class="yr-person-pair">${sessions('活动场次',p.activities)}${sessions('训练场次',p.trainings)}</div>
    </section>
    <section><h4>日常互动概况</h4>
      <dl class="yr-person-community">
        ${metric('每日签到',p.dailyCount==null?'—':number(p.dailyCount)+' 次')}
        ${metric('文体圈动态',number(p.postCount)+' 篇')}
        ${metric('文体圈互动',number(p.interactionCount)+' 次')}
        ${metric('最近活跃',esc(p.lastActiveAt||'—'))}
      </dl>
      ${club?'<p>每日签到没有俱乐部归属，仅在全部俱乐部范围展示。年度积分只统计本会活动和训练。</p>':''}
    </section>
  </div>`
}
