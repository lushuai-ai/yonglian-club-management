// 会员语音报名。录音在本机转成 16 kHz WAV 再交给服务端，识别和朗读都走服务端接口。
const RATE=16000,LIMIT=15000,QUIET=1400
const examples=['我想去唱歌','周末有什么活动','我报了什么活动']
const mic='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="8.5" y="2.5" width="7" height="12" rx="3.5"/><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V22"/></svg>'
let ctx,fab,box,recording,audio,voice,pending=null,turn=0,muted=false

function wav(samples){
  const view=new DataView(new ArrayBuffer(44+samples.length*2))
  const word=(at,s)=>[...s].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)))
  word(0,'RIFF');view.setUint32(4,36+samples.length*2,true);word(8,'WAVEfmt ')
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,RATE,true)
  view.setUint32(28,RATE*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);word(36,'data');view.setUint32(40,samples.length*2,true)
  samples.forEach((v,i)=>view.setInt16(44+i*2,Math.max(-1,Math.min(1,v))*32767,true))
  return new Blob([view],{type:'audio/wav'})
}
async function toWav(blob){
  const source=await audio.decodeAudioData(await blob.arrayBuffer())
  const offline=new OfflineAudioContext(1,Math.max(1,Math.ceil(source.duration*RATE)),RATE)
  const node=offline.createBufferSource()
  node.buffer=source;node.connect(offline.destination);node.start()
  return wav((await offline.startRendering()).getChannelData(0))
}
const dataUrl=blob=>new Promise((resolve,reject)=>{
  const r=new FileReader()
  r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)
})

function hush(){
  voice?.stop()
  voice=null
  window.speechSynthesis?.cancel()
}
// 边收边放。已排好的片段留在 nodes 里，关闭或再次说话时一起停掉。
async function say(text){
  hush()
  if(muted||!text)return
  const stopper=new AbortController(),nodes=new Set()
  const mine=voice={stop(){stopper.abort();for(const n of nodes)n.stop()}}
  let played=false
  try{
    const res=await fetch('/api/act',{method:'POST',signal:stopper.signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'voice.speak',role:'M001',demoMember:ctx.personId,text})})
    if(res.headers.get('content-type')!=='audio/pcm')throw 0
    let at=0,odd=new Uint8Array()
    for(const reader=res.body.getReader();;){
      const {done,value}=await reader.read()
      if(done||mine!==voice)break
      const bytes=new Uint8Array(odd.length+value.length)
      bytes.set(odd);bytes.set(value,odd.length)
      const size=bytes.length>>1
      odd=bytes.slice(size*2)
      if(!size)continue
      const view=new DataView(bytes.buffer),buffer=audio.createBuffer(1,size,24000),samples=buffer.getChannelData(0)
      for(let i=0;i<size;i++)samples[i]=view.getInt16(i*2,true)/32768
      const node=audio.createBufferSource()
      node.buffer=buffer;node.connect(audio.destination)
      at=Math.max(at,audio.currentTime+.08)
      node.start(at);at+=buffer.duration
      nodes.add(node);node.onended=()=>nodes.delete(node)
      played=true
    }
  }catch{}
  if(played||mine!==voice||!window.speechSynthesis)return
  const u=new SpeechSynthesisUtterance(text)
  u.lang='zh-CN';speechSynthesis.speak(u)
}

const part=name=>box.querySelector('[data-v='+name+']')
function state(name,title,hint=''){
  box.dataset.state=name
  part('title').textContent=title
  part('hint').textContent=hint
  part('mic').setAttribute('aria-label',name==='listen'?'说完了':'开始说话')
}
function idle(title='想参加什么？',hint='点一下话筒，说一句就行'){
  pending=null
  part('heard').textContent='';part('cards').innerHTML='';part('tips').hidden=false
  state('idle',title,hint)
}
function show(result){
  const {esc}=ctx,ask=['signup','cancel'].includes(result.intent)
  pending=ask?result:null
  part('heard').textContent=result.text?'“'+result.text+'”':''
  part('tips').hidden=result.options.length>0
  const one=result.options.length===1
  part('cards').innerHTML=result.options.map((o,i)=>`<article class="vo-card" style="--i:${i}">
      <div><small>${esc(o.club)}</small><b>${esc(o.name)}</b><span>${esc(o.when)}</span><span>${esc(o.place)}</span></div>
      ${ask?`<button data-pick="${i}" class="${result.intent==='cancel'?'warn':''}">${result.intent==='cancel'?(o.mine==='候补'?'退出候补':'取消报名'):o.left?(one?'好，报名':'报这场'):'排候补'}</button>`:
        `<em>${esc(o.mine||(o.left?'剩 '+o.left+' 个名额':'已满'))}</em>`}
    </article>`).join('')
  state('answer',result.title||result.say,ask?(one?'点按钮，或再点话筒说“好”':'点一场，或再点话筒说“第一个”'):'还可以接着说')
  say(result.say)
}
async function confirm(index=0){
  const option=pending?.options[index],action=pending?.intent
  if(!option)return
  turn++
  pending=null
  hush()
  box.querySelectorAll('[data-pick]').forEach(b=>b.disabled=true)
  try{
    const {status}=await ctx.act(action,{id:option.id})
    const text=action==='cancel'?'已取消，'+option.name+'。':status==='候补'?'名额满了，已经帮你排上候补。':'报好了，'+option.when+'，'+option.name+'。'
    part('cards').innerHTML='';part('heard').textContent=''
    state(action==='cancel'?'answer':'done',text,action==='cancel'?'':'可以在“活动提醒”里看到')
    say(text)
    await ctx.refresh()
  }catch(err){state('answer',err.message,'没有改动，请再试一次')}
}
async function settle(request,mark){
  state('think','正在找…')
  try{
    const result=await request
    if(mark!==turn||!box.open)return
    const nth='一二三'.indexOf((result.text.match(/第([一二三123])/)?.[1]||'').replace(/\d/,n=>'一二三'[n-1])||'-')
    if(pending?.options[nth])return confirm(nth)
    if(result.intent==='yes'){
      if(pending?.options.length===1)return confirm()
      if(pending)return state('answer','要哪一场？','点一场，或说“第一个”')
      return idle('想参加什么？','先说说想参加的活动')
    }
    if(result.intent==='no')return idle('好，没有改动')
    show(result)
  }catch(err){
    if(mark!==turn||!box.open)return
    state(pending?'answer':'idle',err.message,'也可以在下面打字')
  }
}

