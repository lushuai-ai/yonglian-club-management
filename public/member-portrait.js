// The roster is already deduplicated by person ID. Scope each record once,
// even when several of the member's clubs hosted the same activity.
export function portraitRows(rows,profiles,club){
  const inScope=row=>!club||row.clubIds.includes(club)
  return rows.map(({id,name,clubs})=>{
    const profile=profiles?.[id]
    const activities=(profile?.activities||[]).filter(inScope)
    const trainings=(profile?.trainings||[]).filter(inScope)
    const honors=(profile?.honors||[]).filter(inScope)
    return {id,name,clubs,activities,trainings,honors,
      activitySignups:activities.filter(r=>r.registered).length,
      activityVisits:activities.filter(r=>r.attended).length,
      trainingSignups:trainings.filter(r=>r.registered).length,
      trainingVisits:trainings.filter(r=>r.attended).length}
  })
}

function comparison(rows,individual,{count,icon}){
  const sum=key=>rows.reduce((n,p)=>n+p[key],0)
  const values=[sum('activitySignups'),sum('activityVisits'),sum('trainingSignups'),sum('trainingVisits')]
  const scale=Math.max(1,...values)
  function bar(label,n,tone){
    return `<div class="yr-bar ${tone}">${label}<span aria-hidden="true"><i style="width:${100*n/scale}%"></i></span><b>${count(n)}</b></div>`
  }
  function group(symbol,title,signup,attended){
    return `<section><h4>${icon(symbol,17)}${title}<small>${individual?'场':'人次'}</small></h4>
      ${bar('报名',signup,'yr-signups')}${bar('实际参与',attended,'yr-visits')}</section>`
  }
  return `<div class="yr-compare">${group('calendar','活动',values[0],values[1])}${group('training','训练',values[2],values[3])}</div>`
}

function overview(rows,{esc,count,icon}){
  const groups=['活动和训练','仅活动','仅训练','暂无参与'].map(label=>({label,n:0}))
  for(const p of rows)groups[(p.activityVisits?0:2)+(p.trainingVisits?0:1)].n++
  const active=rows.filter(p=>p.activities.length+p.trainings.length+p.honors.length)
  const visits=p=>p.activityVisits+p.trainingVisits
  const registrations=p=>p.activitySignups+p.trainingSignups
  active.sort((a,b)=>visits(b)-visits(a)||registrations(b)-registrations(a)||a.id.localeCompare(b.id))
  return `<section class="yr-distribution">
      <h4>参与分布<small>${count(rows.length-groups[3].n)} 人实际参与</small></h4>
      <div aria-hidden="true">${groups.map(g=>`<i style="flex:${g.n}"></i>`).join('')}</div>
      <div>${groups.map(g=>`<span>${g.label} <b>${count(g.n)}</b> 人</span>`).join('')}</div>
    </section>
    <h4>会员明细<small>${count(active.length)} 人有报名、参与或荣誉记录</small></h4>
    ${active.length?`<div class="yr-participation">
      <div>会员<span>活动报名 / 参与</span><span>训练报名 / 参与</span><span>关联荣誉</span></div>
      ${active.map(p=>`<button data-portrait-pick="${esc(p.id)}">
        <span>${esc(p.name)} ${icon('right',14)}<small>${esc(p.id)}</small></span>
        <span>${count(p.activitySignups)} / <b>${count(p.activityVisits)}</b></span>
        <span>${count(p.trainingSignups)} / <b>${count(p.trainingVisits)}</b></span>
        <span>${count(p.honors.length)} 项</span>
      </button>`).join('')}
    </div>`:'<p class="yr-empty">暂无会员参与记录</p>'}`
}

function detail(person,{esc,count,icon,names}){
  const info=parts=>parts.filter(Boolean).map(esc).join(' · ')
  const labels=r=>r.clubIds.map(id=>names.get(id)||id).join('、')
  function sessions(title,records){
    return `<section><h4>${title}<small>${count(records.length)} 场</small></h4>
      ${records.map(r=>`<article>
        <div><strong>${esc(r.title)}</strong><p>${info([r.date,r.slot,labels(r)])}</p></div>
        <div class="yr-attendance">${r.registered?'<span>已报名</span>':''}${r.attended?'<b>已参与</b>':'<small>未签到</small>'}</div>
      </article>`).join('')||'<p>暂无报名或参与记录</p>'}</section>`
  }
  return `<div class="yr-participant">
    <section><h4>关联荣誉<small>${count(person.honors.length)} 项</small></h4>
      ${person.honors.map(h=>`<article class="yr-award">
        ${icon('honor',20)}<div><strong>${esc(h.name)}</strong>
        <p>${info([h.personal?'个人荣誉':'所参与活动的集体荣誉',h.activityName,labels(h)])}</p>
        <p>${info([h.date,h.level,h.issuer])}</p></div>
      </article>`).join('')||'<p>暂无关联荣誉</p>'}
    </section>
    ${sessions('活动场次',person.activities)}
    ${sessions('训练场次',person.trainings)}
  </div>`
}

export function portraitContent(rows,person,helpers){
  const {esc,names,club}=helpers
  if(!rows.length)return '<p class="yr-empty">当前俱乐部暂无会员</p>'
  return `<div class="yr-portrait-title"><h3>${person?esc(person.name)+' · '+esc(person.id):'会员参与概览'}</h3>
      ${person?'<button data-portrait-pick="">查看全部会员画像</button>':''}</div>
    ${person?.clubs?.size?`<p>所属俱乐部　${[...person.clubs.values()].map(c=>esc(c.name)).join('、')}</p>`:''}
    <p>${esc(names.get(club)||'全部俱乐部')} · 2026 年 · 实际参与按签到及负责人确认的归档活动统计。</p>
    ${comparison(person?[person]:rows,!!person,helpers)}
    ${person?detail(person,helpers):overview(rows,helpers)}`
}
