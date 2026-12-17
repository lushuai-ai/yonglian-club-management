'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const https=require('node:https')
const dns=require('node:dns')
const {Readable}=require('node:stream')
const {gzipSync}=require('node:zlib')
const {readArticle,validateUrl,parseArticle,parsePasted}=require('../publicity-reader')

const news='https://news.example.org/sports'
const wechat='https://mp.weixin.qq.com/s/story'

test('公众号提取标题、账号、正文和北京时间，不执行脚本，不混入广告、注释和导航',()=>{
  const html='<meta property="og:title" content="原标题"><body><h1 id="activity-name">“曼巴特”杯 &amp; 拔河</h1>'+
    '<a id="js_name">魅力永联</a><em id="publish_time"></em><script>var ct="1767283200"; throw Error("脚本不可运行")</script>'+
    '<div id="js_content"><div>张家港市<span>全民</span>拔河比赛</div><!--未显示--><p>收获&#50;金。</p></div>'+
    '<footer>广告</footer><nav>导航</nav></body>'
  const item=parseArticle(html,wechat)
  assert.equal(item.title,'“曼巴特”杯 & 拔河')
  assert.equal(item.media,'魅力永联')
  assert.equal(item.platform,'公众号')
  assert.equal(item.publishedAt,'2026-01-02 00:00')
  assert.equal(item.date,'2026-01-02')
  assert.equal(item.text.replace(/\s/g,''),'张家港市全民拔河比赛收获2金。')
  const scripted=parseArticle('<script>var nickname="村报";var msg_title="赛讯";var publish_time="2026-01-05 10:58";</script><p>拔河比赛</p>',wechat)
  assert.equal(scripted.title,'赛讯')
  assert.equal(scripted.media,'村报')
  assert.equal(scripted.publishedAt,'2026-01-05 10:58')
  assert.throws(()=>parseArticle('<h2>环境异常</h2><p>当前环境异常，完成验证后即可继续访问。</p>',wechat),{status:422})
})

test('提取普通网站的结构化数据、元数据和来源标注，日期缺失不虚构时间',()=>{
  const story=parseArticle('<script type="application/ld+json">'+JSON.stringify({'@graph':[{
    '@type':'NewsArticle',headline:'会操展示',publisher:{name:'发布中心'},datePublished:'2026-02-02T16:09:00Z',articleBody:'合唱俱乐部参加活动'
  }]})+'</script>',news)
  assert.deepEqual(story,{platform:'网站',title:'会操展示',date:'2026-02-03',publishedAt:'2026-02-03 00:09',
    media:'发布中心',text:'合唱俱乐部参加活动'})
  const item=parseArticle('<meta NAME=ArticleTitle content="交流 &amp; 表演"><meta content="永联发布" name="ContentSource">'+
    '<meta name="PubDate" content="2026-02-05"><article>现场报道</article>',news)
  assert.equal(item.title,'交流 & 表演')
  assert.equal(item.date,'2026-02-05')
  assert.equal(item.media,'永联发布')
  assert.equal(item.publishedAt,undefined)
  const basic=parseArticle('<h1>城市联赛</h1><div>来源：新闻中心 编辑：李某</div><article>赛事于2026年5月1日揭幕。</article>',news)
  assert.equal(basic.title,'城市联赛')
  assert.equal(basic.media,'新闻中心')
  assert.equal(basic.date,'')
  const syndicated=parseArticle('<title>群众体育_地方新闻网</title><div id="title">群众体育</div>'+
    '<meta name="copyright" content="地方新闻网"><meta name="source" content="通讯社">',news)
  assert.equal(syndicated.media,'地方新闻网')
  assert.equal(syndicated.title,'群众体育')
  assert.equal(parseArticle('<h1>比赛纪实</h1><p>2026年4月1日，举办春季联赛。</p>',news).date,'')
  assert.throws(()=>parseArticle('<title>微信公众平台</title><body>环境异常，请完成验证</body>',wechat),{status:422})
  assert.throws(()=>parseArticle('<script>window.data=0</script>',news),{status:422})
})

test('受限平台可改用粘贴原文解析标题、发布单位和发布时间',()=>{
  const story=parsePasted('标题：比赛纪实\r\n发布单位：市体育局\r\n发布时间：2026年4月9日 9:05\r\n活动正文',news)
  assert.equal(story.title,'比赛纪实')
  assert.equal(story.media,'市体育局')
  assert.equal(story.publishedAt,'2026-04-09 09:05')
  assert.match(story.text,/活动正文/)
  const raw=parsePasted('迎新春团拜会\n原创 张某 魅力永联 2026年2月18日 20:32 江苏\n合唱团演出',wechat)
  assert.equal(raw.media,'魅力永联')
  assert.equal(raw.date,'2026-02-18')
  assert.equal(parsePasted('活动纪实\n发布时间：2026年2月30日',news).date,'')
})