async function listen(){
  if(recording)return recording.finish()
  const mark=++turn
  hush()
  audio??=new AudioContext()
  audio.resume()
  let stream
  // 先占住，避免连点两次打开两路录音。
  recording={finish(){}}
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})}
  catch(err){
    recording=null
    return state(pending?'answer':'idle',err.name==='NotAllowedError'?'没有话筒权限':'没找到话筒','可以在下面打字，或点一句试试')
  }
  if(mark!==turn||!box.open){recording=null;return stream.getTracks().forEach(t=>t.stop())}
  const recorder=new MediaRecorder(stream),chunks=[],began=performance.now()
  const meter=audio.createAnalyser(),source=audio.createMediaStreamSource(stream),wave=new Float32Array(1024)
  meter.fftSize=1024;source.connect(meter)
  let heard=false,last=began,floor=.008,timer,keep=true
  const stop=()=>{clearInterval(timer);if(recorder.state!=='inactive')recorder.stop()}
  recording={finish:stop,drop(){keep=false;stop()}}
  recorder.ondataavailable=e=>chunks.push(e.data)
  recorder.onstop=async()=>{
    recording=null
    source.disconnect();stream.getTracks().forEach(t=>t.stop())
    box.style.setProperty('--level',0)
    if(!keep||mark!==turn)return
    if(!heard)return state(pending?'answer':'idle','没听到声音','靠近话筒再说一遍，或在下面打字')
    settle(toWav(new Blob(chunks,{type:recorder.mimeType})).then(dataUrl).then(data=>ctx.act('voice.hear',{audio:data})),mark)
  }
  recorder.start()
  state('listen','在听，请说','说完停一下就好')
  timer=setInterval(()=>{
    meter.getFloatTimeDomainData(wave)
    const level=Math.sqrt(wave.reduce((n,v)=>n+v*v,0)/wave.length),now=performance.now()
    box.style.setProperty('--level',Math.min(1,level*9).toFixed(3))
    if(now-began<250)floor=Math.max(.008,Math.min(.03,level*1.6))
    if(level>Math.max(.012,floor*1.5)){if(now-began>250)heard=true;last=now}
    if(now-began>LIMIT||(heard&&now-last>QUIET)||(!heard&&now-began>6000))stop()
  },60)
}
function read(text){
  recording?.drop()
  hush()
  audio??=new AudioContext()
  audio.resume()
  settle(ctx.act('voice.read',{text}),++turn)
}
function close(){
  turn++
  recording?.drop()
  hush()
  if(box.open)box.close()
}
function build(){
  fab=document.createElement('button')
  fab.className='vo-fab';fab.type='button';fab.innerHTML=mic+'<span>说一声</span>'
  fab.setAttribute('aria-haspopup','dialog')
  box=document.createElement('dialog')
  box.className='vo';box.setAttribute('aria-label','语音报名')
  box.innerHTML=`<div class="vo-top"><button data-v="mute" aria-pressed="false">朗读：开</button><button data-v="close" aria-label="关闭">×</button></div>
    <div class="vo-say" aria-live="polite"><p data-v="heard" class="vo-heard"></p><h2 data-v="title"></h2><p data-v="hint" class="vo-hint"></p></div>
    <div data-v="cards" class="vo-cards"></div>
    <div data-v="tips" class="vo-tips">${examples.map(x=>`<button data-example>${x}</button>`).join('')}</div>
    <button data-v="mic" class="vo-mic"><i></i><i></i><i></i>${mic}</button>
    <form class="vo-type"><input name="line" maxlength="100" placeholder="不方便说话，就打字" aria-label="输入一句话" autocomplete="off"><button>发送</button></form>`
  document.body.append(fab,box)
  fab.onclick=()=>{idle();box.showModal();listen()}
  box.addEventListener('close',close)
  box.onclick=e=>{
    if(e.target===box)return close()
    const b=e.target.closest('button')
    if(!b)return
    if(b.dataset.v==='close')close()
    if(b.dataset.v==='mic')listen()
    if(b.dataset.v==='mute'){muted=!muted;b.setAttribute('aria-pressed',muted);b.textContent='朗读：'+(muted?'关':'开');if(muted)hush()}
    if('example' in b.dataset)read(b.textContent)
    if('pick' in b.dataset)confirm(Number(b.dataset.pick))
  }
  box.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    const input=e.target.elements.line,text=input.value.trim()
    if(text){input.value='';read(text)}
  }
}
export function mountVoice(next){
  ctx=next
  if(!fab)build()
}
