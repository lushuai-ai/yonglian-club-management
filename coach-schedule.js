'use strict'
const {dateCN}=require('./store')
const {belongs}=require('./member-activities')

function timing(e){
  const [from,to]=(e.slot||e.time||'').match(/\d\d:\d\d/g)||[]
  const start=e.startTime||from
  const end=e.endTime||(!e.startTime||start===from?to:'')
  const finish=[e.endDate!==e.date&&e.endDate,end].filter(Boolean).join(' ')
  return {start,time:[start||'时间待定',finish].filter(Boolean).join('–')}
}

// Start with the server's member-only snapshot. Never spread a source row:
// even a public event can include sign-ups, and training has a member roll.
function candidates(data,now=dateCN()){
  const {personId,memberships,events,showcase,otherActivities,trainingHub}=data
  const clubs=new Map(data.clubs.map(c=>[c.id,c.name]))
  const rows=new Map()
  const minute=now.slice(0,16).replace('T',' ')
  function add(e,kind,scope,status,description){
    const {id,clubId,date}=e
    const {start,time}=timing(e)
    if(!clubs.has(clubId)||!date||date+' '+(start||'24:00')<=minute)return
    const key=kind+':'+id
    const location=[...new Set([e.venueName,e.location].filter(Boolean))].join(' · ')
    rows.set(key,{key,kind,id,clubId,clubName:clubs.get(clubId),title:kind==='event'?e.name:e.title,
      date,time,location,scope,status,description:description.slice(0,240)})
  }
  for(const e of [...events,...showcase,...otherActivities]){
    if(e.status!=='报名中'||e.checkedIn)continue
    // Only outsideClub records in this snapshot have been cleared for public trials.
    const joined=belongs(null,personId,e,memberships)
    if(!joined&&!e.outsideClub)continue
    const mine=e.signups.find(r=>r.id===personId)?.status
    if(!mine&&e.deadline&&e.deadline.replace('T',' ')<minute)continue
    const full=e.signups.filter(r=>r.status==='已报名').length>=e.capacity
    const description=[e.purpose,e.isSample&&e.plan].filter(Boolean).join(' ')
    add(e,'event',joined?'joined':'trial',mine||(full?'可候补':'可报名'),description)
  }
  for(const t of trainingHub.sessions){
    if(t.notified&&!t.completed&&!t.member&&(t.roster.includes(personId)||t.outsideClub)){
      add(t,'training',t.outsideClub?'trial':'joined',t.registered?'已报名':'已排课',[t.course,t.hours&&t.hours+' 课时'].filter(Boolean).join(' · '))
    }
  }
  return [...rows.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time,'en'))
}

const dayOfWeek=x=>new Date(x.date).getUTCDay()
const beginner=x=>/入门|初次|无需|基础步法|零基础|提供纸墨|赏听会/.test(x.title+x.description)
const waiting=x=>x.status.includes('候补')
const booked=x=>x.status==='已报名'
function conflicts(a,b){
  const [start,end]=a.time.split('–'),[other,finish]=b.time.split('–')
  if(start==='时间待定'||other==='时间待定')return false
  // Without an end time, allow for a booking lasting through that day.
  const limit=(date,time)=>time?.length>5?time:date+' '+(time||'24:00')
  const stop=limit(a.date,end),until=limit(b.date,finish)
  return a.date+' '+start<until&&b.date+' '+other<stop
}
function available(items){
  const existing=items.filter(booked)
  return items.filter(item=>booked(item)||!existing.some(other=>conflicts(item,other)))
}
// Only the member's own verified attendance is evidence of past participation.
// Project the fields used locally, never the check-in location, name or photo.
function participation(data,now=dateCN()){
  return (data.attendance?.records||[])
    .filter(r=>r.person===data.personId&&r.valid&&['activity','training'].includes(r.kind)&&
      r.title&&r.date&&r.date<=now.slice(0,10))
    .sort((a,b)=>b.date.localeCompare(a.date))
    .map(({title,clubId,date})=>({title,clubId,date}))
}
const interests=[
  [/合唱|声乐|管弦乐|乐团|音乐|器乐|歌唱/,'了解不同声部怎样相互配合'],
  [/网球|羽毛球|乒乓球|球拍/,'练习击球落点和反应'],
  [/街舞|舞蹈|广场舞|舞团/,'练习跟拍和身体协调'],
  [/书画|书法|绘画|国画/,'练习用笔和构图'],
  [/跑步|跑吧|慢跑|健走/,'练习控制运动节奏']
]
function connection(item,past,commitments){
  const topic=interests.find(([re])=>re.test(item.clubName+item.title))
  for(const [records,verb] of [[past,'参加过'],[commitments,'已报名']]){
    const same=records.find(x=>x.clubId===item.clubId)
    if(same)return {score:4,basis:same,goal:'继续参加'+item.clubName+'的项目',text:`你${verb}「${same.title}」，这是${item.clubName}的另一场${item.kind==='training'?'训练':'活动'}。`}
    const related=topic&&records.find(x=>topic[0].test((x.clubName||'')+x.title))
    if(related)return {score:3,goal:topic[1],basis:related,text:`你${verb}「${related.title}」。这场也能${topic[1]}，可以换个项目试试。`}
  }
  const similar=commitments.find(c=>dayOfWeek(c)===dayOfWeek(item)&&c.time.slice(0,5)===item.time.slice(0,5)&&c.date!==item.date&&item.time!=='时间待定')
  if(similar)return {score:1,text:`和你已报名的「${similar.title}」一样，这场也在周${'日一二三四五六'[dayOfWeek(item)]} ${item.time.slice(0,5)} 开始，日期错开了。`}
  return {score:0,text:''}
}
function reason(x,link,question){
  const focus=x.description.split(/[。！？]/)[0].trim().slice(0,75)
  let why=link.text
  if(!why){
    if(/下班|晚上|傍晚|晚间/.test(question))why='这场安排在傍晚或晚上，符合你想下班后参加的时间。'
    else if(/周末|双休/.test(question))why='这场正好在周末，符合你留出的时间。'
    else if(x.scope==='trial')why='你还没加入这个俱乐部，可以先体验一次再决定是否入会。'
    else if(x.kind==='training')why='这是你所在俱乐部已通知的训练，可以跟队练习。'
    else why=`你已加入${x.clubName}，可以和本队伙伴一起参加。`
  }
  const detail=focus?(x.kind==='training'?'课程为':'')+focus+'。':''
  const requirement=x.description.match(/面向[^。！？]{1,20}(?:基础|经验)[^。！？]{0,12}。/)?.[0]
  return why+detail+(requirement&&!detail.includes(requirement)?requirement:'')
}

