'use strict'
// 和 AI 教练通话。浏览器 ↔ 本服务 ↔ 实时语音模型，密钥只在服务端。
// 模型可以调用下面几个工具。会改数据的报名只弹确认卡，由会员自己点。
const {accept}=require('./ws')
const {dateCN}=require('./store')
const coach=require('./coach')
const MAX=10*60000,IDLE=90000
const calls=new Map()
function settings(){
  const url=URL.parse(String(process.env.YL_CALL_URL||'')),name=process.env.YL_CALL_NAME
  if(!url||!name||!(url.protocol==='wss:'||url.protocol==='ws:'&&['127.0.0.1','localhost'].includes(url.hostname)))return null
  url.searchParams.set('model',name)
  return {url:url.href,key:process.env.YL_CALL_KEY}
}
// 每元百万 token：文字入、声音入、文字出、声音出。默认是 qwen-audio-3.0-realtime-flash 在 UCloud 的标价，换模型要一起改。
const prices=()=>(process.env.YL_CALL_PRICES||'3,30,30,100').split(',').map(Number)
function budget(s){
  const limit=Number(process.env.YL_CALL_BUDGET||3)
  const spent=s.one('SELECT yuan FROM coach_spend WHERE day=?',dateCN().slice(0,10))?.yuan||0
  return {on:!!settings()&&spent<limit,spent:Math.round(spent*1000)/1000,limit}
}
function charge(s,usage){
  const p=prices(),a=usage?.input_tokens_details||{},b=usage?.output_tokens_details||{}
  // 没给明细时按一句两分钱记，宁可多记。
  const yuan=usage?((a.text_tokens||0)*p[0]+(a.audio_tokens||0)*p[1]+(b.text_tokens||0)*p[2]+(b.audio_tokens||0)*p[3])/1e6:.02
  s.run('INSERT INTO coach_spend VALUES(?,?,1) ON CONFLICT(day) DO UPDATE SET yuan=yuan+excluded.yuan,turns=turns+1',dateCN().slice(0,10),yuan)
}
const tool=(name,description,properties={},required=[])=>({type:'function',name,description,parameters:{type:'object',properties,required}})
const tools=[
  tool('save_profile','会员说到年龄、打过没有、一周能练几次、哪里不舒服、想练什么时，马上保存。只填他说过的，没说的不要填。明确说没有不舒服时 discomfort 填空数组。返回还缺什么，或者算好的计划。',{
    age:{type:'integer'},level:{type:'string',enum:coach.levels},times:{type:'integer',description:'一周几次'},
    discomfort:{type:'array',items:{type:'string',enum:coach.aches}},sport:{type:'string',enum:coach.sports.map(x=>x.name)}}),
  tool('show_plan','会员问练多久、练什么、计划时调用，返回计划并显示在屏幕上'),
  tool('find_activity','会员想报名、想找活动、问哪天有活动时调用',{text:{type:'string',description:'会员的原话'}},['text']),
  tool('open_camera','会员想让你看动作时调用，屏幕会弹出拍摄按钮')
]
function run(s,person,role,name,args,show){
  if(name==='save_profile'){
    const r=s.transaction(()=>coach.save(s,person,args))
    show({card:'plan',...r})
    return r.plan?{已保存:true,计划:say(r.plan)}:{已保存:true,还缺:r.missing,提示:'一次只问一项'}
  }
  if(name==='show_plan'){
    const r=coach.view(coach.get(s,person))
    show({card:'plan',...r})
    return r.plan?{计划:say(r.plan)}:{还缺:r.missing,提示:'先问清楚，一次只问一项'}
  }
  if(name==='open_camera'){show({card:'camera'});return {提示:'屏幕上有拍摄按钮，请他侧面拍三到五秒'}}
  if(name==='find_activity'){
    if(role!=='M001')return {提示:'负责人身份不能报名，请切换到会员'}
    const r=require('./voice').direct(s,String(args.text||'').slice(0,200),person)
    show({card:'activity',...r})
    return {结果:r.say,提示:['signup','cancel'].includes(r.intent)?'屏幕上有按钮，请他自己点确认。不要说已经报好了':''}
  }
  return {错误:'没有这个功能'}
}
const say=p=>`${p.sport}，每次 ${p.minutes} 分钟，一周 ${p.times} 次。${p.why.join('；')}。${p.extra?'想练够每周一百五十分钟，再加 '+p.extra.minutes+' 分钟'+p.extra.sport+'。':''}${p.note}`

