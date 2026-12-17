// 示范对话：没有接 AI，会员的话和回答都是写好的。计划和活动是服务端真算、真查的。
const tips=[[/下网/,'拍面别往下扣，从低往高挥。瞄准网上方一米左右。'],[/出界/,'少用蛮力，拍面别朝天。挥拍收到肩上。'],[/发球/,'先练抛球，抛稳在身前上方。再加挥拍。'],[/反手/,'双手握拍，先转肩。重心往前送。'],[/肘|疼|痛/,'握拍放松，用转体带手臂。疼就停。']]
const wait=ms=>new Promise(r=>setTimeout(r,ms))
export function createLink({act,emit}){
  let run=0,mic=false,step=0
  const script=[
    ['我五十二岁，刚学网球，膝盖有点不舒服',async()=>{await act('coach.save',{profile:{age:52,level:'刚学',discomfort:['膝盖']}});return '记下了。一周能练几次？'}],
    ['两次吧',plan],
    ['正手老下网怎么办？',async()=>tips[0][1]],
    ['这周有网球活动吗？',activity]
  ]
  async function plan(extra){
    const r=await act('coach.save',{profile:extra===undefined?{times:2}:{}})
    emit({type:'card',card:'plan',...r})
    return r.plan?`先练${r.plan.minutes}分钟，一周${r.plan.times}次。疼就停。`:'还差几项，点一下就行。'
  }
  async function activity(){
    const r=await act('voice.read',{text:'网球活动'})
    emit({type:'card',card:'activity',intent:r.intent,options:r.options})
    return r.options.length?'找到了，点一下就能报名。':'这周没有网球活动。'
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
    if(greet&&!await say('你好，说说你的情况吧。',id))return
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
        if(/计划|多久|几次|安排/.test(text))return plan(null)
        if(/活动|报名/.test(text))return activity()
        if(/动作|拍/.test(text)){emit({type:'card',card:'camera'});return '从侧面拍三到五秒，我来看。'}
        return tips.find(([r])=>r.test(text))?.[1]||'这句等接上 AI 就能回答了。'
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