function dateWindow(q,now){
  const today=Date.parse(now.slice(0,10))
  const monday=today-((new Date(today).getUTCDay()+6)%7)*86400000
  if(/下周|下星期/.test(q))return d=>Date.parse(d)>=monday+7*86400000&&Date.parse(d)<monday+14*86400000
  if(/这周|本周|这星期|本星期/.test(q))return d=>Date.parse(d)<monday+7*86400000
  if(/未来(?:一周|七天|7天)/.test(q))return d=>Date.parse(d)<today+7*86400000
  if(/今天|今晚/.test(q))return d=>Date.parse(d)===today
  if(/明天|明晚/.test(q))return d=>Date.parse(d)===today+86400000
  return ()=>true
}
function matching(items,question,now){
  const q=question.replace(/跑步|慢跑/g,'跑吧').replace(/羽球/g,'羽毛球').replace(/唱歌/g,'合唱')
  // A club mentioned as history ("我参加过网球，接下来…") is not a request
  // to restrict all suggestions to that club.
  const preference=q.replace(/(?:参加过|参加了|已(?:经)?报名了?|上次去过)[^，。！？,!?]*[，。！？,!?]/g,'')
  const trial=/其[他它](?:的)?(?:队|俱乐部)|跨队|跨俱乐部|没(?:有)?加入|未加入|新俱乐部/.test(preference)
  const joined=/本队|我所在|已(?:经)?加入|自己(?:的)?俱乐部/.test(preference)
  const clubs=new Set(items.filter(x=>preference.includes(x.clubName.replace(/俱乐部$/,''))).map(x=>x.clubId))
  const both=joined&&trial
  const training=/训练/.test(preference)&&!/活动|体验/.test(preference)&&!both
  const simple=/轻松|入门|新手|初学|零基础|低强度/.test(q)
  const weekend=/周末|双休/.test(q)
  const days=[...q.matchAll(/(?:周|星期|礼拜)([一二三四五六日天])/g)].map(m=>'日一二三四五六'.indexOf(m[1].replace('天','日')))
  const evening=/下班|晚上|晚间|傍晚|今晚|明晚/.test(q)
  const morning=/早上|早晨|清晨|上午/.test(q)
  const afternoon=/下午/.test(q)
  const inWindow=dateWindow(q,now)
  const rows=available(items).filter(x=>{
    if(booked(x)||x.status==='候补'||!inWindow(x.date))return false
    if(!both&&clubs.size&&!clubs.has(x.clubId))return false
    if(trial!==joined&&x.scope!==(trial?'trial':'joined'))return false
    if(training&&x.kind!=='training')return false
    if(days.length ? !days.includes(dayOfWeek(x)) : weekend&&![0,6].includes(dayOfWeek(x)))return false
    const hour=Number(x.time.slice(0,2))
    if(evening||morning||afternoon){
      if(!(evening&&hour>=17||morning&&hour<12||afternoon&&hour>=12&&hour<17))return false
    }
    return !simple||beginner(x)
  })
  return {rows,mixed:both||!clubs.size&&!training&&!trial&&!joined}
}

