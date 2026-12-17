// 会员首页右下角的小教练。轮换几句引导词，点一下进小教练页。
// 往下翻活动时收成头像，不挡卡片；停在页面顶部才展开。
import {reminders} from './member.js'
import {saved,picture} from './ai-style.js'
let box,ctx,lines=[],at=0
function words(){
  const day=ms=>new Date(ms+8*3600000).toISOString().slice(0,10),now=Date.now()
  const next=reminders(ctx).find(e=>!e.wait&&!e.checkedIn&&[day(now),day(now+86400000)].includes(e.date))
  return [...(next?[(next.date===day(now)?'今天':'明天')+'有'+next.name+'，\n有问题先问我']:[]),
    '我是小教练，\n哪种球打不好？','想参加活动？\n跟我说就行','正手老下网？\n我教你','羽毛球打不到底？\n来问我']
}
function show(){
  box.querySelector('p').textContent=lines[at%lines.length]
  box.querySelector('p').classList.remove('turn');void box.offsetWidth;box.querySelector('p').classList.add('turn')
}
function build(){
  box=document.createElement('a')
  box.className='guide'
  box.setAttribute('aria-label','问问小教练')
  box.innerHTML='<p></p><img src="/coach-hello.webp" alt="" width="104" height="102">'
  document.body.append(box)
  setInterval(()=>{if(!document.hidden&&!box.classList.contains('small')){at++;show()}},6000)
  addEventListener('scroll',()=>box.classList.toggle('small',scrollY>120),{passive:true})
}
export function mountGuide(next){
  ctx=next
  if(!box)build()
  box.href='/ai.html?role=M001'+(ctx.personId==='M001'?'':'&member='+encodeURIComponent(ctx.personId))
  box.querySelector('img').src=picture(saved(ctx.personId)||'tennis','hello')
  const fresh=words()
  if(fresh.join()!==lines.join()){lines=fresh;at=0;show()}
}
