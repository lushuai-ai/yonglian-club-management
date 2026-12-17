'use strict'

const directory=require('./directory')
const {isPastEvent}=require('./public/leader-schedule.js')

// 正式场次仍通过 order_id 级联清理。台账和体验场只关联活动编号，不生成虚假申请单。
function init(s) {
  const columns=s.all('PRAGMA table_info(achievements)')
  const has=name=>columns.some(c=>c.name===name)
  // 同一奖项可授予不同个人，同一篇报道也可分别发布在不同平台。
  const schema=`CREATE TABLE IF NOT EXISTS achievements (
    seq INTEGER PRIMARY KEY,
    activity_id TEXT NOT NULL, order_id TEXT REFERENCES orders(id) ON DELETE CASCADE,
    club_id TEXT NOT NULL, image BLOB,
    kind TEXT NOT NULL CHECK(kind IN ('honor','publicity')),
    date TEXT NOT NULL, title TEXT NOT NULL, organization TEXT NOT NULL,
    level TEXT, url TEXT,
    scope TEXT NOT NULL DEFAULT '', details TEXT NOT NULL DEFAULT '{}',
    UNIQUE(club_id,activity_id,kind,date,title,organization,scope)
  )`
  if(!columns.length||has('order_id')) return s.db.exec(schema)
  s.transaction(()=>{
    s.db.exec('ALTER TABLE achievements RENAME TO achievements_v1')
    s.db.exec(schema)
    s.run(`INSERT INTO achievements(seq,activity_id,order_id,club_id,kind,date,title,organization,level,url,scope,details)
      SELECT seq,activity_id,activity_id,COALESCE(json_extract(o.data,'$.clubId'),?),kind,date,title,organization,level,url,
      ${has('scope')?'scope,details':"'','{}'"} FROM achievements_v1 a JOIN orders o ON o.id=a.activity_id`,require('./store').C)
    check(s.one('SELECT count(*) n FROM achievements').n===s.one('SELECT count(*) n FROM achievements_v1').n,'旧记录迁移失败')
    s.db.exec('DROP TABLE achievements_v1')
  })
}

function check(ok, message, status=400) {
  if (!ok) throw Object.assign(new Error(message), {status})
}

function text(value, label, max, optional=false) {
  check(value==null || typeof value==='string', '请检查'+label)
  const trimmed=(value || '').trim()
  check(optional || trimmed, '请填写'+label)
  check(trimmed.length<=max, label+'最多填写 '+max+' 个字符')
  return trimmed || null
}

function toRecord(s, row) {
  const club=s.seed.club.find(c=>c.id===row.club_id)
  const details=JSON.parse(row.details)
  const honor=row.kind==='honor'
  const shared={
    id:(honor?'HON':'PUB')+'-DEMO-'+row.seq, 数据来源:'演示数据',
    source_sheet:null, source_row:null, date:row.date, level:row.level,
    org_id:club.org_id, club_ids:[club.id], activity_id:row.activity_id,
  }
  if (honor) return {...shared, name:row.title, issuer:row.organization, recipient_ids:[], recipient_org:club.name,hasImage:!!row.hasImage,...details}
  return {...shared, media:row.organization, title:row.title, url:row.url, organization_raw:club.name,...details}
}

