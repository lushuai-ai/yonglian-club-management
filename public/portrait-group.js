const tiers=['核心骨干','常态活跃','轻度参与','沉睡待激活']
const talents={
  honors:['获奖会员',p=>p.honors.length>0],
  certificates:['持证会员',p=>p.certificates.length>0],
  coaches:['教练与候选',p=>p.isCoach],
  excellent:['年度优秀会员（含提名）',p=>p.excellent],
  community:['社区活跃',p=>p.communityActive]
}
const percent=(n,total)=>total?Math.round(n/total*1000)/10+'%':'—'
const visits=p=>p.activityVisits+p.trainingVisits

// Filters narrow the directory only. Cards always describe the selected club's full cohort.
export function filterPortraitRows(rows,{tier,talent,tag,recorded}={}){
  return rows.filter(p=>(!tier||p.tier===tier)&&(!talent||talents[talent][1](p))&&
    (!tag||p.tags.includes(tag))&&(!recorded||p.hasRecords))
}

function activityTiers(rows,{count,icon,filters={}}){
  const distribution=tiers.map(label=>({label,n:rows.filter(p=>p.tier===label).length}))
  const active=distribution.find(t=>t.label===filters.tier)
  let offset=0
  // Use unrounded values for the arcs. A small cohort (e.g. 1 in 200)
  // must remain visible even when its percentage rounds to zero.
  const slices=distribution.map(({label,n})=>{
    if(!n)return ''
    const size=100*n/rows.length
    const arc=`<circle cx="60" cy="60" r="50" pathLength="100" fill="none" stroke="currentColor"
      stroke-dasharray="${size} ${100-size}" stroke-dashoffset="${-offset}" data-portrait-slice="${label}"
      data-tier="${label}" class="${active?.label===label?'yr-highlight':''}">
      <title>${label} · ${count(n)} 人 · ${percent(n,rows.length)}</title>
    </circle>`
    offset+=size
    return arc
  }).join('')
  return `<section class="yr-group-tiers">
    <h4>${icon('training',18)}活跃度梯队<small>${count(rows.filter(visits).length)} 人实际参与</small></h4>
    <div class="yr-tier-distribution">
      <div class="yr-tier-ring" aria-hidden="true">
        <svg viewBox="0 0 120 120" stroke-width="15">${slices}</svg>
        <span><b>${count(active?.n??rows.length)}</b>${active?.label||'会员总数'}</span>
      </div>
      <div class="yr-tier-legend">
        ${distribution.map(({label,n})=>`<button data-portrait-tier="${label}" data-tier="${label}" aria-pressed="${filters.tier===label}" title="${filters.tier===label?'取消筛选':'筛选“'+label+'”会员'}">
          <span>${label}</span><i aria-hidden="true"><i style="width:${percent(n,rows.length)}"></i></i>
          <b>${count(n)} 人</b><small>${percent(n,rows.length)}</small>
        </button>`).join('')}
      </div>
    </div>
  </section>`
}

function interests(rows,{club,trialPeople,names,esc,count,icon}){
  const trials=trialPeople??rows.filter(p=>p.trialCount>0).length
  // Count each membership once per person, even after joining the same club twice.
  const related=new Map()
  if(club){
    for(const p of rows)for(const id of p.clubs?.keys()||[]){
      if(id!==club)related.set(id,(related.get(id)||0)+1)
    }
  }
  const top=[...related].sort(([a,x],[b,y])=>y-x||a.localeCompare(b)).slice(0,3)
  function split(groups,label){
    return `<div class="yr-group-split" aria-label="${label}">
      <div aria-hidden="true">${groups.map(([text,n])=>`<i style="flex:${n}" title="${text} · ${count(n)} 人 · ${percent(n,rows.length)}"></i>`).join('')}</div>
      <div>${groups.map(([text,n])=>`<span>${text} <b>${count(n)}</b> 人${club?' · '+percent(n,rows.length):''}</span>`).join('')}</div>
    </div>`
  }
  function allClubs(){
    const group=['仅体协','仅文联','文体双栖','其他','未标注'].map(label=>[label,rows.filter(p=>p.interest===label).length])
      .filter(([,n],i)=>i<3||n)
    const depth=['1 家','2 家','3 家及以上'].map((label,i)=>[label,rows.filter(p=>Math.min(3,p.clubCount)===i+1).length])
    return split(group,'组织归属')+split(depth,'加入俱乐部数量')
  }
  function singleClub(){
    const multi=rows.filter(p=>p.clubCount>1).length
    return split([['本会专一',rows.length-multi],['跨会会员',multi]],'本会会员构成')+
      `<div class="yr-group-related"><strong>关联俱乐部 · 按共同会员数取前 3 家</strong>
        ${top.map(([id,n],i)=>`<span><i>${i+1}</i>${esc(names.get(id)||id)} <b>${count(n)} 人</b></span>`).join('')||'暂无跨会记录'}
      </div>`
  }
  return `<section class="yr-group-interests">
    <h4>${icon('clubs',17)}兴趣与跨会结构<small>${club?'到本会体验':'跨队体验'} ${count(trials)} 人</small></h4>
    ${club?singleClub():allClubs()}
  </section>`
}

