'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {yearReview,recap}=require('../public/member.js')
const {leaderReview,leaderRecap}=require('../public/leader-review.js')

function fixture(t,role,publicity){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-17T09:00:00+08:00'))
  const store=openStore(':memory:')
  t.after(()=>store.db.close())
  const data=snapshot(store,role)
  const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
  return {role,data:{...data,publicity},esc,money:n=>n/100}
}

for(const [role,list,detail] of [['M001',yearReview,recap],['M002',leaderReview,leaderRecap]]){
  test(role+' 的联合活动回顾展示最新报道和篇数，详情逐篇展示发布信息和原文链接',t=>{
    const ctx=fixture(t,role,[
      {activity_id:'ACT003',title:'演出回顾',date:'2026-02-17',media:'村报'},
      {activity_id:'ACT005',title:'其他活动的报道'},
      {activity_id:'ACT003',title:'团拜会<现场>',date:'2026-02-17',publishedAt:'2026-02-17 21:05',
        media:'魅力永联',platform:'公众号',level:'村级',url:'https://example.org/news?id=1&lang=zh'},
      {activity_id:null,title:'未关联的报道'}
    ])
    const page=list(ctx,{})
    const card=page.match(/<button class="mc-recap" data-go="recap" data-id="ACT003">[\s\S]*?<\/button>/)[0]
    assert.match(card,/报道 2 篇[\s\S]*团拜会&lt;现场>/)
    assert.doesNotMatch(card,/演出回顾|<a\b/)
    const html=detail(ctx,'ACT003')
    assert.match(html,/相关报道[\s\S]*团拜会&lt;现场>[\s\S]*魅力永联 · 公众号 · 村级[\s\S]*2026-02-17 21:05[\s\S]*演出回顾/)
    assert.match(html,/href="https:\/\/example.org\/news\?id=1&amp;lang=zh" target="_blank" rel="noopener noreferrer"/)
    assert.equal((html.match(/<a\b/g)||[]).length,1)
    assert.doesNotMatch(page+html+detail(ctx,'ACT005'),/其他活动的报道|未关联的报道|<现场>/)
  })
}

test('旧报道可展示标题，危险地址、格式错误的链接与含登录信息的地址不可点击',t=>{
  const urls=['javascript:alert(1)','data:text/html,x','//example.org','http://[','https://user:pass@example.org/']
  const ctx=fixture(t,'M001',urls.map(url=>({activity_id:'ACT003',url,title:'报道标题',media:'<测试单位>'})))
  const html=recap(ctx,'ACT003')
  assert.equal((html.match(/报道标题/g)||[]).length,urls.length)
  assert.doesNotMatch(html,/<a\b|<测试单位>/)
  assert.doesNotMatch(recap(ctx,'ACT001'),/相关报道/)
})

test('负责人按活动所属年份回顾跨年报道',t=>{
  const ctx=fixture(t,'M002',[{activity_id:'ACT-DEMO-001',date:'2026-01-02',title:'合唱年终特辑'}])
  assert.match(leaderReview(ctx,{mode:'2025'}),/合唱年终特辑/)
  assert.doesNotMatch(leaderReview(ctx,{mode:'2026'}),/合唱年终特辑/)
  assert.match(leaderRecap(ctx,'ACT-DEMO-001'),/合唱年终特辑[\s\S]*2026-01-02/)
})
