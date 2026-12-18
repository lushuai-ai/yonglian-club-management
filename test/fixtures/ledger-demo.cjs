'use strict'

const {openStore}=require('../../store')

// Only the test's in-memory view is changed. Reopening a file database reapplies the
// same imported rows and leaves the persisted settlement and publicity records intact.
function openLedgerStore(path=':memory:'){
  const s=openStore(path)
  const {seed}=s
  seed.club.find(c=>c.id==='C20').name='腰鼓俱乐部'
  const event=(id,name,club_ids,date,extra={})=>({
    id,name,club_ids,year:2026,status:'已归档',数据来源:'台账导入',
    level:'集团',activity_type:'参与',participant_count:20,performer_count:null,
    start_date:date,end_date:date,date_raw:date,budget:null,actual_cost:null,...extra
  })
  const prefix='“示例星河”杯2026全民健身拔河比赛'
  seed.activity=[
    event('ACT001','技能提升培训',['C07'],null,{date_raw:'2026年1月-2月'}),
    event('ACT002','示例门球联赛',['C08'],'2026-02-04',{
      award_summary:'示例门球队 · A 组第一名',award_source:'示例组委会颁发的团体证书'}),
    event('ACT003','示例社区新春团拜会',['C17','C18','C19','C20','C21'],'2026-02-17',
      {level:'村级',participant_count:600}),
    event('ACT004','待核实的活动',['C02'],'2026-03-25',{status:'待核实'}),
    // 活动标题和证书名称略有差异，关联来自核验后的奖项编号。
    event('ACT005','“示例星河”杯2026全民拔河比赛',['C02'],'2026-04-04',
      {end_date:'2026-04-05',level:'省级',honor_prefix:prefix,
        verified_honor_ids:['HON007','HON008','HON009','HON010']}),
    event('ACT-DEMO-001','合唱交流展演',['C21'],'2025-09-18',
      {year:2025,数据来源:'演示数据',review_note:'分声部集合',budget:1700,actual_cost:1500})
  ]

  const prizes=['男子公开组冠军','混合公开组冠军','男子公开组亚军','混合公开组亚军']
  const honor=(id,name,date,club,recipient_org)=>({
    id,name,date,club_ids:[club],recipient_org,recipient_ids:[],issuer:'示例组委会',
    level:'市级',activity_id:null,数据来源:'台账导入'
  })
  seed.honor=[
    ...prizes.map((prize,i)=>honor('HON'+String(7+i).padStart(3,'0'),
      prefix+prize,'2026-04-05','C02',i<2?'蓝队代表队':'红队代表队')),
    honor('HON012','优秀导师结对团队','2025-08-05','C21','合唱一队'),
    honor('HON013','合唱新秀奖','2025-11-09','C21','合唱二队'),
    ...Array.from({length:21},(_,i)=>honor('OTHER'+i,'模拟奖项'+i,'2026-10-01','C01','示例游泳队'))
  ]

  const lesson=(n,club,date,hours,service_unit,coach_ids,extra={})=>({
    id:'LES'+String(n).padStart(3,'0'),year:2026,club_ids:[club],hours,service_unit,coach_ids,
    start_date:date,end_date:date,date_raw:date,source_sheet:'模拟授课台账',source_row:n+2,数据来源:'台账导入',...extra
  })
  const workshop=(n,date)=>lesson(n,'C02',date,2,'示例培训中心',['P002','P021'],{location:'模拟拔河馆'})
  seed.teaching=[
    workshop(1,'2026-01-05'),workshop(3,'2026-01-12'),
    ...[2,4,6,7,9,10,11].map(n=>lesson(n,'C02','2026-03-'+String(n).padStart(2,'0'),
      n===11?11:8,'示例社区课堂',['P002'])),
    lesson(5,'C07',null,20,'示例青少年网球班',['P023'],{date_raw:'2026年1月-2月'}),
    lesson(8,'C07',null,20,'示例网球夜校',['P023','P024'],
      {date_raw:'2026年4-5月',time_text:'17:30-19:30',location:'示例网球场'}),
    lesson(12,'C07','2026-06-01',2,'示例青少年网球班',['P024'],{time_text:'18:00-20:00'})
  ]
  return s
}

module.exports={openLedgerStore}
