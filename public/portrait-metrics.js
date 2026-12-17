// Shared by the annual snapshot and the browser's club selector. The club
// changes the evidence, never the member's other affiliations.
const rate=(actual,signups)=>signups?actual/signups:null
const count=(items,key)=>items.filter(item=>item[key]).length
const unique=values=>[...new Set(values.filter(Boolean))]

function activityTier(p){
  const visits=p.activityVisits+p.trainingVisits
  if(p.activityVisits&&p.trainingVisits||visits>=3||p.honors.length||p.teachingCount)return '核心骨干'
  if(visits)return '常态活跃'
  if(p.activitySignups||p.trainingSignups||p.dailyCount||p.communityActive)return '轻度参与'
  return '沉睡待激活'
}

function tagsFor(p){
  const tags=[]
  const teacher=p.roles.some(name=>name==='内部教练'||name==='外聘教练')
  if(p.excellent)tags.push(p.meritStatus==='已提名'?'年度优秀提名':'年度优秀会员')
  if(p.certificateCount)tags.push(teacher?'持证教练':'持证储备')
  if(p.honors.length)tags.push(p.honors.some(h=>h.personal)?'荣誉主力':'集体荣誉')
  if(p.trialCount)tags.push('跨队体验')
  if(p.risk)tags.push('待跟进履约')
  else if(p.activitySignups+p.trainingSignups>0&&[...p.activities,...p.trainings].every(r=>!r.registered||r.attended))tags.push('高履约')
  if(p.interest==='文体双栖')tags.push('文体双栖')
  if(p.teachingCount)tags.push('授课贡献')
  if(p.communityActive)tags.push('社区活跃')
  if(p.tier==='沉睡待激活')tags.push('待激活')
  if(p.crossClub)tags.push('跨会会员')
  else if(p.clubCount===1)tags.push('单会会员')
  if(p.trainingVisits)tags.push('参与训练')
  if(p.activityVisits)tags.push('参与活动')
  if(p.dailyCount)tags.push('日常签到')
  if(p.activitySignups+p.trainingSignups&&!p.activityVisits&&!p.trainingVisits)tags.push('已报名')
  if(tags.length<2)tags.push(...p.roles,p.tier)
  return unique(tags).slice(0,4)
}

export function portraitMetrics(profile={},club=''){
  const scoped=items=>(items||[]).filter(item=>!club||item.clubIds?.includes(club))
  const activities=scoped(profile.activities),trainings=scoped(profile.trainings)
  const honors=scoped(profile.honors),certificates=scoped(profile.certificates)
  const teaching=scoped(profile.teaching),community=scoped(profile.community)
  const roles=unique(scoped(profile.roleLinks).map(r=>r.name))
  if(!roles.length)roles.push('普通会员')
  const affiliations=profile.affiliations||[]
  const organizations=unique(affiliations.map(c=>c.organization))
  const sport=organizations.includes('体协'),art=organizations.includes('文联')
  const interest=sport&&art?'文体双栖':!organizations.length?'未标注':
    organizations.length===1&&(sport||art)?'仅'+organizations[0]:'其他'
  const joinedAt=affiliations.filter(c=>!club||c.id===club).map(c=>c.joinedAt).filter(Boolean).sort()[0]||null
  const activitySignups=count(activities,'registered'),activityVisits=count(activities,'attended')
  const trainingSignups=count(trainings,'registered'),trainingVisits=count(trainings,'attended')
  const activityRate=rate(activityVisits,activitySignups),trainingRate=rate(trainingVisits,trainingSignups)
  const footprints=[...activities,...trainings]
  const missed=(items,value)=>value!=null&&value<.5&&items.some(r=>r.registered&&r.ended&&!r.attended)
  const merit=profile.merit||{}
  const current=!club||merit.clubId===club
  const meritStatus=current&&merit.awarded?'年度优秀会员':current&&merit.status==='待审核'?'已提名':
    current&&merit.status||'未提名'
  // Point amounts come from merit.board. A daily check-in and an old award
  // without a nominating club have no single-club attribution.
  const points=club?footprints.reduce((n,r)=>n+(r.points||0),0):merit.points??0
  const dailyCount=club?null:merit.daily??0
  const postCount=community.filter(item=>item.kind==='post').length
  const dates=[...footprints.flatMap(i=>[i.registeredAt,i.attendedAt]),
    ...honors.map(h=>h.date),...teaching.map(t=>t.date),...community.map(c=>c.date),
    club?null:merit.lastDaily]
  const lastActiveAt=dates.filter(d=>d&&d<=profile.asOf&&/^\d{4}-\d\d-\d\d$/.test(d)).sort().at(-1)||null
  const p={activities,trainings,honors,certificates,teaching,community,joinedAt,organizations,interest,
    clubCount:affiliations.length,crossClub:affiliations.length>1,roles,
    isCoach:roles.some(name=>name.includes('教练')),certificateCount:certificates.length,
    teachingCount:teaching.length,teachingHours:teaching.reduce((n,t)=>n+t.hours,0),
    points,dailyCount,postCount,interactionCount:community.length-postCount,communityActive:!!community.length,
    lastActiveAt,meritStatus,excellent:['已提名','年度优秀会员'].includes(meritStatus),
    trialCount:footprints.filter(i=>i.trial&&i.attended).length,activitySignups,activityVisits,trainingSignups,trainingVisits,
    activityRate,trainingRate,risk:missed(activities,activityRate)||missed(trainings,trainingRate)}
  p.hasRecords=!!(footprints.length||honors.length||certificates.length||teaching.length||dailyCount||community.length||p.excellent||p.isCoach)
  p.tier=activityTier(p)
  p.tags=tagsFor(p)
  return p
}