function metric(value,label){
  if(value==null||value==='')return null
  check(Number.isSafeInteger(value)&&value>=0&&value<=9999999999,label+'应为 0 到 9,999,999,999 的整数')
  return value
}
function metadata(s,input,event){
  if(input.kind==='publicity'){
    const platform=text(input.platform,'发布平台',32,true)
    return {scope:platform||'',details:{
      platform,reads:metric(input.reads,'阅读量'),likes:metric(input.likes,'点赞量'),
      shares:metric(input.shares,'转发量'),evaluation:text(input.evaluation,'活动反响',500,true)
    }}
  }
  const ids=input.recipient_ids??[]
  check(Array.isArray(ids) && ids.length<=100 && new Set(ids).size===ids.length,'请核对获奖人名单，最多 100 人且不能重复')
  const collective=text(input.recipient_org,'获奖集体',100,true)
  check(!ids.length||!collective,'个人和集体请分开录入')
  if(ids.length){
    check(event.settled,'个人奖项请在已结算的活动申请单中录入')
    const people=new Map(directory.roster(s).people.map(p=>[p.id,p.name]))
    check(ids.every(id=>people.has(id)),'获奖人不在人员名录中')
    return {scope:'个人'+JSON.stringify(ids.toSorted()),details:{
      recipient_ids:ids,recipient_name:ids.map(id=>people.get(id)).join('、'),recipient_org:null
    }}
  }
  const name=s.seed.club.find(c=>c.id===event.clubId)?.name
  return {scope:collective&&collective!==name?'集体'+collective:'',details:{recipient_org:collective||name}}
}

// 一般列表只读证书标记，图片单独鉴权后才读取。
const fields='seq,activity_id,club_id,kind,date,title,organization,level,url,details,image IS NOT NULL AS hasImage'

function target(s,input){
  const {role,id,kind,participant_ids:ids}=input
  const event=s.getOrder(id)
  if(event){
    const club=directory.requireClub(s,role,event.clubId)
    const settled=event.status==='已结算'
    if(kind==='honor')check(isPastEvent(event),'请关联已结束的活动',event.isSample?404:409)
    else check(settled,'活动结算后才可录入宣传',409)
    check(ids==null,'本场参与会员以实际到场名单为准')
    return {clubId:club.id,orderId:event.isSample?null:id,settled}
  }
  const club=directory.managedClub(s,role)
  const archive=s.seed.activity.find(a=>a.id===id&&a.status==='已归档')||
    require('./activity-archive').list(s).find(a=>a.id===id)
  check(kind==='honor'&&archive,'未找到活动单',404)
  check(archive.club_ids.includes(club.id),'只能关联本俱乐部参与的活动',403)
  check(Array.isArray(ids)&&ids.length&&new Set(ids).size===ids.length,'请确认实际参与会员，名单不能重复')
  const eligible=new Set(directory.roster(s).memberships.filter(m=>archive.club_ids.includes(m.club_id)).map(m=>m.person_id))
  check(ids.every(id=>eligible.has(id)),'请从活动相关俱乐部的会员中选择')
  return {clubId:club.id,orderId:null,participants:ids}
}

function add(s, input) {
  const {year}=require('./store')
  const {role,id,kind}=input
  check(role==='M002', '仅俱乐部负责人可录入', 403)
  check(kind==='honor' || kind==='publicity', '请选择荣誉或宣传')
  const event=target(s,input)
  const honor=kind==='honor'
  const date=text(input.date,'日期',10)
  const time=Date.parse(date)
  check(/^(19|20)\d{2}-\d{2}-\d{2}$/.test(date) && (honor||date.startsWith(year+'-')) &&
    Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===date,
    honor?'请选择有效的获奖日期':'请选择 '+year+' 年的有效日期')
  const title=honor ? text(input.name,'奖项名称',100) : text(input.title,'报道标题',160)
  const organization=honor ? text(input.issuer,'授奖单位',100) : text(input.media,'媒体名称',100)
  const level=text(input.level,'级别',16,true)
  const url=honor ? null : text(input.url,'报道链接',2048,true)
  if (url) {
    const parsed=URL.parse(url)
    check(/^https?:\/\/[^\s]+$/i.test(url) && parsed && !parsed.username && !parsed.password,
      '请填写完整的 http 或 https 报道链接，或留空')
  }
  const {scope,details}=metadata(s,input,event)
  if(event.participants)details.participant_ids=event.participants
  const image=honor&&input.image!=null?require('./event-extra').jpeg(input.image):null
  return insert(s,{id,event,kind,date,title,organization,level,url,scope,details,image})
}

