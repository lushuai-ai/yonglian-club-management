// 实时语音版，12-17 用合成语音试通。连本服务的 /api/coach-call，密钥只在服务端。
// 地址后面加 ?ai=live 使用，需要配置 YL_CALL_URL / YL_CALL_NAME / YL_CALL_KEY。
import {sound,player,microphone} from './ai-sound.js'
export function createLink({role,member,act,emit}){
  let ws,ready=null,out,stopMic,mode='',speaking=false
  const set=value=>{if(mode!==value)emit({type:'state',value:mode=value})}
  function connect(){
    if(ready)return ready
    sound()
    out??=player(v=>{if(mode==='talk')emit({type:'level',value:Math.min(1,v*7)});if(!v&&!speaking&&mode==='talk')set('listen')})
    return ready=new Promise((ok,no)=>{
      const socket=ws=new WebSocket(location.origin.replace('http','ws')+'/api/coach-call?role='+role+(member?'&member='+encodeURIComponent(member):''))
      let open=false,why=''
      socket.binaryType='arraybuffer'
      const late=setTimeout(()=>socket.close(),10000)
      socket.onmessage=({data})=>{
        if(typeof data!=='string')return out.push(data)
        const m=JSON.parse(data)
        if(m.t==='ready'){clearTimeout(late);open=true;ok()}
        if(m.t==='hush'){out.hush();speaking=false;emit({type:'say.end'});set('listen')}
        if(m.t==='think')set('think')
        if(m.t==='you')emit({type:'you',text:m.text})
        if(m.t==='start'){speaking=true;out.start()}
        if(m.t==='ai'){set('talk');emit({type:'say',text:m.text})}
        if(m.t==='done'){speaking=false;out.done();emit({type:'say.end'});setTimeout(()=>{if(!speaking&&!out.busy&&mode==='talk')set('listen')},1500)}
        if(m.t==='card')emit({...m,type:'card'})
        if(m.t==='end')why=m.reason||''
      }
      socket.onclose=()=>{
        clearTimeout(late)
        if(ws!==socket)return
        ws=null;ready=null
        close()
        open?emit({type:'end',reason:why||'断了，再点一下就能接着聊'}):no(Error(why||'教练暂时没接通'))
      }
    })
  }
  function close(){
    stopMic?.();stopMic=null
    out?.hush();mode='';speaking=false
    if(ws){const s=ws;ws=null;ready=null;s.close()}
  }
  return {
    async start({mic}){
      sound()
      if(mic)stopMic=await microphone(pcm=>{if(ws?.readyState===1)ws.send(pcm)},v=>{if(mode==='listen')emit({type:'level',value:Math.min(1,v*7)})})
      await connect()
      if(mic)set('listen')
    },
    async text(text){
      try{await connect();out.hush();set('think');ws.send(JSON.stringify({text}))}
      catch{
        try{emit({type:'say',text:(await act('coach.chat',{text})).text})}catch(err){emit({type:'end',reason:err.message})}
        emit({type:'say.end'})
      }
    },
    interrupt(){out?.hush();speaking=false;emit({type:'say.end'});set('listen')},
    stop:close,
    swing:image=>act('coach.swing',{image})
  }
}
