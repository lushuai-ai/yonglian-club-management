// 示范对话：没有接 AI，会员的话和回答都是写好的。活动是服务端真查的。
const tips=[[/羽毛球.*(后场|高远|到底)|高远球/,'侧身架拍，在右肩前上方最高点打。碰球那一下再握紧。'],[/乒乓.*出(台|界)/,'拍面往前压一点，向前上方挥。先用一半力气打。'],[/投篮|篮球/,'多半腿没发力。屈膝，腿和手一起往上送。'],[/下网/,'拍面别往下扣，从低往高挥。瞄准网上方一米左右。'],[/出界/,'少用蛮力，拍面别朝天。挥拍收到肩上。'],[/发球/,'先练抛球，抛稳在身前上方。再加挥拍。'],[/反手/,'双手握拍，先转肩。重心往前送。'],[/肘|疼|痛/,'握拍放松，用转体带手臂。疼就停。']]
const wait=ms=>new Promise(r=>setTimeout(r,ms))
export function createLink({act,emit}){
  let run=0,mic=false,step=0
  const script=[['正手老下网怎么办？',async()=>tips[3][1]],['羽毛球高远球打不到底呢？',async()=>tips[0][1]],['这周有网球活动吗？',()=>activity('网球活动')]]
  async function activity(text){
    const r=await act('voice.read',{text})
    if(['yes','no','none'].includes(r.intent))return ''
    if(r.options.length)emit({type:'card',card:'activity',intent:r.intent,options:r.options})
    return r.options.length&&r.intent==='signup'?r.title||'找到了，点一下就能报名。':r.say
  }
  async function say(text,id){
    emit({type:'state',value:'talk'})
    for(const c of text){
      if(id!==run)return false
      emit({type:'say',text:c})
      emit({type:'level',value:/[，。？！]/.test(c)?0:.35+Math.random()*.6})
      await wait(/[，。？！]/.test(c)?260:150)
    }
    emit({type:'level',value:0});emit({type:'say.end'})
    await wait(500)
    return id===run
  }
  async function answer(fn,id){
    emit({type:'state',value:'think'})
    await wait(900)
    if(id!==run)return false
    try{return await say(await fn(),id)}catch(err){if(id===run)emit({type:'end',reason:err.message});return false}
  }
  async function talk(id,greet){
    if(greet&&!await say('你好，想聊哪种球？',id))return
    while(id===run){
      emit({type:'state',value:'listen'})
      const line=script[step]
      for(let i=0;i<24;i++){await wait(100);if(id!==run)return;emit({type:'level',value:line&&i>7?.2+Math.random()*.7:0})}
      if(!line)return emit({type:'level',value:0})
      step++
      emit({type:'you',text:line[0]})
      if(!await answer(line[1],id))return
    }
  }
  return {
    async start(options){
      if(mic||!options.mic)return
      mic=true;step=0
      const id=++run
      await wait(700)
      if(id===run)talk(id,true)
    },
    text(text,quiet){
      if(quiet)return
      const id=++run
      answer(async()=>{
        const tip=tips.find(([r])=>r.test(text))
        return tip?tip[1]:await activity(text)||'这句等接上 AI 就能回答了。'
      },id).then(ok=>{if(ok&&mic)talk(id)})
    },
    interrupt(){
      if(!mic)return
      const id=++run
      emit({type:'level',value:0});emit({type:'say.end'})
      talk(id)
    },
    stop(){run++;mic=false},
    async swing(){
      await wait(2600)
      return {sample:true,tennis:true,stroke:'正手',rows:[{name:'准备姿势',state:'看不清',note:''},{name:'转身引拍',state:'好',note:'侧身了，拍头向后'},{name:'击球点',state:'看不清',note:''},{name:'随挥收拍',state:'改',note:'拍停在身前，没收到肩上'}],fix:'挥完整，把拍收到肩上',drill:'徒手慢挥 20 次，每次在肩上停 2 秒'}
    }
  }
}
