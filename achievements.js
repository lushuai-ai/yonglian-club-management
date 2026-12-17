'use strict'

// 荣誉和宣传只附加到已结算单据。清空活动时由外键一起清理。
function init(s) {
  const columns=s.all('PRAGMA table_info(achievements)')
  const legacy=columns.length && !columns.some(c=>c.name==='scope')
  // 同一奖项可授予不同个人，同一篇报道也可分别发布在不同平台。
  const schema=`CREATE TABLE IF NOT EXISTS achievements (
    seq INTEGER PRIMARY KEY,
    activity_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('honor','publicity')),
    date TEXT NOT NULL, title TEXT NOT NULL, organization TEXT NOT NULL,
    level TEXT, url TEXT,
    scope TEXT NOT NULL DEFAULT '', details TEXT NOT NULL DEFAULT '{}',
    UNIQUE(activity_id,kind,date,title,organization,scope)
  )`
  if(!legacy) return s.db.exec(schema)
  s.transaction(()=>{
    s.db.exec('ALTER TABLE achievements RENAME TO achievements_v1')
    s.db.exec(schema)
    s.db.exec(`INSERT INTO achievements(seq,activity_id,kind,date,title,organization,level,url)
      SELECT seq,activity_id,kind,date,title,organization,level,url FROM achievements_v1`)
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

function toRecord(s, row, clubId) {
  const club=s.seed.club.find(c=>c.id===(clubId||require('./store').C))
  const details=JSON.parse(row.details)
  const honor=row.kind==='honor'
  const shared={
    id:(honor?'HON':'PUB')+'-DEMO-'+row.seq, 数据来源:'演示数据',
    source_sheet:null, source_row:null, date:row.date, level:row.level,
    org_id:club.org_id, club_ids:[club.id], activity_id:row.activity_id,
  }
  if (honor) return {...shared, name:row.title, issuer:row.organization, recipient_ids:[], recipient_org:club.name,...details}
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
    const people=new Map(require('./directory').roster(s).people.map(p=>[p.id,p.name]))
    check(ids.every(id=>people.has(id)),'获奖人不在人员名录中')
    return {scope:'个人'+JSON.stringify(ids.toSorted()),details:{
      recipient_ids:ids,recipient_name:ids.map(id=>people.get(id)).join('、'),recipient_org:null
    }}
  }
  const name=s.seed.club.find(c=>c.id===event.clubId)?.name
  return {scope:collective&&collective!==name?'集体'+collective:'',details:{recipient_org:collective||name}}
}

function add(s, input) {
  const {year}=require('./store')
  const {role,id,kind}=input
  check(role==='M002', '仅俱乐部负责人可录入', 403)
  const event=s.getOrder(id)
  check(event && id!==s.sample.id, '未找到活动单', 404)
  check(event.status==='已结算', '活动结算通过后才可录入荣誉与宣传', 409)
  check(kind==='honor' || kind==='publicity', '请选择荣誉或宣传')
  const date=text(input.date,'日期',10)
  const time=Date.parse(date)
  check(/^\d{4}-\d{2}-\d{2}$/.test(date) && date.startsWith(year+'-') &&
    Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===date,
    '请选择 '+year+' 年的有效日期')
  const honor=kind==='honor'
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
  const result=s.run(`INSERT INTO achievements(activity_id,kind,date,title,organization,level,url,scope,details)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(activity_id,kind,date,title,organization,scope) DO NOTHING`,
    id,kind,date,title,organization,level,url,scope,JSON.stringify(details))
  check(result.changes===1, '该活动已录入相同记录，请勿重复添加', 409)
  return {record:toRecord(s,s.one('SELECT * FROM achievements WHERE seq=?',result.lastInsertRowid),event.clubId)}
}

function list(s) {
  const values={honors:[],publicity:[]}
  const clubs=new Map(s.orders().map(o=>[o.id,o.clubId]))
  for (const row of s.all('SELECT * FROM achievements ORDER BY seq DESC')) {
    const key=row.kind==='honor' ? 'honors' : 'publicity'
    values[key].push(toRecord(s,row,clubs.get(row.activity_id)))
  }
  return values
}

module.exports={init,add,list}
