'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {openLedgerStore}=require('./fixtures/ledger-demo.cjs')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const reader=require('../publicity-reader')

const article={url:'https://example.org/news/1',title:'合唱迎春',media:'示例社区发布',platform:'网站',
  date:'2026-02-18',time:'09:30',id:'ACT003'}

function fixture(t){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T12:00:00+08:00'))
  const s=openLedgerStore()
  t.after(()=>s.db.close())
  // Existing unlinked rows allow offline fallback and duplicate detection without remote requests.
  Object.assign(s.seed.publicity[0],{id:'PUB001',url:'https://mp.weixin.qq.com/s/demo-001',source_row:2})
  Object.assign(s.seed.publicity[1],{id:'PUB002',url:'https://example.org:8443/demo-002',source_row:3})
  const invoke=(action,payload={},role='M004')=>perform(s,{role,action,...payload})
  const preview=payload=>invoke('publicity.preview',{url:article.url,...payload})
  const save=payload=>invoke('publicity.import',{...article,...payload}).record
  return {s,invoke,preview,save}
}

test('仅管理员可解析和导入，预览不写库，不回传全文，只匹配已完成活动',async t=>{
  const {s,invoke,preview}=fixture(t)
  let read=0
  t.mock.method(reader,'readArticle',async url=>{
    read++
    return reader.parseArticle('<meta property="og:title" content="合唱迎春"><meta name="source" content="示例社区发布">'+
      '<time datetime="2026-02-18T01:30:00Z"></time><article>示例社区新春团拜会成功举行。正文末尾标识</article>',url)
  })
  const pending=invoke('submit',{name:'合唱迎春',date:'2026-12-28',level:'省级',lines:[{category:'报名费',amount:900}]},'M002')
  const revision=s.revision()
  for(const role of ['M001','M002'])for(const action of ['publicity.preview','publicity.import']){
    assert.throws(()=>invoke(action,article,role),{status:403})
  }
  await assert.rejects(preview({url:'http://127.0.0.1/'}),{status:400})
  assert.equal(read,0)
  const result=await preview({})
  assert.equal(read,1)
  assert.equal(result.recommended,'ACT003')
  assert.equal(result.article.publishedAt,'2026-02-18 09:30')
  assert.equal(result.article.title,article.title)
  assert.equal(result.article.media,article.media)
  assert.ok(!JSON.stringify(result).includes('正文末尾标识'))
  assert.ok(!result.events.some(e=>[pending.id,'ACT004','TRY-12'].includes(e.id)))
  assert.equal(result.events.find(e=>e.id==='ACT003').level,'村级')
  assert.equal(s.revision(),revision)
  assert.equal(s.one('SELECT COUNT(*) n FROM achievements').n,0)
})

test('联合活动以服务端级别和俱乐部为准，成员回顾按活动可见范围同步，重复链接只导入一次',t=>{
  const {s,save}=fixture(t)
  const record=save({level:'国家级',club_ids:['C01'],text:'不应写入的正文'})
  assert.equal(record.level,'村级')
  assert.equal(record.publishedAt,'2026-02-18 09:30')
  assert.deepEqual(record.club_ids,['C17','C18','C19','C20','C21'])
  assert.equal(s.one('SELECT details FROM achievements').details.includes('不应写入的正文'),false)
  for(const role of ['M002','M001','M004']){
    assert.deepEqual(snapshot(s,role).publicity.filter(p=>p.activity_id===article.id),[record])
  }
  const outsider=snapshot(s,'M001','M026')
  assert.ok(!outsider.archives.some(a=>a.id===article.id))
  assert.ok(!outsider.publicity.some(p=>p.id===record.id))
  assert.throws(()=>save({url:article.url+'?utm_source=feed#read',id:'ACT005',title:'改标题'}),{status:409})
  assert.equal(snapshot(s,'M004').stats.publicity,51)
  assert.equal(snapshot(s,'M004').official.publicity,51)
})

