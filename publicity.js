'use strict'

const achievements=require('./achievements')
const archive=require('./activity-archive')
const {reviewedEvents}=require('./public/leader-schedule.js')
const reader=require('./publicity-reader')
const {matchActivities}=require('./publicity-match')

function requireValue(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
function field(value,label,limit,optional=false){
  requireValue(value==null||typeof value==='string','请检查'+label)
  const str=(value||'').trim()
  requireValue(optional||str,'请填写'+label)
  requireValue(str.length<=limit,label+'最多填写 '+limit+' 个字符')
  return str
}

// Use the ledger's end-of-event rule, including closed sign-in and manual archives.
// Historical teaching totals do not represent individual events in the member review.
function completed(s,official){
  const archives=[...s.seed.activity,...archive.list(s)].filter(e=>e.status==='已归档')
  const clubs=new Map(s.seed.club.map(c=>[c.id,c.name]))
  const showcase=s.showcase.map(e=>archive.sampleState({...e},s.one('SELECT * FROM activity_close WHERE id=?',e.id)))
  return reviewedEvents({archives,events:s.orders(),showcase}).flatMap(e=>{
    const demo=e.status!=='已归档'||e.数据来源==='演示数据'
    const clubIds=e.club_ids||[e.clubId]
    if((official&&demo)||!clubIds.length||!clubIds.every(id=>clubs.has(id)))return []
    return [{id:e.id,name:e.name,date:e.start_date||e.date,endDate:e.end_date||e.endDate,dateRaw:e.date_raw,
      clubIds,clubs:clubIds.map(id=>clubs.get(id)),level:e.level||null,location:e.location,organizer:e.organizer,
      demo,orderId:e.status==='已归档'||e.isSample?null:e.id}]
  })
}

function linkKey(value){
  const u=URL.parse(value)
  if(!u)return ''
  if(!/^#(?:!|\/)/.test(u.hash))u.hash=''
  for(const name of [...u.searchParams.keys()]){
    if(/^utm_/i.test(name)||u.hostname==='mp.weixin.qq.com'&&['scene','from','isappinstalled','clicktime','enterid'].includes(name))u.searchParams.delete(name)
  }
  u.searchParams.sort()
  return u.href
}

// An unlinked historical URL can be assigned once. Never mutate the original workbook.
function source(s,input){
  const raw=field(input.url,'报道链接',2048)
  const known=s.seed.publicity.find(r=>r.url===raw)
  // An existing web-app link may use a custom port. Keep the original, never request it.
  const parsed=URL.parse(raw)
  const manualOnly=!!(known&&parsed?.port)
  if(manualOnly)parsed.port=''
  const checked=reader.validateUrl(manualOnly?parsed.href:raw)
  const url=manualOnly?raw:checked
  const key=linkKey(url)
  const imported=s.seed.publicity.find(r=>r.url&&linkKey(r.url)===key)
  const exists=imported?.activity_id||s.all("SELECT url FROM achievements WHERE kind='publicity' AND url IS NOT NULL").some(r=>linkKey(r.url)===key)
  requireValue(!exists,'这篇报道已关联活动，请勿重复导入',409)
  return {url,original:imported,manualOnly}
}

async function preview(s,input){
  const {url,original,manualOnly}=source(s,input)
  const pasted=field(input.text,'报道正文',80000,true)
  let parsed,warning=''
  if(pasted)parsed=reader.parsePasted(pasted,url)
  else if(manualOnly){
    warning='该链接使用特殊端口，已带入原台账信息。可粘贴报道正文继续匹配。'
    parsed={}
  }
  else{
    try{parsed=await reader.readArticle(url)}
    catch(err){
      if(!err.status||err.status===400||err.status===403)throw err
      warning=err.message
      parsed={}
    }
  }
  const article={title:parsed.title||original?.title||'',date:parsed.date||original?.date||'',
    media:parsed.media||original?.media||'',publishedAt:parsed.publishedAt||'',
    platform:parsed.platform||original?.platform||(new URL(url).hostname==='mp.weixin.qq.com'?'公众号':'网站')}
  const events=completed(s,input.official===true)
  const matches=matchActivities({...article,text:parsed.text||''},events)
  const first=matches[0]
  const recommended=first?.score>=75&&first.score-(matches[1]?.score||0)>=12?first.id:''
  return {article,warning,sourceId:original?.id,events,matches,recommended,hasContent:!!parsed.text}
}

function save(s,input){
  const {url,original}=source(s,input)
  const selected=completed(s,input.official===true).find(e=>e.id===input.id)
  requireValue(selected,'请从已结束的活动台账中选择关联活动',409)
  const date=field(input.date,'发布日期',10)
  requireValue(/^(19|20)\d{2}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&
    new Date(date).toISOString().slice(0,10)===date,'请选择有效的发布日期')
  const time=field(input.time,'发布时间',5,true)
  requireValue(!time||/^([01]\d|2[0-3]):[0-5]\d$/.test(time),'请核对发布时间')
  const platform=field(input.platform,'发布平台',32,true)
  const details={linkImport:true,club_ids:selected.clubIds,organization_raw:selected.clubs.join('、'),
    数据来源:selected.demo?'演示数据':'链接导入',platform:platform||null,
    ...(time?{publishedAt:date+' '+time}:{}),
    ...(original?{id:original.id,source_sheet:original.source_sheet,source_row:original.source_row}:{})}
  return achievements.insert(s,{
    id:selected.id,event:{clubId:selected.clubIds[0],orderId:selected.orderId},kind:'publicity',
    date,title:field(input.title,'报道标题',200),organization:field(input.media,'发布单位',100),
    level:selected.level,url,scope:platform,details
  })
}

module.exports={preview,save}