function upgrade(s,req,socket){
  const refuse=code=>socket.end('HTTP/1.1 '+code+'\r\nConnection: close\r\n\r\n')
  const host=req.headers.host||'',url=URL.parse(req.url,'http://'+host)
  if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)||req.headers.origin!=='http://'+host)return refuse('403 Forbidden')
  if(url?.pathname!=='/api/coach-call')return refuse('404 Not Found')
  const role=url.searchParams.get('role'),config=settings()
  if(!['M001','M002'].includes(role))return refuse('403 Forbidden')
  let person
  try{person=require('./directory').demoPerson(s,role,url.searchParams.get('member'))}catch{return refuse('403 Forbidden')}
  if(!config||!budget(s).on)return refuse('503 Service Unavailable')
  const page=accept(req,socket)
  if(!page)return
  calls.get(person)?.()
  const tell=o=>page.send(JSON.stringify(o))
  const {plan,missing}=coach.view(coach.get(s,person))
  const cloud=new WebSocket(config.url,config.key?{headers:{Authorization:'Bearer '+config.key}}:{})
  const up=o=>{if(cloud.readyState===1)cloud.send(JSON.stringify(o))}
  let ready=false,jobs=[],last=Date.now(),ended=false
  function end(reason){
    if(ended)return
    ended=true
    clearInterval(timer);clearTimeout(limit)
    if(calls.get(person)===replaced)calls.delete(person)
    if(reason)tell({t:'end',reason})
    page.close()
    try{cloud.close()}catch{}
  }
  const replaced=()=>end('已在另一个页面接通')
  calls.set(person,replaced)
  const limit=setTimeout(()=>end('聊了十分钟，先歇一会儿'),MAX)
  const timer=setInterval(()=>{if(Date.now()-last>IDLE)end('一会儿没说话，先挂了')},5000)
  cloud.onopen=()=>up({type:'session.update',session:{modalities:['text','audio'],input_audio_format:'pcm',output_audio_format:'mp3',
    ...(process.env.YL_CALL_VOICE?{voice:process.env.YL_CALL_VOICE}:{}),input_audio_transcription:{model:'qwen-audio-3.1-asr-flash'},
    turn_detection:{type:'server_vad',threshold:0.5,silence_duration_ms:700},
    tools:require('./model').settings(s)?tools:tools.filter(x=>x.name!=='open_camera'),tool_choice:'auto',
    instructions:coach.persona(plan,missing)+'\n今天是 '+dateCN().slice(0,10)+'。会员说到个人情况就用 save_profile 存下来。没计划时，先回答他的问题，再顺口问一项缺的。听不清就请他再说一遍。'}})
  cloud.onmessage=({data})=>{
    if(ended)return
    let m
    try{m=JSON.parse(data)}catch{return}
    switch(m.type){
      case 'session.updated':if(!ready){ready=true;tell({t:'ready'})}break
      case 'input_audio_buffer.speech_started':last=Date.now();tell({t:'hush'});break
      case 'input_audio_buffer.speech_stopped':last=Date.now();tell({t:'think'});break
      case 'conversation.item.input_audio_transcription.completed':if(m.transcript?.trim())tell({t:'you',text:m.transcript.trim()});break
      case 'response.created':jobs=[];tell({t:'start'});break
      case 'response.audio_transcript.delta':case 'response.text.delta':last=Date.now();tell({t:'ai',text:m.delta||''});break
      case 'response.audio.delta':last=Date.now();page.send(Buffer.from(m.delta||'','base64'));break
      case 'response.function_call_arguments.done':jobs.push(m);break
      case 'response.done':{
        tell({t:'done'})
        charge(s,m.response?.usage)
        if(!budget(s).on)return end('今天的语音额度用完了，明天再聊')
        const list=jobs
        jobs=[]
        for(const j of list){
          let out
          try{out=run(s,person,role,j.name,JSON.parse(j.arguments||'{}'),c=>tell({t:'card',...c}))}catch{out={错误:'没做成，请他再说一遍'}}
          up({type:'conversation.item.create',item:{type:'function_call_output',call_id:j.call_id,output:JSON.stringify(out)}})
        }
        if(list.length)up({type:'response.create'})
        break
      }
      case 'error':console.error('通话异常',m.error?.code||'');if(!ready)end('教练暂时没接通');break
    }
  }
  cloud.onerror=()=>end(ready?'通话断了，再点一下就能接着聊':'教练暂时没接通')
  cloud.onclose=()=>end('通话断了，再点一下就能接着聊')
  page.on('close',()=>end())
  page.on('message',(data,binary)=>{
    if(binary){if(ready)up({type:'input_audio_buffer.append',audio:data.toString('base64')});return}
    let m
    try{m=JSON.parse(data)}catch{return}
    last=Date.now()
    if(typeof m.text==='string'&&m.text.trim()&&m.text.length<=300){
      up({type:'response.cancel'})
      up({type:'conversation.item.create',item:{type:'message',role:'user',content:[{type:'input_text',text:m.text.trim()}]}})
      up({type:'response.create'})
    }
  })
}
module.exports={upgrade,settings,budget,run,tools}
