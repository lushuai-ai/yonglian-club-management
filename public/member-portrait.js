import {portraitMetrics} from './portrait-metrics.js'
import {groupPortrait} from './portrait-group.js'
import {personPortrait} from './portrait-person.js'

export function portraitRows(rows,profiles,club=''){
  const result=new Map()
  for(const {id,name,clubs=new Map()} of rows){
    if(result.has(id))continue
    const source=profiles?.[id]||{}
    const affiliations=source.affiliations||[...clubs.values()]
    if(club&&affiliations.length&&!affiliations.some(c=>c.id===club))continue
    const metrics=portraitMetrics({...source,affiliations},club)
    result.set(id,{id,name,clubs:new Map(affiliations.map(c=>[c.id,c])),...metrics})
  }
  return [...result.values()]
}

// Visitors to a club need not be members of that club. Include them only in
// its visitor indicator, not in the club's member list or participation rates.
export function visitors(profiles,club){
  if(!club)return undefined
  return Object.values(profiles||{}).filter(p=>[...(p.activities||[]),...(p.trainings||[])]
    .some(r=>r.trial&&r.attended&&r.clubIds.includes(club))).length
}

export function updatePortraitFilters(filters,key,value){
  if(key==='clear')return {}
  if(key==='recorded')return {...filters,recorded:value==='recorded'}
  if(key==='tag')return {...filters,tag:value}
  return {...filters,[key]:filters[key]===value?'':value}
}

export function portraitContent(rows,person,helpers){
  const {esc,names,club}=helpers
  if(!rows.length)return '<p class="yr-empty">当前俱乐部暂无会员</p>'
  return `<div class="yr-portrait-scope">
    <div><strong>${person?'单人画像':'群体画像'}</strong>${esc(names.get(club)||'全部俱乐部')} · 2026 年</div>
    <p>以下个人行为基于线上实名报名、签到及已确认归档活动统计，不含上半年未到个人的月度汇总台账。</p>
    <details><summary>统计规则</summary>
      <p>顶部参训总人次含上半年汇总和下半年已完成场次。画像逐人去重，按有效报名、实际签到及负责人确认的归档活动分别计数。跨队体验仅计实际参与，单队时单列到本会体验的人数。</p>
      <p>活动与训练均有实到、累计实到至少 3 次、有个人或参与活动的集体荣誉、参与授课，满足任一项即为核心骨干。其余实到 1–2 次为常态活跃。仅有报名、每日签到或社区发帖互动为轻度参与，其余为沉睡待激活。</p>
      <p>履约率按实到除以报名计算，无报名显示“—”。所有报名均已实到标记为高履约。活动或训练履约率低于 50% 且有已结束场次未到时提示跟进。最近活跃仅取有日期的本人行为，未记录时间的点赞不推算日期。</p>
      <p>单队按本会会员筛选，只计对应俱乐部的记录。跨会结构保留其他会籍。组织按名册原始归属统计，拔协、摄协等单列在其他类别。教练、证书只按明确的人员绑定关联。</p>
    </details>
  </div>${person?personPortrait(person,helpers):groupPortrait(rows,helpers)}`
}
