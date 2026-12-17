const dayMs=86400000
const iso=ms=>new Date(ms).toISOString().slice(0,10)
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&iso(Date.parse(value))===value

// ISO calendar days use UTC arithmetic so the browser and server expand the
// same inclusive range, even across daylight saving transitions.
export function trainingDates({date,endDate,frequency='daily',weeks}){
  if(!validDate(date))return {error:'请选择有效的开始日期'}
  if(date<'2026-07-01'||date>'2026-12-31')return {error:'训练请选 2026 年下半年，上半年为只读月度台账'}
  if(frequency!=='daily'&&frequency!=='weekly')return {error:'请选择每天或每周训练'}
  const start=Date.parse(date)
  if(endDate===undefined){
    // Existing applications specified a count of weekly sessions.
    if(weeks!==undefined){
      if(!Number.isInteger(weeks)||weeks<1||weeks>12)return {error:'每次可连续排 1–12 周'}
      frequency='weekly'
      endDate=iso(start+(weeks-1)*7*dayMs)
    }else endDate=date
  }
  if(!validDate(endDate))return {error:'请选择有效的结束日期'}
  if(endDate<date)return {error:'结束日期不能早于开始日期'}
  if(endDate>'2026-12-31')return {error:'训练排期不能跨年，请调整结束日期'}
  const end=Date.parse(endDate),step=(frequency==='weekly'?7:1)*dayMs
  const days=[]
  for(let ms=start;ms<=end;ms+=step)days.push(iso(ms))
  return {days,endDate,frequency}
}
