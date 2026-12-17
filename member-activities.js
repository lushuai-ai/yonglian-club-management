'use strict'

// These fictitious open classes share the real registration queue. They never
// enter orders, the venue schedule, club funding, or the annual report.
const samples=[
  {
    id:'TRY-TENNIS',clubId:'C07',name:'网球双打交流夜',capacity:12,
    date:'2026-12-18',startTime:'18:30',endTime:'20:00',location:'网球学院 1 号场',
    purpose:'轮换搭档，练习网前截击和双打配合。',plan:'自带球拍和室内鞋，在场地入口集合分组。'
  },
  {
    id:'TRY-DANCE',clubId:'C19',name:'舞蹈节奏体验课',capacity:6,
    date:'2026-12-19',startTime:'15:00',endTime:'17:00',location:'永联文体馆篮球馆',
    purpose:'跟随音乐学习基础步法，完成一段集体舞。',plan:'穿着便于活动的衣物和运动鞋，提前十分钟到场热身。'
  },
  {
    id:'TRY-ART',clubId:'C23',name:'迎新春书画雅集',capacity:10,
    date:'2026-12-22',startTime:'18:00',endTime:'19:30',location:'永卓文体生活馆活动室',
    purpose:'挥毫写春联，交流书画作品。',plan:'现场提供纸墨，可自带毛笔。'
  },
  {
    id:'TRY-BADMINTON',clubId:'C06',name:'羽毛球双打交流夜',capacity:16,
    date:'2026-12-18',startTime:'18:30',endTime:'20:00',location:'永联文体馆羽毛球场',
    purpose:'换个搭档打双打，练习接发球和轮转补位。',
    plan:'自带球拍，穿室内运动鞋。先分组热身，再按抽签结果配对，打完一局交换搭档。'
  },
  {
    id:'TRY-BASKETBALL',clubId:'C03',name:'周末三人篮球赛',capacity:12,
    date:'2026-12-19',startTime:'15:00',endTime:'17:00',location:'金陵篮球馆',
    purpose:'四队轮流上场，打一场半场三对三。',
    plan:'个人报名，现场分组。请带深浅两色上衣，在球场入口集合。满额后可候补，有人退出时按报名顺序递补。'
  },
  {
    id:'TRY-TABLE',clubId:'C11',name:'乒乓球发球小课堂',capacity:16,
    date:'2026-12-22',startTime:'18:00',endTime:'19:30',location:'永联文体馆乒乓球区',
    purpose:'从发球落点开始，和球友练习前三板。',
    plan:'自带球拍，两人共用一张球台。先练直线与斜线发球，再轮换接发球，最后打七分制练习赛。'
  },
  {
    id:'TRY-12',clubId:'C21',name:'合唱体验公开课',capacity:12,
    date:'2026-12-25',startTime:'18:30',endTime:'20:00',location:'永卓文体生活馆',
    purpose:'听听不同声部怎样合在一起，试唱一首完整的作品。',
    plan:'带一杯温水，按声部分组热声。老师先带唱旋律，再分组练习和声，最后全体合唱。初次参加无需识谱。'
  },
  {
    id:'TRY-SWIM',clubId:'C01',name:'冬日泳姿交流课',capacity:12,
    date:'2026-12-27',startTime:'14:00',endTime:'15:30',location:'永联文体馆游泳馆',
    purpose:'与泳友一起练习自由泳换气和划水节奏。',
    plan:'面向已有游泳基础的会员。请自备泳衣、泳帽和泳镜，在泳馆前台集合，按现场安排分组练习。'
  },
  {
    id:'TRY-RUN',clubId:'C05',name:'年末五公里慢跑',capacity:40,
    date:'2026-12-30',startTime:'07:00',endTime:'08:00',location:'永联文体馆门前集合',
    purpose:'用一次轻松的晨跑，为这一年的跑步记录收尾。',
    plan:'按配速分组，领跑员带队热身后出发。沿途可选择短程折返，结束后回到集合点拉伸、合影。'
  },
  {
    id:'TRY-ROPE',clubId:'C02',name:'趣味拔河体验赛',capacity:20,
    date:'2026-12-23',startTime:'18:00',endTime:'19:30',location:'永联文体馆室外广场',
    purpose:'和队友一起练习站位、握绳和节奏配合。',plan:'穿运动鞋到场，热身后分队体验。'
  },
  {
    id:'TRY-GATEBALL',clubId:'C08',name:'门球入门体验日',capacity:12,
    date:'2026-12-26',startTime:'09:00',endTime:'10:30',location:'永联门球场',
    purpose:'学习瞄准、击球和过门的基本技巧。',plan:'现场提供球杆，分组练习后进行趣味挑战。'
  },
  {
    id:'TRY-STREET',clubId:'C29',name:'零基础街舞公开课',capacity:16,
    date:'2026-12-28',startTime:'18:30',endTime:'20:00',location:'永联文体馆舞蹈室',
    purpose:'跟着音乐练一段简单的街舞组合。',plan:'穿舒适的运动服，跟随领舞分段练习。'
  },
  {
    id:'TRY-ORCHESTRA',clubId:'C28',name:'管弦乐新年赏听会',capacity:24,
    date:'2026-12-31',startTime:'18:30',endTime:'20:00',location:'永卓文体生活馆活动室',
    purpose:'认识不同乐器的音色，聆听新年曲目。',plan:'乐团分声部示范，合奏后和大家交流。'
  }
].map(e=>({...e,isSample:true,数据来源:'演示数据',status:'报名中',budget:0,actual:null,reference:'',note:'',lines:[],logs:[]}))