function attendance(rows,{count,icon}){
  const totals=['activitySignups','activityVisits','trainingSignups','trainingVisits']
    .map(key=>rows.reduce((n,p)=>n+p[key],0))
  const scale=Math.max(1,...totals)
  const risk=rows.filter(p=>p.risk).length
  const upcoming=rows.reduce((n,p)=>n+[...p.activities,...p.trainings].filter(r=>r.registered&&!r.ended&&!r.attended).length,0)
  const unregistered=totals[1]>totals[0]||totals[3]>totals[2]
  function metric(label,signups,actual){
    return `<div class="yr-group-metric">
      <span>${label}<b>${percent(actual,signups)}</b></span>
      ${[signups,actual].map((n,i)=>`<div>${i?'实到':'报名'}<span aria-hidden="true"><i style="width:${100*n/scale}%"></i></span><b>${count(n)}</b></div>`).join('')}
    </div>`
  }
  return `<section class="yr-group-attendance">
    <h4>${icon('calendar',17)}参与与履约<small>实名人次${upcoming?` · 待参加 ${count(upcoming)} 人次`:''}</small></h4>
    ${metric('活动履约率',totals[0],totals[1])}
    ${metric('训练到场率',totals[2],totals[3])}
    ${unregistered?'<p>实到含无线上报名记录的参与人次，可能高于报名人次。无报名时显示“—”。</p>':''}
    ${risk?`<p>${count(risk)} 人有未到场记录且履约率低于 50%，可提醒或核实签到。</p>`:''}
  </section>`
}

function talentPool(rows,{count,icon,filters={}}){
  const symbols={honors:'honor',certificates:'review',coaches:'users',excellent:'summary',community:'camera'}
  return `<section class="yr-group-talents">
    <h4>${icon('honor',18)}骨干与人才储备<small>点击筛选会员</small></h4>
    <div>${Object.entries(talents).map(([key,[label,test]])=>
      `<button data-portrait-talent="${key}" aria-pressed="${filters.talent===key}"${key==='honors'?' title="个人获奖或参与活动获集体荣誉的会员，每人只计一次"':''}>
        <span>${icon(symbols[key],15)}${label}</span><span><b>${count(rows.filter(test).length)}</b> 人 ${icon('right',13)}</span>
      </button>`).join('')}
    </div>
  </section>`
}

function memberTable(rows,{esc,icon,count,filters={}}){
  const {tag,tier,talent,recorded}=filters
  const matches=filterPortraitRows(rows,filters)
  matches.sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier)||visits(b)-visits(a)||b.points-a.points||a.id.localeCompare(b.id))
  const tags=[...new Set(rows.flatMap(p=>p.tags))]
  const current=[tier,talents[talent]?.[0]].filter(Boolean)
  function row(p){
    return `<button data-portrait-pick="${esc(p.id)}">
      <span class="yr-group-who">
        <span><strong>${esc(p.name)}</strong> <small>${esc(p.id)}</small> ${icon('right',14)}</span>
        <span>${esc(p.roles.join('、'))}${p.tags.slice(0,2).map(t=>`<span>${esc(t)}</span>`).join('')}</span>
      </span>
      <span>${esc(p.organizations.join('、')||'未标注')} <small>${count(p.clubCount)} 家</small></span>
      <span data-label="活动报/到">${count(p.activitySignups)} / <b>${count(p.activityVisits)}</b></span>
      <span data-label="训练报/到">${count(p.trainingSignups)} / <b>${count(p.trainingVisits)}</b></span>
      <span data-label="年度积分">${count(p.points)}</span>
      <span data-label="荣誉 / 持证">${count(p.honors.length)} / ${count(p.certificates.length)}</span>
    </button>`
  }
  return `<section class="yr-group-detail" aria-label="会员明细">
    <div class="yr-group-filters">
      <h4>会员明细 <span class="yr-badge" role="status">${count(matches.length)} 人</span></h4>
      <div class="yr-group-switch">
        <button data-portrait-recorded="all" aria-pressed="${!recorded}">全部</button>
        <button data-portrait-recorded="recorded" aria-pressed="${!!recorded}">仅看有记录</button>
      </div>
      <select data-portrait-tag aria-label="人物标签"><option value="">全部标签</option>
        ${tags.map(t=>`<option value="${esc(t)}"${tag===t?' selected':''}>${esc(t)}</option>`).join('')}
      </select>
    </div>
    ${current.length||tag||recorded?`<div class="yr-group-current">${current.map(esc).join(' · ')} <button data-portrait-clear>清除筛选</button></div>`:''}
    ${talent==='honors'?'<p>个人获奖和参与活动获集体荣誉的会员合并统计，每人只计一次。</p>':''}
    <div class="yr-group-list">
      <div><span>会员</span><span>所属组织 / 家数</span><span>活动（报/到）</span><span>训练（报/到）</span><span>年度积分</span><span>荣誉 / 持证</span></div>
      ${matches.map(row).join('')||'<p class="yr-empty">没有符合筛选条件的会员</p>'}
    </div>
  </section>`
}

export function groupPortrait(rows,helpers){
  return `<div class="yr-group">
    <div class="yr-group-cards">
      ${activityTiers(rows,helpers)}
      ${interests(rows,helpers)}
      ${attendance(rows,helpers)}
      ${talentPool(rows,helpers)}
    </div>
    ${memberTable(rows,helpers)}
  </div>`
}