test('公开链接拒绝非网页地址、账号口令、特殊端口、保留和内网地址',()=>{
  for(const u of ['data:text/plain,foo','file:///x','http://news.example.org:8080','https://me:pw@news.example.org',
    'http://localhost/','https://team.lan','http://127.1','http://0177.0.0.1','http://10.8.0.1','https://192.168.0.1',
    'http://172.20.0.1','http://[::1]','http://[::ffff:127.0.0.1]','http://[fc00::1]','http://[2002:7f00:0001::1]',
    'http://169.254.169.254','https://100.64.0.1','https://198.18.0.51','https://198.19.2.33']){
    assert.throws(()=>validateUrl(u),{status:400},u)
  }
  assert.equal(validateUrl(' https://NEWS.example.org:443/sports '),news)
})

function mockWeb(t,responses,records=[{address:'1.1.1.1',family:4}]){
  const hosts=[]
  t.mock.method(dns,'lookup',(host,options,done)=>done(null,records))
  const request=(url,options,receive)=>{
    hosts.push(url.hostname)
    assert.equal(options.agent,false)
    assert.equal(options.autoSelectFamily,false)
    if(url.protocol==='https:')assert.equal(options.rejectUnauthorized,true)
    options.lookup(url.hostname,{},(err,address)=>{
      if(err)throw err
      assert.equal(address,records[0].address)
      const {statusCode=200,headers={},body=''}=responses.shift()
      receive(Object.assign(Readable.from([Buffer.from(body)]),{statusCode,headers}))
    })
    return {on(){}}
  }
  t.mock.method(https,'get',request)
  t.mock.method(http,'get',request)
  return hosts
}

test('仅指定 HTTPS 发布站点可使用代理 DNS，跳转重查且不请求验证码页',async t=>{
  const records=[{address:'198.18.0.51',family:4}]
  const hosts=mockWeb(t,[
    {statusCode:302,headers:{location:'/mp/wappoc_appmsgcaptcha?from=article'}},
    {body:'<h1>体育报道</h1><article>赛事现场</article>'},
    {statusCode:302,headers:{location:'https://other.weixin.qq.com/news'}}
  ],records)
  await assert.rejects(readArticle(wechat),{status:422,message:/验证.*粘贴/})
  assert.deepEqual(hosts,['mp.weixin.qq.com'])
  records[0].address='198.19.1.178'
  assert.equal((await readArticle('https://tyfw.jschina.com.cn/news')).title,'体育报道')
  await assert.rejects(readArticle(wechat),{status:400})
  assert.equal(hosts.at(-1),'other.weixin.qq.com')
  for(const url of [news,'http://mp.weixin.qq.com/s/news','https://mp.weixin.qq.com.example.org/s/1']){
    await assert.rejects(readArticle(url),{status:400})
  }
  records[0].address='10.0.0.1'
  await assert.rejects(readArticle(wechat),{status:400})
})

test('对跳转目标重新验证，拒绝混入私网地址的 DNS 结果',async t=>{
  const records=[{address:'1.1.1.1',family:4}]
  const hosts=mockWeb(t,[{statusCode:302,headers:{location:'https://127.0.0.1/test'}}],records)
  await assert.rejects(readArticle(news),{status:400})
  assert.deepEqual(hosts,['news.example.org'])
  records.push({address:'fd00::1',family:6})
  await assert.rejects(readArticle(news),{status:400})
})

test('读取相对跳转后的压缩 GBK 报道，限制类型和压缩前后大小',async t=>{
  const html=Buffer.concat([Buffer.from('<h1>'),Buffer.from('tv6horvutq/Ksbzk','base64'),Buffer.from('</h1>')])
  const hosts=mockWeb(t,[
    {statusCode:301,headers:{location:'/story'}},
    {headers:{'content-type':'text/html; charset=gbk','content-encoding':'gzip'},body:gzipSync(html)},
    {headers:{'content-type':'image/jpeg'}},
    {headers:{'content-length':'4194304'}},
    {headers:{'content-encoding':'gzip'},body:gzipSync(Buffer.alloc(4194304))}
  ])
  assert.equal((await readArticle(news)).title,'二、活动时间')
  assert.equal(hosts.length,2)
  await assert.rejects(readArticle(news),{status:422})
  await assert.rejects(readArticle(news),{status:413})
  await assert.rejects(readArticle(news),{status:413})
})
