// 通话的收音和放音。放音收到的是一段段 MP3，边收边解码，接缝处不断开。
let ctx
export const sound=()=>{ctx??=new AudioContext();ctx.resume();return ctx}
export function player(onlevel){
  const meter=ctx.createAnalyser(),wave=new Float32Array(512),nodes=new Set()
  meter.fftSize=512;meter.connect(ctx.destination)
  const all=new Set()
  let reply=null,at=0
  const timer=setInterval(()=>{
    if(!nodes.size)return
    meter.getFloatTimeDomainData(wave)
    onlevel(Math.sqrt(wave.reduce((n,v)=>n+v*v,0)/wave.length))
  },60)
  // MP3 前后帧相互依赖。每次从头解码，只取新增的部分，末尾留一点等下一段。
  let queue=Promise.resolve()
  const drain=r=>{queue=queue.then(()=>decode(r))}
  async function decode(r){
    while(r.dirty&&!r.dead){
      const last=r.done
      r.dirty=false
      const bytes=new Uint8Array(r.size)
      let o=0
      for(const p of r.parts){bytes.set(p,o);o+=p.length}
      let sound
      try{sound=await ctx.decodeAudioData(bytes.buffer)}catch{continue}
      if(r.dead)break
      const end=sound.length-(last?0:Math.round(ctx.sampleRate*.05)),n=end-r.played
      if(n<=0)continue
      const piece=ctx.createBuffer(1,n,ctx.sampleRate)
      piece.copyToChannel(sound.getChannelData(0).subarray(r.played,end),0)
      r.played=end
      const node=ctx.createBufferSource()
      node.buffer=piece;node.connect(meter)
      at=Math.max(at,ctx.currentTime+.06)
      node.start(at);at+=piece.duration
      nodes.add(node)
      node.onended=()=>{nodes.delete(node);if(!nodes.size)onlevel(0)}
    }
  }
  return {
    start(){reply={parts:[],size:0,played:0,dirty:false,done:false,dead:false};all.add(reply)},
    push(data){
      if(!reply)return
      const p=new Uint8Array(data)
      reply.parts.push(p);reply.size+=p.length;reply.dirty=true
      drain(reply)
    },
    done(){if(reply){reply.done=true;reply.dirty=true;drain(reply)}},
    hush(){for(const r of all)r.dead=true;all.clear();reply=null;at=0;for(const n of nodes)n.stop();nodes.clear();onlevel(0)},
    get busy(){return nodes.size>0},
    close(){this.hush();clearInterval(timer);meter.disconnect()}
  }
}
export async function microphone(onpcm,onlevel){
  if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(Error('这个地址用不了话筒，需要 HTTPS'),{plain:true})
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
  await ctx.audioWorklet.addModule('/ai-mic.js')
  const source=ctx.createMediaStreamSource(stream),node=new AudioWorkletNode(ctx,'ai-mic',{numberOfOutputs:0})
  node.port.onmessage=({data})=>{onpcm(data.pcm);onlevel(data.level)}
  source.connect(node)
  return ()=>{source.disconnect();node.port.onmessage=null;stream.getTracks().forEach(t=>t.stop())}
}
// 一段视频截 6 格拼成一张，只有这一张图会发出去。
export async function frames(file){
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d',{alpha:false})
  const save=()=>{
    for(const q of [.8,.65,.5,.35]){const url=canvas.toDataURL('image/jpeg',q);if(url.length<=480000)return url}
    throw Error('画面太大，请换一段短一点的')
  }
  if(file.type.startsWith('image/')){
    const bmp=await createImageBitmap(file),k=Math.min(1,1280/Math.max(bmp.width,bmp.height))
    canvas.width=Math.round(bmp.width*k);canvas.height=Math.round(bmp.height*k)
    g.drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close()
    return save()
  }
  if(!file.type.startsWith('video/')||file.size>80*1024*1024)throw Error('请选 80 MB 以内的视频或照片')
  const v=document.createElement('video'),url=URL.createObjectURL(file)
  v.muted=v.playsInline=true;v.preload='auto';v.src=url
  const wait=name=>new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('这段视频读不出来，换一段试试')),8000);v.addEventListener(name,()=>{clearTimeout(t);ok()},{once:true});v.addEventListener('error',()=>{clearTimeout(t);no(Error('这段视频读不出来，换一段试试'))},{once:true})})
  try{
    const ready=wait('loadeddata')
    v.load()
    v.play().then(()=>v.pause()).catch(()=>{})
    await ready
    const length=Math.min(Number.isFinite(v.duration)?v.duration:5,8)
    const k=Math.min(420/v.videoWidth,630/v.videoHeight,1),w=Math.round(v.videoWidth*k),h=Math.round(v.videoHeight*k)
    canvas.width=w*3;canvas.height=h*2
    for(let i=0;i<6;i++){
      const there=wait('seeked')
      v.currentTime=Math.max(.01,length*(i+.5)/6)
      await there
      const x=i%3*w,y=Math.floor(i/3)*h
      g.drawImage(v,x,y,w,h)
      g.fillStyle='#000a';g.fillRect(x,y,34,30);g.fillStyle='#fff';g.font='bold 20px sans-serif';g.fillText(i+1,x+11,y+22)
    }
    return save()
  }finally{URL.revokeObjectURL(url);v.removeAttribute('src');v.load()}
}
