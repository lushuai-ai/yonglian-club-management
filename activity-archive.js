'use strict'
const {dateCN,year:budgetYear,cents}=require('./store')
const {OUTREACH}=require('./public/activity-types.js')
const {outreachFields}=require('./event-extra')

// 补录只写回顾和台账，不生成申请、签到或预算流水。
function init(s){
  s.db.exec('CREATE TABLE IF NOT EXISTS activity_archive (seq INTEGER PRIMARY KEY, data TEXT NOT NULL)')
  // One confirmation per activity, even for a joint event with several clubs.
  // These records have no order or budget reservation to release.
  s.db.exec(`CREATE TABLE IF NOT EXISTS activity_close (
    id TEXT PRIMARY KEY, endedAt TEXT, settledAt TEXT, actual INTEGER, note TEXT, actor TEXT
  )`)
}
function reset(s){
  s.run('DELETE FROM activity_close')
  s.run('DELETE FROM activity_archive')
}
function list(s){
  return s.all('SELECT data FROM activity_archive ORDER BY seq DESC').map(row=>JSON.parse(row.data))
}

function archivePayment(row,record){
  const actual=record?.actual??cents(row.actual_cost)
  if(row.year!==budgetYear)return {actual}
  return {actual,settlementStatus:actual==null?'待结算':'已结算',
    settlementNote:record?.note||'',settledAt:record?.settledAt}
}
function sampleState(sample,record){
  if(!record)return sample
  return {...sample,status:record.settledAt?'已结算':'待结算',actual:record.actual,settledAt:record.settledAt}
}
function endSample(s,id){
  s.run('INSERT INTO activity_close(id,endedAt) VALUES(?,?)',id,dateCN())
  return {id,status:'待结算'}
}
function settleArchive(s,input,sample,note){
  const {id,actual,role}=input
  const record=s.one('SELECT * FROM activity_close WHERE id=?',id)
  if(sample){
    check(sample.status==='待结算'&&!sample.cancelledAt,'体验场未结束或已结算',409)
    check(actual===0,'体验场仅允许零费用结算')
  }else{
    const row=[...s.seed.activity,...list(s)].find(e=>e.id===id&&e.year===budgetYear&&e.status==='已归档')
    check(row,'未找到本年度已结束的活动',404)
    check(archivePayment(row,record).settlementStatus==='待结算','活动已结算，请刷新后查看',409)
  }
  check(Number.isSafeInteger(actual)&&actual>=0&&actual<=9999999999,'请填写有效实付金额，无费用填 0')
  check(input.actuals==null&&input.attachments==null,'无申请单的活动请直接登记实付总额')
  s.run(`INSERT INTO activity_close(id,settledAt,actual,note,actor) VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET settledAt=excluded.settledAt,actual=excluded.actual,note=excluded.note,actor=excluded.actor`,
    id,dateCN(),actual,note,role)
  return {id,status:'已结算'}
}

// Preserve one row per source ID, including multi-person and month-range summaries.
function outreach(s,clubId){
  return s.seed.teaching.filter(r=>!clubId||r.club_ids.includes(clubId)).map(r=>({
    id:r.id,year:r.year,name:r.service_unit||OUTREACH,status:'已归档',isTeachingRecord:true,
    activity_type:OUTREACH,club_ids:r.club_ids,start_date:r.start_date,end_date:r.end_date,
    date_raw:r.date_raw,time:r.time_text,location:r.location,serviceUnit:r.service_unit,
    lecturers:r.coach_ids.map(id=>'匿名档案 '+id).join('、'),teachingHours:r.hours,
    source_sheet:r.source_sheet,source_row:r.source_row
  }))
}

function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
function text(value,label,max){
  if(value==null)return ''
  check(typeof value==='string'&&value.trim().length<=max,label+'最多填写 '+max+' 个字符')
  return value.trim()
}
function count(value,label){
  if(value==null||value==='')return null
  check(Number.isSafeInteger(value)&&value>=0&&value<=1000000,label+'应为非负整数，最多 100 万')
  return value
}
function validDate(value){
  return typeof value==='string'&&/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value)&&
    Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
}

function add(s,input){
  const {clubIds,date}=input
  const name=text(input.name,'活动名称',100)
  check(name,'请填写活动名称')
  const clubs=new Set(s.seed.club.filter(c=>c.active).map(c=>c.id))
  check(Array.isArray(clubIds)&&clubIds.length&&clubIds.every(id=>clubs.has(id))&&
    new Set(clubIds).size===clubIds.length,'请选择参与俱乐部，同一家俱乐部只需选择一次')
  const endDate=input.endDate==null||input.endDate===''?date:input.endDate
  check(validDate(date)&&validDate(endDate)&&endDate>=date,'请核对活动日期，结束日期不能早于开始日期')
  check(endDate<=dateCN().slice(0,10),'仅可补录已结束的活动，结束日期不能晚于今天')
  const participants=count(input.participants,'参与人数'),performers=count(input.performers,'演员人数')
  check(participants==null||performers==null||performers<=participants,'演员人数不能超过参与人数')

  // 在同一写事务中检查所有来源，联合活动只要有共同俱乐部就不重复补录。
  const key=value=>value.normalize('NFKC').replace(/\s/g,'').toLowerCase()
  const title=key(name)
  const duplicate=[...s.seed.activity,...outreach(s),...s.showcase,...s.orders(),...list(s)].find(row=>
    !row.cancelledAt&&row.status!=='已驳回'&&(row.start_date||row.date)===date&&
    (row.club_ids||[row.clubId]).some(id=>clubIds.includes(id))&&key(row.name)===title)
  check(!duplicate,'已存在同名同日的活动 '+duplicate?.id+'，请勿重复补录',409)

  const year=Number(date.slice(0,4))
  const activityType=text(input.activityType,'活动类型',24)
  const {seq}=s.one('SELECT COALESCE(MAX(seq),0)+1 AS seq FROM activity_archive')
  const id='LED-'+year+'-'+String(seq).padStart(3,'0')
  const row={
    id,year,name,status:'已归档',manual:true,数据来源:'手动补录',
    club_ids:clubIds,start_date:date,end_date:endDate,date_raw:date,
    activity_type:activityType,level:text(input.level,'活动级别',24),...outreachFields(input,activityType),
    implementer:text(input.implementer,'开展单位',160),handler:text(input.handler,'经办人',40),
    organizer:text(input.organizer,'主办组织',160),location:text(input.location,'活动地点',160),
    participant_count:participants,performer_count:performers,recap:text(input.recap,'活动复盘',1000),
    budget:null,actual_cost:null
  }
  s.run('INSERT INTO activity_archive(seq,data) VALUES(?,?)',seq,JSON.stringify(row))
  return {id}
}

module.exports={init,reset,list,add,outreach,archivePayment,sampleState,endSample,settleArchive}