function insert(s,{id,event,kind,date,title,organization,level,url,scope,details,image=null}){
  const result=s.run(`INSERT INTO achievements(activity_id,order_id,club_id,kind,date,title,organization,level,url,scope,details,image)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(club_id,activity_id,kind,date,title,organization,scope) DO NOTHING`,
    id,event.orderId,event.clubId,kind,date,title,organization,level,url,scope,JSON.stringify(details),image)
  check(result.changes===1, '该活动已录入相同记录，请勿重复添加', 409)
  return {record:toRecord(s,s.one(`SELECT ${fields} FROM achievements WHERE seq=?`,result.lastInsertRowid))}
}

// Reviewed crosswalk for the original workbook. A club or date alone is not an event link.
// 荣誉汇总表 9–12 行与活动表第 8 行同届同赛，宣传 PUB020 亦记载两金两银。
function importedHonors(seed){
  const event=seed.activity.find(a=>a.id==='ACT005'&&a.name==='“曼巴特”杯2026张家港市全民拔河比赛'&&a.club_ids.includes('C02'))
  if(!event)return seed.honor
  const ids=new Set(['HON007','HON008','HON009','HON010'])
  const title='“曼巴特”杯2026张家港市全民健身拔河比赛'
  return seed.honor.map(h=>{
    if(h.activity_id||!ids.has(h.id)||!h.club_ids.includes('C02')||!h.name.startsWith(title))return h
    return {...h,activity_id:event.id,shortName:h.name.slice(title.length)}
  })
}

// The certificate in the activity sheet (Q4) has no separate honor ledger row.
function archiveAward(a){
  if(a.award||a.award_summary)return {award:a.award||a.award_summary}
  if(a.id==='ACT002'&&a.start_date==='2026-02-04'&&a.club_ids.includes('C08')&&a.source_row===4){
    return {award:'永联村门球队 · A 组第一名',awardSource:'活动台账第 4 行获奖证书 · 张家港市门球协会 · 2026-02-04'}
  }
  return {}
}

function list(s) {
  const values={honors:[],publicity:[]}
  for (const row of s.all(`SELECT ${fields} FROM achievements ORDER BY seq DESC`)) {
    const key=row.kind==='honor' ? 'honors' : 'publicity'
    values[key].push(toRecord(s,row))
  }
  return values
}

function memberHonors(s,personId,honors,attendance=require('./attendance').info(s,'M001',personId)){
  const registered=new Set(s.all("SELECT oid FROM registrations WHERE person=? AND status='已报名'",personId).map(r=>r.oid))
  const attended=new Set(attendance.records.filter(r=>r.kind==='activity'&&r.valid&&registered.has(r.id)).map(r=>r.id))
  const visible=[]
  for(const {participant_ids,...honor} of honors){
    const participated=participant_ids?participant_ids.includes(personId):attended.has(honor.activity_id)
    if(participated||honor.recipient_ids?.includes(personId))visible.push({...honor,participated})
  }
  return visible
}

function view(s,{role,id},personId){
  const seq=typeof id==='string'&&/^HON-DEMO-([1-9]\d*)$/.exec(id)?.[1]
  const row=seq&&s.one(`SELECT ${fields} FROM achievements WHERE kind='honor' AND seq=?`,seq)
  check(row?.hasImage,'没有找到荣誉证书',404)
  if(role==='M002')directory.requireClub(s,role,row.club_id)
  else check(role==='M001'&&memberHonors(s,personId,[toRecord(s,row)]).length,'仅负责人及相关会员可查看证书',403)
  const {image}=s.one('SELECT image FROM achievements WHERE seq=?',seq)
  return {image:'data:image/jpeg;base64,'+Buffer.from(image).toString('base64')}
}

module.exports={init,add,insert,list,memberHonors,view,importedHonors,archiveAward}
