'use strict'
const http=require('node:http')
const https=require('node:https')
const dns=require('node:dns')
const {BlockList,isIP}=require('node:net')
const {promisify}=require('node:util')
const zlib=require('node:zlib')

function issue(message,status=400){
  return Object.assign(new Error(message),{status})
}

// Only request publicly routable addresses, including on each redirect.
const reserved=new BlockList()
for(const [ip,prefix] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],
  ['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],
  ['203.0.113.0',24],['224.0.0.0',3]
])reserved.addSubnet(ip,prefix)
for(const [ip,prefix] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]]){
  reserved.addSubnet(ip,prefix,'ipv6')
}
function publicAddress(ip){
  if(isIP(ip)===4)return !reserved.check(ip)
  // Limit IPv6 to global unicast 2000::/3, excluding transition and special ranges.
  return isIP(ip)===6&&/^[23][a-f0-9]{3}:/i.test(ip)&&!reserved.check(ip,'ipv6')
}
const forbidden=()=>issue('只能导入公开网站的报道链接')
function validateUrl(value){
  const raw=typeof value==='string'?value.trim():''
  const url=raw.length<=2048&&URL.parse(raw)
  if(!url||url.href.length>2048||!/^https?:\/\/[^\s\\/@]+(?:[/?#][^\s\\]*)?$/i.test(raw)||url.username||url.password||url.port){
    throw issue('请填写完整的公开报道链接，仅支持使用默认端口的 http 或 https 地址')
  }
  const host=url.hostname.replace(/^\[|\]$|\.$/g,'')
  if(isIP(host)){
    if(!publicAddress(host))throw forbidden()
  }else if(!host.includes('.')||/(?:^|\.)(localhost|local|localdomain|internal|lan|home|arpa)$/i.test(host)){
    throw forbidden()
  }
  return url.href
}

// The local proxy synthesizes 198.18.0.0/15 for these two publishers. Only allow
// DNS answers for their exact TLS-verified hostnames, never literal proxy IPs.
const proxySites=new Set(['mp.weixin.qq.com','tyfw.jschina.com.cn'])
function lookup(host,secure,callback){
  const viaProxy=secure&&proxySites.has(host)
  dns.lookup(host,{all:true,order:'ipv4first'},(err,records)=>{
    if(err)return callback(err)
    const safe=ip=>publicAddress(ip)||viaProxy&&isIP(ip)===4&&/^198\.(?:18|19)\./.test(ip)
    if(!records?.length||records.some(r=>!safe(r.address)))return callback(forbidden())
    // Connect to this checked DNS result without resolving the hostname again.
    callback(null,records[0].address,records[0].family)
  })
}

const maxBytes=3*1024*1024
const tooLarge=()=>issue('报道页面超过 3 MB，请粘贴文章正文',413)
async function decode(response,type){
  const chunks=[]
  let length=0
  for await(const chunk of response){
    length+=chunk.length
    if(length>maxBytes)throw tooLarge()
    chunks.push(chunk)
  }
  let bytes=Buffer.concat(chunks)
  const encoding=response.headers['content-encoding']?.toLowerCase()
  if(encoding&&encoding!=='identity'){
    const decompress=new Map([['gzip',zlib.gunzip],['deflate',zlib.inflate],['br',zlib.brotliDecompress]]).get(encoding)
    if(!decompress)throw issue('无法读取该网页的压缩格式，请粘贴文章正文',422)
    bytes=await promisify(decompress)(bytes,{maxOutputLength:maxBytes})
  }
  const declared=/charset\s*=\s*['"]?([\w-]+)/i.exec(type+' '+bytes.subarray(0,4096).toString('latin1'))?.[1]
  for(const charset of new Set([declared,'utf-8','gb18030'].filter(Boolean))){
    try{return new TextDecoder(charset,{fatal:true}).decode(bytes)}catch{}
  }
  throw issue('无法识别网页编码，请粘贴文章正文',422)
}

async function readArticle(value){
  const signal=AbortSignal.timeout(10000)
  try{
    let url=new URL(validateUrl(value))
    for(let hop=0;hop<=3;hop++){
      if(url.hostname==='mp.weixin.qq.com'&&/^\/mp\/wappoc_appmsgcaptcha(?:\/|$)/.test(url.pathname)){
        throw issue('公众号要求验证，请粘贴文章正文',422)
      }
      const secure=url.protocol==='https:'
      const transport=secure?https:http
      const response=await new Promise((resolve,reject)=>{
        transport.get(url,{signal,agent:false,autoSelectFamily:false,rejectUnauthorized:true,
          lookup:(host,_,done)=>lookup(host,secure,done),headers:{
          Accept:'text/html,application/xhtml+xml,text/plain','Accept-Encoding':'gzip, deflate, br',
          'Accept-Language':'zh-CN,zh;q=0.9','User-Agent':'YonglianClub/1.0 (article preview)'
        }},resolve).on('error',reject)
      })
      try{
        const {statusCode,headers}=response
        if([301,302,303,307,308].includes(statusCode)&&headers.location){
          url=new URL(validateUrl(new URL(headers.location,url).href))
          continue
        }
        if(statusCode!==200)throw issue('网站未返回可读取的报道，请粘贴文章正文',422)
        const type=(headers['content-type']||'text/html').toLowerCase()
        if(!/^(text\/(?:html|plain)|application\/xhtml\+xml)(?:;|$)/.test(type))throw issue('该链接不是可读取的文章页面',422)
        if(Number(headers['content-length'])>maxBytes)throw tooLarge()
        const html=await decode(response,type)
        return type.startsWith('text/plain')?parsePasted(html,url.href):parseArticle(html,url.href)
      }finally{response.destroy()}
    }
    throw issue('链接跳转次数过多，请使用报道原文链接',422)
  }catch(err){
    if(err.status)throw err
    if(err.code==='ERR_BUFFER_TOO_LARGE')throw tooLarge()
    if(signal.aborted)throw issue('读取报道超时，请重试或粘贴文章正文',504)
    throw issue('无法读取报道链接，请核对网址或粘贴文章正文',502)
  }
}

const entities={nbsp:' ',amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',ldquo:'“',rdquo:'”',middot:'·',mdash:'—',hellip:'…'}
function plain(value){
  return String(value??'').replace(/&(#[xX][a-fA-F0-9]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/g,(raw,k)=>{
    if(!k.startsWith('#'))return Object.hasOwn(entities,k)?entities[k]:raw
    const n=Number(k.slice(1).replace(/^x/i,'0x'))
    return n>0&&n<=0x10ffff?String.fromCodePoint(n):''
  }).replace(/[\u0000-\u0008\u000b-\u001f\u200b-\u200f\ufeff]/g,'').replace(/[ \t\u00a0]+/g,' ').trim()
}

const datePattern=/((?:19|20)\d\d)[-./年]\s?(\d\d?)[-./月]\s?(\d\d?)日?(?:[T\s]{0,3}(\d\d?)[:：时](\d\d?)(?::\d\d(?:\.\d+)?)?\s?(Z|[+-]\d\d:?\d\d)?)?/i
function published(value){
  const raw=String(value||'').trim()
  let ms
  if(/^\d{10}(?:\d{3})?$/.test(raw))ms=Number(raw)*(raw.length===10?1000:1)
  else{
    const m=datePattern.exec(raw)
    if(!m)return null
    const [,year,month,day,hour,minute,zone]=m
    const date=[year,month.padStart(2,'0'),day.padStart(2,'0')].join('-')
    const parsed=Date.parse(date)
    if(!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,10)!==date)return null
    if(hour===undefined)return {date}
    if(+hour>23||+minute>59)return null
    ms=Date.parse(date+'T'+hour.padStart(2,'0')+':'+minute.padStart(2,'0')+(zone||'+08:00'))
  }
  if(!Number.isFinite(ms))return null
  const publishedAt=new Date(ms+8*3600000).toISOString().slice(0,16).replace('T',' ')
  return {date:publishedAt.slice(0,10),publishedAt}
}

function platform(url){
  const host=URL.parse(url)?.hostname||''
  if(host==='mp.weixin.qq.com')return '公众号'
  if(/(^|\.)(xiaohongshu\.com|xhslink\.com)$/.test(host))return '小红书'
  return '网站'
}

const publisherLabel=/(?:^|\s)(?:发布单位|发布机构|发布部门|发布媒体|信息来源|文章来源|新闻来源|稿件来源|来源|公众号|媒体名称|媒体)\s*[:：]\s*(.+)/
const timeLabel=/(?:^|\s)(?:发布时间|发布日期|发表时间|刊发时间|时间|日期)\s*[:：]/
function byline(value){
  const line=plain(value)
  const name=publisherLabel.exec(line)?.[1]||line
  return name.split(/\s+(?:时间|发布时间|发布日期|作者|编辑|责编|点击量|阅读量|浏览量|字号)\s*[:：]|[|｜]/)[0].trim()
}
function parsePasted(text,url){
  const lines=String(text||'').split(/[\r\n]+/).map(plain).filter(Boolean)
  const platformName=platform(url)
  const header=lines.slice(0,8)
  const isDate=(s,i)=>{
    const match=datePattern.exec(s)
    if(!match)return false
    const rest=s.slice(match.index+match[0].length).trim()
    if(rest&&!publisherLabel.test(rest)&&!(platformName==='公众号'&&rest.length<=8&&/^[\u4e00-\u9fff]+$/.test(rest)))return false
    return match.index===0||platformName==='公众号'&&i>0&&i<4&&match.index<50
  }
  const titleLine=header.find(s=>/^(?:报道)?标题\s*[:：]/.test(s))||
    header.find((s,i)=>!publisherLabel.test(s)&&!timeLabel.test(s)&&!isDate(s,i))||''
  const title=titleLine.replace(/^(?:报道)?标题\s*[:：]\s*/,'')
  const dateLine=header.find(s=>timeLabel.test(s))||header.find(isDate)
  const source=[...header,...lines.slice(-4)].find(s=>publisherLabel.test(s))
  let media=byline(source)
  if(!media&&platformName==='公众号'&&dateLine){
    const pre=dateLine.split(datePattern)[0].trim()
    const prev=lines[lines.indexOf(dateLine)-1]
    const name=pre&&!timeLabel.test(pre)?pre:prev
    if(name&&name!==titleLine&&name.length<=50)media=name.split(/\s+/).at(-1)
  }
  return {title,media,platform:platformName,date:'',...published(dateLine),text:lines.join('\n').slice(0,80000)}
}

function attributes(raw){
  const attrs=Object.create(null)
  for(const m of raw.matchAll(/(?:^|\s)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)){
    attrs[m[1].toLowerCase()]=m[2]??m[3]??m[4]
  }
  return attrs
}

// Read structured metadata or literal WeChat fields only; scripts never run.
function scriptInfo(type,source,wx,info){
  if(type==='application/ld+json'){
    try{
      const json=JSON.parse(source)
      const article=[json].flat().flatMap(item=>item?.['@graph']||item).find(item=>
        /article|blogposting|reportage/i.test(item?.['@type'])||typeof item?.headline==='string')
      if(article){
        info.title=article.headline||article.name
        info.date=article.datePublished
        info.media=article.publisher?.name||article.publisher?.[0]?.name||
          (typeof article.publisher==='string'?article.publisher:article.sourceOrganization?.name)
        info.body=typeof article.articleBody==='string'?article.articleBody:article.description
      }
    }catch{}
  }else if(wx){
    for(const m of source.matchAll(/\b(msg_title|nickname|publish_time|create_time|ct)\b["']?\s*[:=]\s*(?:"([^"\r\n]{1,300})"|'([^'\r\n]{1,300})'|(\d{10,13}))/g)){
      info[m[1]]??=(m[2]||m[3]||m[4]).replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4}))/gi,(_,a,b)=>String.fromCharCode(parseInt(a||b,16)))
    }
  }
}

// Collect named regions without loading images, rendering markup or running page code.
function extract(html,wx){
  const meta=Object.create(null),fields={},info={},visible=[],open=new Map()
  let offset=0
  const tags=/<!--|<(\/?)([a-z][\w:-]*)(?=[\s/>])([^<>]*)>/gi
  const push=s=>{if(s)visible.push(s)}
  for(let m;(m=tags.exec(html));){
    push(html.slice(offset,m.index))
    offset=tags.lastIndex
    if(m[0]==='<!--'){
      const end=html.indexOf('-->',offset)
      offset=tags.lastIndex=end<0?html.length:end+3
      continue
    }
    const tag=m[2].toLowerCase()
    if(!m[1]&&/^(script|style|noscript|svg|nav|footer|iframe|template)$/.test(tag)){
      const end=new RegExp('</'+tag+'\\s*>','ig')
      end.lastIndex=offset
      const close=end.exec(html)
      if(tag==='script')scriptInfo(attributes(m[3]).type,html.slice(offset,close?.index),wx,info)
      offset=tags.lastIndex=close?end.lastIndex:html.length
      continue
    }
    if(/^(br|p|div|section|article|h[1-6]|li|time|main|title|tr)$/.test(tag))push('\n')
    for(const [key,region] of open){
      if(region.tag!==tag)continue
      region.depth+=m[1]?-1:1
      if(!region.depth){
        fields[key]=plain(visible.slice(region.start).join(''))
        open.delete(key)
      }
    }
    if(m[1])continue
    const a=attributes(m[3])
    if(tag==='meta'){
      const key=(a.property||a.name||a.itemprop||'').toLowerCase()
      if(key&&a.content)meta[key]=plain(a.content)
      continue
    }
    const marker=[a.id,a.class,a.itemprop].join(' ').toLowerCase()
    if(tag==='time'&&a.datetime)fields.datetime??=a.datetime
    let key
    if(/\b(js_content|rich_media_content|article[-_]?(body|content)|news[-_]?content|trs_editor|ucap-content)\b/.test(marker))key='content'
    else if(/\b(js_name|account_nickname|article[-_]?source|source|publisher)\b/.test(marker))key='media'
    else if(/\b(publish[-_]?time|datepublished|pubdate|pub_time|article[-_]?time)\b/.test(marker))key='date'
    else if(a.id==='title'||/\b(activity-name|rich_media_title|article[-_]?title|headline)\b/.test(marker))key='headline'
    else if(/^(title|h1|time|article|main|body)$/.test(tag))key=tag
    if(key&&!fields[key]&&!open.has(key))open.set(key,{tag,depth:1,start:visible.length})
  }
  push(html.slice(offset))
  return {meta,fields,info,text:plain(visible.join(''))}
}

function parseArticle(html,url){
  const wx=platform(url)==='公众号'
  const {meta,fields:f,info:s,text}=extract(html,wx)
  const title=plain(f.headline||meta['og:title']||meta.articletitle||s.title||s.msg_title||f.h1||
    meta['twitter:title']||meta.title||f.title).replace(/\s*\n\s*/g,' ')
  if(/^(?:环境异常|微信公众平台验证|验证中心|访问验证|安全验证|访问受限|页面不存在|just a moment|access denied|captcha)/i.test(title)||
    /环境异常[\s\S]{0,60}完成验证|内容已被(?:发布者|作者)删除|内容因违规无法查看|请在微信客户端打开链接|请完成安全验证/.test(text.slice(0,500))){
    throw issue('该报道需要验证或已失效，请粘贴文章正文',422)
  }
  const header=parsePasted((f.body||text).slice(0,1500),url)
  const when=[meta['article:published_time'],meta['og:published_time'],meta.datepublished,meta.pubdate,meta.publishdate,meta.publishtime,meta.publish_time,
    meta['release-date'],meta['og:release_date'],s.date,f.datetime,f.date,s.ct,s.create_time,s.publish_time,f.time,meta.date]
    .map(published).find(Boolean)||published(header.publishedAt||header.date)
  // A syndicated story can credit a different source from the publishing site.
  const site=meta.copyright&&f.title?.endsWith(meta.copyright)?meta.copyright:''
  const media=byline([s.nickname,wx&&f.media,wx&&meta.author,meta['article:publisher'],meta.publisher,s.media,
    meta.sitename,meta['og:site_name'],site,f.media,meta.contentsource,meta.source,header.media,meta.author,meta['article:author']].find(value=>
    typeof value==='string'&&value&&!/^(https?:\/\/|微信公众平台$)/i.test(value)))
  const body=plain(f.content||f.article||s.body||f.main||f.body||meta['og:description']||meta.description||(text===title?'':text))
  if(!body&&!title)throw issue('没有找到可读取的报道，请粘贴文章正文',422)
  return {title,media,platform:platform(url),date:'',...when,text:body.slice(0,80000)}
}

module.exports={validateUrl,parseArticle,parsePasted,readArticle}
