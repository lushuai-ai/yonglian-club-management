export const showcase=data=>data.showcase||[data.sample].filter(Boolean)
const endedStatuses=new Set(['待结算','结算待审','结算退回','已结算'])
export const awaitingSettlement=e=>endedStatuses.has(e.status)&&e.status!=='已结算'

// Timing changes where a session appears. It never settles an order or
// confirms attendance, teaching hours or a coach's proof.
function timing(item){
  const [from,to]=(item.slot||item.time||'').match(/\d\d:\d\d/g)||[]
  const start=item.startTime||from
  const end=item.endTime||(!item.startTime||start===from?to:'')
  const at=(day,time)=>Date.parse(day+'T'+time+':00+08:00')
  const last=item.endDate||item.date
  return {start:at(item.date,start||'00:00'),end:end?at(last,end):at(last,'00:00')+86400000}
}

function split(rows,finished,now){
  const upcoming=[],ongoing=[],past=[]
  let nextChange=Infinity
  for(const item of rows){
    if(item.cancelledAt)continue
    const {start,end}=timing(item)
    if(finished(item)||now>=end)past.push(item)
    else if(now<start){
      upcoming.push(item)
      nextChange=Math.min(nextChange,start)
    }else{
      ongoing.push(item)
      nextChange=Math.min(nextChange,end)
    }
  }
  const earlier=(a,b)=>timing(a).start-timing(b).start
  return {upcoming:upcoming.sort(earlier),ongoing:ongoing.sort(earlier),past:past.sort((a,b)=>earlier(b,a)),nextChange}
}

export function activitySchedule(data,now=Date.now()){
  const published=[...data.events,...showcase(data)].filter(e=>e.status==='报名中'||endedStatuses.has(e.status))
  return split(published,e=>e.status!=='报名中',now)
}

// 台账既有“1月-2月”也有“4-5月”。依次捕获年份、开始月、结束月，保留原文供展示。
export const monthRange=raw=>String(raw||'').match(/^(\d{4})年(\d{1,2})月?(?:[-至—](\d{1,2})月)?$/)
function dateOf(row){
  if(row.date||row.start_date)return row.date||row.start_date
  const raw=String(row.date_raw||row.year||'')
  const month=monthRange(raw)
  return month?month[1]+'-'+month[2].padStart(2,'0'):raw
}
export const yearOf=row=>dateOf(row).match(/^(?:19|20)\d{2}(?!\d)/)?.[0]

// The administrator's ledger and every club's review share the same activity IDs.
export function reviewedEvents(data,{events=activitySchedule(data)}={}){
  const rows=new Map([...data.archives,...(data.outreach||[]),...events.past].map(e=>[e.id,e]))
  return [...rows.values()].sort((a,b)=>dateOf(b).localeCompare(dateOf(a)))
}

export function trainingSchedule(sessions,now=Date.now()){
  return split(sessions,t=>t.completed,now)
}

export function leaderSchedule(data,now=Date.now()){
  const requests=data.events.filter(e=>['待审批','已驳回'].includes(e.status))
  const events=activitySchedule(data,now)
  const training=trainingSchedule(data.trainingHub.sessions,now)
  const unfinished=events.past.filter(e=>!e.isSample&&e.status!=='已结算')
  return {events,training,requests,unfinished,nextChange:Math.min(events.nextChange,training.nextChange)}
}

export function eventStatus(e,now=Date.now()){
  if(awaitingSettlement(e))return '待管理员结算'
  if(e.status!=='报名中')return e.status
  const {start,end}=timing(e)
  if(now>=end)return '待管理员结算'
  return now>=start?'进行中':e.status
}

export function isPastEvent(e,now=Date.now()){
  return !e.cancelledAt&&(endedStatuses.has(e.status)||e.status==='报名中'&&now>=timing(e).end)
}

// Once the Beijing cutoff passes, close registration and attendance and allow settlement.
export function currentEvent(e,now=Date.now()){
  return e?.status==='报名中'&&isPastEvent(e,now)?{...e,status:'待结算'}:e
}
