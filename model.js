'use strict'
// Connections live for the lifetime of this service instance. Keys never enter SQLite or /api/state.
const connections=new WeakMap()
function error(message){throw Object.assign(new Error(message),{status:400})}
function endpoint(value){
  const url=URL.parse(String(value||''))
  if(!url||url.username||url.password||url.hash||url.search ||
    !(url.protocol==='https:' || url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))error('请使用完整的 HTTPS 接口地址或本机 HTTP 地址，不要在地址中填入密钥或查询参数')
  return url.href
}
function settings(store,type='text'){
  const record=connections.get(store)
  if(record&&Object.hasOwn(record,type))return record[type]
  const base=type==='text'?'YL_MODEL_':'YL_IMAGE_'
  const url=process.env[base+'URL'],name=process.env[base+'NAME'],key=process.env[base+'KEY']
  if(!url||!name)return null
  try{return {url:endpoint(url),name,key,env:true}}catch{return null}
}
function info(store){
  return Object.fromEntries(['text','image'].map(type=>{
    const config=settings(store,type)
    return [type,config?{url:config.url,name:config.name,env:!!config.env,hasKey:!!config.key,verified:!!config.verified}:{name:'',url:''}]
  }))
}
async function call(config,body,timeout=18000){
  const response=await fetch(config.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),
    headers:{'Content-Type':'application/json',...(config.key?{Authorization:'Bearer '+config.key}:{})},
    body:JSON.stringify({model:config.name,...body})})
  if(!response.ok)error('接口返回 HTTP '+response.status+'，请检查授权、模型名称和额度')
  return response.json()
}
async function configure(s,input){
  const {action,type}=input
  if(action==='model.status')return info(s)
  if(!['text','image'].includes(type))error('请选择模型用途')
  const configs=connections.get(s)||{}
  if(action==='model.test'){
    if(type!=='text')error('图片模型请通过海报预览验证')
    const existing=settings(s,type)
    if(!existing)error('请先配置接口')
    try{
      const response=await call(existing,{messages:[{role:'user',content:'只返回 JSON 对象 {"ready":true}'}],max_tokens:120},10000)
      const reply=response.choices?.[0]?.message?.content
      if(!reply || JSON.parse(reply).ready!==true)error('测试响应不符合 JSON 格式，请核对模型或接口类型')
      if(!existing.env)existing.verified=true
      return {ok:true}
    }catch(e){
      if(e.status===400&&e.name==='Error')throw e
      error(e.name==='TimeoutError'?'测试超时，请检查服务状态':'未能验证模型的 JSON 回复，请检查地址、网络及兼容性')
    }
  }
  if(action==='model.clear')configs[type]=null
  else{
    const {url,name,key}=input
    if(typeof name!=='string'||!name.trim()||name.length>160||typeof key!=='string'||key.length>2048||/[\r\n]/.test(key))error('请检查模型名称及密钥格式')
    configs[type]={url:endpoint(url),name:name.trim(),key:key.trim()}
  }
  connections.set(s,configs)
  // A member may already have the AI coach open when the administrator connects a provider.
  if(type==='text')s.markChanged?.()
  return info(s)
}
async function artwork(s,theme){
  const cfg=settings(s,'image')
  if(!cfg)error('尚未配置图片模型，当前可用本机设计')
  try{
    const reply=await call(cfg,{prompt:'一张竖版文体宣传海报的抽象背景，暖橙、深蓝配色，光影层次丰富。底部表现'+theme+'，上半部留深色负空间。不要人物特写，不要文字、数字、标志。',n:1,size:'1024x1536'},60000)
    const image=reply.data?.[0]?.b64_json
    if(typeof image==='string'&&image.length<=12e6&&/^[a-zA-Z0-9+/]+=*$/.test(image)){
      const mime=image.startsWith('iVBOR')?'png':image.startsWith('/9j/')?'jpeg':image.startsWith('UklGR')?'webp':''
      if(mime)return {image:'data:image/'+mime+';base64,'+image}
    }
    error('未收到有效的 PNG、WebP 或 JPEG 图片，请使用返回 b64_json 的模型')
  }catch(e){if(e.status===400&&e.name==='Error')throw e;error('图片生成未完成，可继续使用本机设计')}
}
module.exports={configure,info,settings,call,artwork}
