'use strict'

const test=require('node:test')
const assert=require('node:assert/strict')
const {matchActivities}=require('../publicity-match')

const competition={id:'ACT005',name:'“曼巴特”杯2026张家港市全民拔河比赛',clubs:['拔河俱乐部'],
  date:'2026-04-04',endDate:'2026-04-05',organizer:'张家港市体育总会\n张家港市拔河协会'}
const gala={id:'ACT003',name:'“春秋问花村，诗经润江南”2026年永联村新春团拜会',
  date:'2026-02-17',clubs:['舞蹈俱乐部','合唱俱乐部']}
const concert={id:'show',name:'合唱交流展演',clubs:['合唱俱乐部'],date:'2026-09-18',location:'永卓文体生活馆'}
const events=[competition,gala,concert]

test('标题无活动名时可由报道正文匹配，兼容标点、修饰词与主办方',()=>{
  const article={title:'2金2银！',date:'2026-04-07',
    text:'4月4日至5日，由张家港市拔河协会主办的「曼巴特」杯2026年张家港市全民健身拔河比赛圆满结束。'}
  const [first]=matchActivities(article,events)
  assert.equal(first.id,competition.id)
  assert.ok(first.score>=75&&first.score<=100)
  assert.match(first.reason,/主办方/)
  const [withoutSponsor]=matchActivities({title:'2000余人见证张家港市全民拔河比赛',date:article.date},events)
  assert.equal(withoutSponsor.id,competition.id)
  assert.ok(withoutSponsor.score>=75)
  const [weak]=matchActivities({title:'2金2银！永联永卓获市拔河比赛冠亚军',date:article.date},events)
  assert.equal(weak.id,competition.id)
  assert.ok(weak.score<75)
})

test('团拜会名称顺序变化仍可定位联合活动，跨月台账识别日期范围',()=>{
  const [short]=matchActivities({title:'排练热火朝天！永联各俱乐部精心筹备团拜会',date:'2026-01-05'},events)
  assert.equal(short.id,'ACT003')
  assert.ok(short.score<75)
  assert.match(short.reason,/团拜会/)
  const [hit]=matchActivities({title:'春秋问花村 诗经润江南｜永联村2026新春团拜会圆满落幕',date:'2026-02-17'},events)
  assert.equal(hit.id,gala.id)
  assert.ok(hit.score>=75)
  const tennis={id:'ACT001',name:'关于开展2026年网球俱乐部会员技能提升培训活动',clubs:['网球俱乐部'],dateRaw:'2026年1月-2月'}
  const [course]=matchActivities({date:'2026-02-28',text:'网球俱乐部会员技能提升培训结业'},[tennis])
  assert.ok(course.score>=75)
  assert.match(course.reason,/日期/)
})

test('同名场次按报道年份、正文中的日期与场地核对，保留需人工判断的并列候选',()=>{
  const earlier={...concert,id:'prior',date:'2025-09-18'}
  const [hit,...others]=matchActivities({title:'2026年合唱交流展演',text:'相约永卓文体生活馆'},[earlier,concert])
  assert.equal(hit.id,concert.id)
  assert.match(hit.reason,/地点/)
  assert.deepEqual(others,[])
  const [historical]=matchActivities({title:'精彩回眸',date:'2026-05-01',text:'2025年9月18日，合唱交流展演在我村举办。'},[concert,earlier])
  assert.equal(historical.id,earlier.id)
  assert.match(historical.reason,/正文含活动日期/)
  const sameNames=Array.from({length:10},(_,i)=>({...concert,id:'show'+i}))
  const ranked=matchActivities({title:'合唱交流展演'},sameNames)
  assert.equal(ranked.length,5)
  assert.equal(ranked[0].score,ranked[1].score)
})

test('日期、俱乐部名称、地点、发布单位或常见宣传词不足以认定活动',()=>{
  for(const article of [
    {title:'永联文体俱乐部开展会员活动',text:'全民健身比赛',date:'2026-04-04'},
    {title:'拔河俱乐部招募新会员',date:'2026-04-06'},
    {text:'永卓文体生活馆调整开放时间',date:concert.date,media:concert.name},
    {text:'张家港市拔河协会召开第二次会员代表大会',date:'2026-04-30'},
    {}
  ])assert.deepEqual(matchActivities(article,events),[])
})
