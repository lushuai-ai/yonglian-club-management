'use strict'
const {dateCN}=require('./store')

const sports=['健身房','羽毛球','篮球','桌球','乒乓球','射击','游泳','课程']
const states=['可约','已满','未开放','不可约']
const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/

function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
function validDate(value){
  return typeof value==='string'&&/^(?!0000)\d{4}-\d\d-\d\d$/.test(value)&&
    Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
}
function timestamp(input,now){
  if(input==null||input==='')return now
  const parts=typeof input==='string'&&/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)(?::([0-5]\d))?$/.exec(input)
  check(parts&&validDate(parts[1])&&time.test(parts[2]),'请填写有效的北京时间')
  const stamp=parts[1]+' '+parts[2]+':'+(parts[3]||'00')
  check(stamp<=now,'核对时间不能晚于当前时间')
  return stamp
}
function init(s){
  // A single row is the complete, explicitly checked set for this date and sport.
  // Missing rows have unknown availability. This table never creates or releases a booking.
  s.db.exec('CREATE TABLE IF NOT EXISTS venue_snapshots ('+
    'date TEXT NOT NULL,sport TEXT NOT NULL,checkedAt TEXT NOT NULL,entries TEXT NOT NULL,PRIMARY KEY(date,sport))')
}
function reset(s){
  s.db.exec('DELETE FROM venue_snapshots')
}
function read(s,date){
  check(validDate(date),'请选择有效日期')
  const records=s.all('SELECT sport,checkedAt,entries FROM venue_snapshots WHERE date=? ORDER BY sport',date)
    .flatMap(({sport,checkedAt,entries})=>JSON.parse(entries).map(row=>({sport,...row,checkedAt})))
  return {date,now:dateCN(),records}
}
function text(value,max,label){
  check(typeof value==='string'&&value.trim().length<=max&&!/[\x00-\x1f\x7f<>]/.test(value),'请检查'+label)
  return value.trim()
}
function update(s,input){
  check(input?.role==='M004','仅管理员可更新场次核对记录',403)
  const {date,sport,rows}=input
  check(validDate(date),'请选择有效日期')
  check(sports.includes(sport),'请选择有效项目')
  check(Array.isArray(rows)&&rows.length>0,'请至少录入一个已核对场次')
  const checkedAt=timestamp(input.checkedAt,dateCN())
  const seen=new Set()
  const entries=Array.from(rows,(row,i)=>{
    const label='第 '+(i+1)+' 行'
    check(row&&typeof row==='object'&&!Array.isArray(row),label+'场次无效')
    const court=text(row.court,80,label+'场地名称')
    check(court,label+'缺少场地名称')
    const {start,end,status}=row
    check(typeof start==='string'&&typeof end==='string'&&time.test(start)&&time.test(end)&&start<end,label+'起止时间无效')
    check(states.includes(status),label+'可订状态无效')
    const remaining=row.remaining??null
    check(remaining===null||Number.isSafeInteger(remaining)&&remaining>=0,label+'剩余名额应为非负整数或留空')
    check(!(status==='可约'&&remaining===0||status==='已满'&&remaining>0),label+'状态与剩余名额不一致')
    const price=text(row.price??'',40,label+'价格')
    const key=court.normalize('NFKC').toLowerCase()+' '+start+' '+end
    check(!seen.has(key),label+'场地和时间重复')
    seen.add(key)
    return {court,start,end,status,remaining,price}
  })
  entries.sort((a,b)=>a.start.localeCompare(b.start)||a.court.localeCompare(b.court,'zh-CN',{numeric:true})||a.end.localeCompare(b.end))
  // The timestamp guard and replacement run atomically, including for concurrent users.
  const result=s.run('INSERT INTO venue_snapshots(date,sport,checkedAt,entries) VALUES(?,?,?,?) '+
    'ON CONFLICT(date,sport) DO UPDATE SET checkedAt=excluded.checkedAt,entries=excluded.entries '+
    'WHERE excluded.checkedAt>=venue_snapshots.checkedAt',date,sport,checkedAt,JSON.stringify(entries))
  check(result.changes,'已有更新的核对记录，请刷新后核实',409)
  return read(s,date)
}
module.exports={init,reset,read,update}