test('公众号验证页回退到原宣传台账和粘贴正文，保留编号及年度计数，恢复演示还原原始数据',async t=>{
  const {s,preview,save}=fixture(t)
  const original=s.seed.publicity.find(r=>r.id==='PUB001')
  const url=original.url+'?scene=1#wechat_redirect'
  let reads=0
  t.mock.method(reader,'readArticle',async()=>{reads++;throw Object.assign(Error('微信验证'),{status:422})})
  const fallback=await preview({url})
  assert.ok(fallback.warning)
  assert.equal(fallback.sourceId,original.id)
  assert.equal(fallback.article.title,original.title)
  const parsed=await preview({url,text:'春日欢歌\n发布单位：示例社区报\n发布时间：2026-02-17 21:15\n示例社区新春团拜会顺利举办。'})
  assert.equal(reads,1)
  assert.equal(parsed.recommended,'ACT003')
  assert.equal(parsed.article.publishedAt,'2026-02-17 21:15')
  const linked=save({...parsed.article,url,time:'21:15'})
  assert.equal(linked.id,original.id)
  assert.equal(linked.source_row,original.source_row)
  assert.equal(original.activity_id,null)
  const data=snapshot(s,'M004')
  assert.equal(data.stats.publicity,50)
  assert.equal(data.official.publicity,50)
  assert.equal(data.publicity.filter(r=>r.id===original.id).length,1)
  await assert.rejects(preview({url:original.url}),{status:409})
  assert.equal(reads,1)
  const special=s.seed.publicity.find(r=>r.url&&new URL(r.url).port)
  assert.equal((await preview({url:special.url})).sourceId,special.id)
  assert.equal(reads,1)
  s.transaction(s.reset)
  assert.deepEqual(snapshot(s,'M004').publicity,s.seed.publicity)
})

test('活动结束签到即可关联，演示报道不进入仅台账；未发布、未结束、历史授课汇总均不可关联',t=>{
  const {s,invoke,save}=fixture(t)
  const {id}=invoke('submit',{name:'合唱大赛',date:'2026-12-24',level:'苏州市级',lines:[{category:'报名费',amount:1000}]},'M002')
  for(const key of [id,'ACT004',s.seed.teaching[0].id,'TRY-12','missing']){
    assert.throws(()=>save({id:key}),{status:409})
  }
  invoke('review',{id,approve:true})
  assert.throws(()=>save({id}),{status:409})
  invoke('end',{id},'M002')
  assert.throws(()=>save({id,official:true}),{status:409})
  const item=save({id})
  assert.equal(item.level,'苏州市级')
  assert.equal(item.数据来源,'演示数据')
  const data=snapshot(s,'M004')
  assert.equal(data.stats.publicity,51)
  assert.equal(data.official.publicity,50)
  assert.equal(snapshot(s,'M001').publicity[0].activity_id,id)
})

test('跨年报道按发布日期统计，旧活动可回看，补录台账可关联，拒绝非法元数据',async t=>{
  const {s,save,invoke,preview}=fixture(t)
  for(const input of [{media:''},{title:' '},{time:'25:00'},{date:'2026-02-29'},{url:'javascript:alert(1)'},{url:'http://127.0.0.1'}]){
    assert.throws(()=>save(input),{status:400})
  }
  const {id}=invoke('ledger.add',{clubIds:['C21'],date:'2025-05-15',name:'星空音乐会',level:'省级'})
  const candidate=await preview({text:'星空音乐会\n发布时间：2025-05-16\n发布单位：示例社区发布\n合唱团表演',official:true})
  assert.equal(candidate.recommended,id)
  const record=save({id,date:'2025-05-16',time:''})
  assert.equal(record.publishedAt,undefined)
  assert.equal(snapshot(s,'M004').stats.publicity,50)
  assert.equal(snapshot(s,'M004').otherYearPublicity[0].id,record.id)
  // M001 originally joined after this activity, so the existing archive rule still applies.
  assert.ok(!snapshot(s,'M001').publicity.some(e=>e.id===record.id))
  s.memberships.find(m=>m.person_id==='M001'&&m.club_id==='C21').join_date='2025-01-01'
  for(const role of ['M001','M002']){
    const data=snapshot(s,role)
    assert.ok(data.archives.some(e=>e.id===id))
    assert.ok(data.publicity.some(e=>e.id===record.id))
  }
})