const cohorts=[
  ['TRY-12',5,11],['TRY-BADMINTON',16,13],['TRY-BASKETBALL',29,12],
  ['TRY-TABLE',41,7],['TRY-SWIM',48,9],['TRY-RUN',57,21]
]
// The original TRY-12 cohort is preserved on upgrade. Never overwrite a
// participant's registration or reinsert a cancelled interactive user.
function seedParticipants(run,all){
  // Seed once per database version. Sample participants can now cancel for themselves.
  if(!run("INSERT OR IGNORE INTO sample(kind,id,data) VALUES('demo_cohort','v1','{}')").changes)return
  const sampleRoster=all("SELECT data FROM sample WHERE kind='membership' ORDER BY rowid").map(row=>JSON.parse(row.data))
  for(const [oid,count] of [['TRY-TENNIS',7],['TRY-DANCE',6],['TRY-ART',5]]){
    const event=samples.find(e=>e.id===oid)
    const eligible=new Set(sampleRoster.filter(m=>m.club_id===event.clubId&&m.person_id>'M004'&&
      m.join_date<=event.date&&(!m.leave_date||m.leave_date>=event.date)).map(m=>m.person_id))
    for(const person of [...eligible].slice(0,count)){
      run('INSERT OR IGNORE INTO registrations(oid,person,status) VALUES(?,?,?)',oid,person,'已报名')
    }
  }
  for(const [oid,first,count] of cohorts){
    for(let i=first;i<first+count;i++){
      run('INSERT OR IGNORE INTO registrations(oid,person,status) VALUES(?,?,?)',oid,'M'+String(i).padStart(3,'0'),'已报名')
    }
  }
}

const published=order=>['报名中','待结算','结算待审','结算退回','已结算'].includes(order.status)
const publicFields=['id','name','date','status','clubId','clubName','capacity','purpose',
  'activityType','level','organizer','implementer','location','venueId','venueName','slot',
  'startTime','endDate','endTime','deadline','数据来源','publisher','publishedAt','isSample']
function publicEvent(e,role){
  const item=Object.fromEntries(publicFields.filter(k=>Object.hasOwn(e,k)).map(k=>[k,e[k]]))
  if(e.isSample)item.plan=e.plan
  if(e.status==='已结算'){
    for(const k of ['award','recap','participants','performers'])item[k]=e[k]
  }
  item.signups=e.signups.map(r=>r.id===role?r:{status:r.status})
  return item
}
// An event can be co-hosted. Any one active affiliation on its start date
// grants access. Some archived ledger rows only identify a month or year.
function belongs(s,role,event,roster){
  const rows=roster||require('./directory').roster(s).memberships
  const clubs=event.club_ids||[event.clubId]
  const day=event.date||event.start_date
  return rows.some(m=>m.person_id===role&&clubs.includes(m.club_id)&&
    (!day||((!m.join_date||m.join_date<=day)&&(!m.leave_date||m.leave_date>=day))))
}
// Older demos filled seats with consecutive member codes unrelated to the club.
// Separate a matching placeholder only when that person joins or signs up.
// Keep the seat and queue position, and never reassign a real signup or check-in.
function separateSampleSeat(s,person,clubId){
  if(!/^M\d{3}$/.test(person))return false
  const n=Number(person.slice(1))
  const group=cohorts.find(([,first,count])=>n>=first&&n<first+count)
  if(!group)return false
  const event=s.getOrder(group[0])
  if(event.clubId!==clubId||belongs(s,person,event))return false
  return !!s.run(`UPDATE registrations SET person='示例访客·'||person
    WHERE oid=? AND person=? AND trial=0 AND status='已报名'
    AND NOT EXISTS(SELECT 1 FROM attendance_mark WHERE kind='activity' AND target=? AND person=?)`,
    event.id,person,event.id,person).changes
}
const openForTrial=e=>e.status==='报名中'&&(e.isSample||e.allowTrial===true)
module.exports={samples,seedParticipants,published,publicEvent,belongs,openForTrial,separateSampleSeat}
