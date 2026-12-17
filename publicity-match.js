'use strict'

const {monthRange}=require('./public/leader-schedule.js')
const plain=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
// Strip recurring wording only for comparison. Keep the original text for display.
const core=value=>value.replace(/(?:19|20)\d{2}年?|关于|组织|参加|举办|开展|张家港市?|苏州市?|永联村?|俱乐部|会员|文体|全民健身|全民|活动|比赛|交流会?|培训/g,'')

function timing(article,event,dates){
  const range=monthRange(event.dateRaw)
  const start=event.date||(range&&range[1]+'-'+range[2].padStart(2,'0')+'-01')
  if(!start)return {}
  const end=event.endDate||(range?new Date(Date.UTC(+range[1],+(range[3]||range[2]),0)).toISOString().slice(0,10):start)
  const year=start.slice(0,4)
  const titleYear=article.title?.match(/\b(?:19|20)\d{2}(?![\d余多人名元位])/)?.[0]
  if(titleYear&&titleYear!==year&&titleYear!==end.slice(0,4)&&!event.name.includes(titleYear))return {conflict:true}
  if(dates.has(start)||dates.has(end))return {dateHit:true}
  const day=Date.parse(article.date)
  const gap=Math.max(Date.parse(start)-day,day-Date.parse(end),0)/86400000
  if(!titleYear&&gap>45&&article.date?.slice(0,4)!==year)return {conflict:true}
  return {near:gap<=10,far:gap>45,yearHit:titleYear===year}
}

function matchActivities(article,events){
  const title=plain(article.title),body=plain(article.text)
  const contains=term=>title.includes(term)||body.includes(term)
  const content=core(title)+' '+core(body)
  const dates=new Set()
  for(const [,y,m,d] of String(article.text||'').matchAll(/\b((?:19|20)\d{2})[年./-](\d{1,2})[月./-](\d{1,2})(?!\d)/g)){
    dates.add(y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'))
  }
  const candidates=[]
  for(const event of events){
    const name=plain(event.name).replace(/^关于(?:开展|参加|举办)/,'')
    const key=core(name)
    if(key.length<2)continue
    const {conflict,near,far,yearHit,dateHit}=timing(article,event,dates)
    if(conflict)continue

    // Unique two-character fragments tolerate reordering, omissions and small edits in Chinese headlines.
    const parts=[...new Set(Array.from({length:key.length-1},(_,i)=>key.slice(i,i+2)))]
    const hits=parts.filter(part=>content.includes(part)).length
    const exact=name.length>=4&&contains(name)
    // A headline may omit a sponsor or slogan before the year.
    const subject=name.split(/(?:19|20)\d{2}年?/).at(-1)
    const named=subject.length>=6&&core(subject).length>=2&&contains(subject)
    const topics=(event.clubs||[]).map(c=>plain(c).replace(/俱乐部$/,'')).filter(c=>c.length>=2)
    const club=topics.find(contains)
    // Previews often use just the event suffix (“团拜会”). Offer it for review, never auto-select on that alone.
    const ending=key.slice(-3)
    const partial=!far&&ending.length===3&&/(会|赛|展|节|演|杯)$/.test(ending)&&contains(ending)
    const weak=!exact&&!named&&hits<2
    if(weak&&!partial&&!(club&&key.includes(club)&&name.includes('赛')&&contains('赛')&&(near||dateHit)))continue
    const reasons=[]
    let score
    if(exact){
      score=key.length>=4?76:53
      reasons.push(title.includes(name)?'标题含活动名称':'正文含活动名称')
    }else{
      score=Math.round(46*hits/parts.length)+Math.min(20,hits*4)
      if(named)score=Math.max(57,score)
      if(partial)score=Math.max(score,42)
      reasons.push(partial?'提及“'+ending+'”':'活动名称部分吻合')
    }
    if(dateHit){score+=20;reasons.push('正文含活动日期')}
    else if(near){score+=15;reasons.push('发布时间接近活动日期')}
    else if(far)score-=15
    if(yearHit)score+=4
    if(club){score+=7;reasons.push('提及“'+club+'”')}
    const place=plain(event.location)
    if(place.length>=4&&contains(place)){score+=8;reasons.push('地点吻合')}
    const organizer=String(event.organizer||'').split(/[\n、，,]/).map(plain)
    if(organizer.some(o=>o.length>=4&&contains(o))){score+=6;reasons.push('主办方吻合')}
    // A short topic such as “拔河” can suggest a recent event but cannot decide the link.
    if(weak)score=Math.min(58,Math.max(40,score))
    if(!club&&topics.some(t=>key.includes(t)))score=Math.min(65,score)
    if(score>=40)candidates.push({id:event.id,score:Math.min(100,score),reason:reasons.join('、')})
  }
  return candidates.sort((a,b)=>b.score-a.score).slice(0,5)
}

module.exports={matchActivities}
