'use strict'
const { C, year }=require('./store')
const {OUTREACH}=require('./public/activity-types.js')

function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS event_files (
    id INTEGER PRIMARY KEY,
    activity_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('voucher','photo')),
    image BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS event_files_activity ON event_files(activity_id)`)
}
function check(ok,message,status=400){
  if(!ok) throw Object.assign(new Error(message),{status})
}
function text(value,label,max){
  if(value==null) return ''
  check(typeof value==='string' && value.trim().length<=max,label+'最多填写 '+max+' 个字符')
  return value.trim()
}
function count(value,label){
  if(value==null || value==='') return null
  check(Number.isSafeInteger(value)&&value>=0&&value<=1000000,label+'应为非负整数，最多 100 万')
  return value
}
function outreachFields(input,activityType){
  if(activityType!==OUTREACH)return {}
  const hours=input.teachingHours
  const teachingHours=hours==null||hours===''?null:hours
  check(teachingHours===null||Number.isFinite(teachingHours)&&teachingHours>=0&&teachingHours<=1000000,
    '授课课时应为 0 至 100 万之间的数字，可填小数')
  return {
    serviceUnit:text(input.serviceUnit,'服务单位',160),
    lecturers:text(input.lecturers,'授课或交流人员',1200),
    teachingHours
  }
}
function validDate(date){
  const t=Date.parse(date)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date.startsWith(year+'-') &&
    Number.isFinite(t) && new Date(t).toISOString().startsWith(date)
}
const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/

function applyForm(s,input,order){
  const clubId=order.clubId||input.clubId||C
  check(s.seed.club.some(c=>c.id===clubId && c.active),'请选择已录入的俱乐部')
  order.clubId=clubId
  for(const [key,label,limit] of [
    ['activityType','活动类型',24],['level','活动级别',24],['organizer','主办组织',160],['implementer','开展单位',160],
    ['handler','经办人',40],['location','活动地点',160],['attendees','参加人员',1200],
    ['startTime','开始时间',5],['endDate','结束日期',10],['endTime','结束时间',5],['deadline','报名截止',16]
  ]) order[key]=text(input[key],label,limit)
  Object.assign(order,outreachFields(input,order.activityType))
  order.plannedPerformers=count(input.plannedPerformers,'计划演员人数')
  order.plannedParticipants=count(input.plannedParticipants,'计划参与人数')
  check(order.plannedPerformers==null || order.plannedParticipants==null ||
    order.plannedPerformers<=order.plannedParticipants,'计划演员人数不能超过计划参与人数')
  check(!input.venueId&&!input.slot,'活动方案只填写时间与地点，不接受场地预约，请刷新后重新提交')
  const {date,startTime,endDate,endTime,deadline}=order
  check(!startTime || time.test(startTime),'请选择有效的开始时间')
  check(!endTime || time.test(endTime),'请选择有效的结束时间')
  check(!endDate || (validDate(endDate) && endDate>=date),'结束日期应为本年度且不早于活动日期')
  check(!startTime || !endTime || (endDate && endDate>date) || endTime>startTime,'结束时间须晚于开始时间')
  if(deadline){
    check(deadline.length===16 && validDate(deadline.slice(0,10)) && deadline[10]==='T' &&
      time.test(deadline.slice(11)) && deadline<=date+'T'+(startTime||'23:59'),'报名截止应不晚于活动开始时间')
  }
}

function actualTotal(input,order){
  const n=order.lines.length
  const vals=input.actuals ?? (n===1?[input.actual]:null)
  check(Array.isArray(vals) && vals.length===n && n>0,'请按批复科目逐项填写实付金额')
  let total=0
  for(const [i,value] of vals.entries()){
    check(Number.isSafeInteger(value)&&value>=0 && value<=9999999999,'请填写实际支付金额，最多保留两位小数')
    check(!order.lines[i].covered||value===0,'外部承担项目的本队实付金额应为零')
    total+=value
  }
  check(total<=9999999999,'实付合计超过支持范围')
  check(input.actual==null || input.actual===total,'实付合计与分项金额不一致，请核对')
  return total
}

const prefix='data:image/jpeg;base64,'
// Check for a bounded, baseline/progressive JPEG. The browser re-encodes a local thumbnail first.
function jpeg(value){
  check(typeof value==='string' && value.startsWith(prefix) && value.length<=480000,
    '请使用本地压缩后的 JPG 图片，每张最多 350 KB')
  const bytes=Buffer.from(value.slice(prefix.length),'base64')
  const error='无效图片，需为不超过 1280 像素的 JPG'
  check(bytes.length>100 && bytes.readUInt16BE(0)===0xffd8 && bytes.readUInt16BE(bytes.length-2)===0xffd9,error)
  for(let pos=2;pos+9<bytes.length && bytes[pos]===0xff;){
    const marker=bytes[pos+1], length=bytes.readUInt16BE(pos+2)
    check(length>1 && pos+2+length<=bytes.length,error)
    if([0xc0,0xc1,0xc2].includes(marker)){
      const h=bytes.readUInt16BE(pos+5),w=bytes.readUInt16BE(pos+7)
      check(length>=8 && h>0 && w>0 && h<=1280 && w<=1280,error)
      return bytes
    }
    if(marker===0xda) break
    pos+=2+length
  }
  check(false,error)
}

// Keep files on legacy orders unless the administrator replaces the attachment list.
// These writes and the settlement must share a single transaction.
function saveFiles(s,order,items){
  if(items===undefined) return
  check(Array.isArray(items)&&items.length<=4,'结算凭证与现场照片合计最多 4 张')
  const existing=s.all('SELECT id,kind,length(image) size FROM event_files WHERE activity_id=?',order.id)
  const keep=new Set()
  const files=items.map(item=>{
    check(item && ['voucher','photo'].includes(item.kind),'请选择结算凭证或现场照片')
    if(item.id!=null){
      const old=existing.find(f=>f.id===item.id && f.kind===item.kind)
      check(old && !keep.has(old.id) && !item.image,'原有附件不匹配，请刷新后重试')
      keep.add(old.id)
      return {...old}
    }
    const bytes=jpeg(item.image)
    const result=s.run('INSERT INTO event_files(activity_id,kind,image) VALUES(?,?,?)',order.id,item.kind,bytes)
    return {id:result.lastInsertRowid,kind:item.kind,size:bytes.length}
  })
  for(const old of existing) if(!keep.has(old.id)) s.run('DELETE FROM event_files WHERE id=? AND activity_id=?',old.id,order.id)
  order.attachments=files
}

function applySettlement(s,input,order){
  order.actual=actualTotal(input,order)
  order.lines.forEach((l,i)=>{l.actual=input.actuals?.[i]??order.actual})
  const {performers=order.performers,participants=order.participants,award=order.award,recap=order.recap}=input
  order.performers=count(performers,'实际演员人数')
  order.participants=count(participants,'实际参与人数')
  check(order.performers==null || order.participants==null || order.performers<=order.participants,
    '实际演员人数不能超过参与人数')
  order.award=text(award,'获奖情况',300)
  order.recap=text(recap,'活动复盘',1000)
  saveFiles(s,order,input.attachments)
}

function attachment(s,input){
  check(input.role==='M002'||input.role==='M004','仅负责人和管理员可查看结算附件',403)
  check(Number.isSafeInteger(input.fileId)&&typeof input.id==='string','无效的附件编号')
  const file=s.one('SELECT image FROM event_files WHERE activity_id=? AND id=?',input.id,input.fileId)
  check(file,'未找到本单附件',404)
  return {image:prefix+Buffer.from(file.image).toString('base64')}
}
module.exports={init,applyForm,outreachFields,actualTotal,applySettlement,attachment,jpeg,saveFiles}