function dated(x){
  return `${Number(x.date.slice(5,7))}月${Number(x.date.slice(8))}日的「${x.title}」`
}
function summary(past,commitments,picks,goal=''){
  const facts=[]
  if(past.length)facts.push('你参加过'+dated(past[0]))
  if(commitments.length)facts.push((facts.length?'也':'你')+'已报名'+dated(commitments[0]))
  if(commitments.length>1)facts[facts.length-1]+=`等${commitments.length}场`
  const lead=facts.length?facts.join('，')+'。':''
  if(!picks.length)return lead
  const pair=picks.slice(0,2)
  const advice=pair.map(x=>{
    const action=waiting(x)?'候补':x.scope==='trial'?'体验':'参加'
    return (x.scope==='joined'?'在本队':'跨队')+action+`「${x.title}」`
  })
  if(pair.length===2&&pair[0].scope===pair[1].scope)advice.pop()
  const why=goal?'想'+goal+'，':commitments.length?'我避开了已报名的时段，':''
  return lead+why+'建议你'+advice.join(goal?'。另外，你也可以':'，也可以')+'。'
}

// Rank within each eligible group, then reserve the first two slots for different
// groups. A model may add reasons but never grants access to a session.
function localPlan(items,question='',now=dateCN(),past=[],model=null){
  const commitments=items.filter(booked)
  const {rows,mixed}=matching(items,question,now)
  const proposed=new Map()
  for(const p of model?.picks||[]){
    if(typeof p?.reason==='string'&&p.reason.trim()&&!proposed.has(p.key))
      proposed.set(p.key,p.reason.trim().slice(0,300))
  }
  if(model&&!rows.some(x=>proposed.has(x.key)))return null
  if(!rows.length){
    const message=items.length?'暂时没有符合条件的新场次，可以换个时段或项目。':'暂时没有可安排的场次，等俱乐部发布新活动或训练后再来看看。'
    return {reply:summary(past,commitments,[])+message,picks:[]}
  }
  const ranked=rows.map(x=>{
    const link=connection(x,past,commitments)
    const score=(proposed.has(x.key)?20:0)+(waiting(x)?-10:0)+link.score+
      (x.kind==='training'?1:0)+(/双打/.test(question)&&x.title.includes('双打')?2:0)
    const why=proposed.has(x.key)?link.text+proposed.get(x.key):reason(x,link,question)
    const goal=link.basis===past[0]||link.basis===commitments[0]?link.goal:null
    return {x,score,goal,reason:why+(waiting(x)?'名额已满，候补成功后才能参加。':'')}
  }).sort((a,b)=>b.score-a.score)
  let first=ranked[0]
  const other=ranked.filter(r=>r.x.scope!==first.x.scope)
  const separate=(a,b)=>a.x.date!==b.x.date&&!conflicts(a.x,b.x)
  let second=other.find(r=>separate(first,r))
  // When the opposite group has just one slot, try moving our first
  // suggestion before offering two alternatives at the same time.
  if(!second&&other.length){
    second=other[0]
    first=ranked.find(r=>r.x.scope!==second.x.scope&&separate(r,second))||first
    if(conflicts(first.x,second.x))second=other.find(r=>!conflicts(first.x,r.x))||second
  }
  const chosen=second?[first,second]:[first]
  const clash=second&&conflicts(first.x,second.x)
  for(const r of ranked){
    if(clash||chosen.length===(model?4:3))break
    if(model&&!proposed.has(r.x.key))continue
    if(chosen.some(c=>c.x.date===r.x.date||conflicts(c.x,r.x)))continue
    chosen.push(r)
  }
  const picks=chosen.map(({x,reason})=>({...x,reason}))
  const supplemented=model&&!chosen.every(({x})=>proposed.has(x.key))
  let reply=model&&!supplemented&&!clash?summary(past,commitments,[])+model.reply:
    summary(past,commitments,picks,first.goal)
  if(clash){
    reply+='这两场时间重叠，请二选一。'
    for(const x of picks)x.alternativeKey=picks.find(p=>p!==x).key
  }
  if(mixed&&!second)reply+=(first.x.scope==='joined'?'其他俱乐部暂无符合条件的体验场次。':'已加入的俱乐部暂无符合条件的新场次。')
  return {reply,picks}
}

module.exports={candidates,localPlan,available,conflicts,participation}
