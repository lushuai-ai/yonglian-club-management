import {createLink} from './ai-link.js'
import {frames} from './ai-sound.js'
import {reportPhoto} from './photo.js'
const root=document.querySelector('#ai'),notice=document.querySelector('#notice')
const params=new URLSearchParams(location.search)
const role=params.get('role')==='M002'?'M002':'M001',member=role==='M001'?params.get('member')||undefined:undefined
const esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const svg=d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const icon={
  mic:svg('<rect x="8.5" y="2.5" width="7" height="12" rx="3.5"/><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V22"/>'),
  camera:svg('<path d="M3 8.5a2 2 0 0 1 2-2h2.6l1.6-2.4h5.6l1.6 2.4H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="13" r="3.8"/>'),
  back:svg('<path d="m15 5-7 7 7 7"/>'),send:svg('<path d="M12 20V5M5 12l7-7 7 7"/>'),close:svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  log:svg('<path d="M5 5h14v11H11l-4 4v-4H5ZM9 9h6M9 12.5h4"/>'),keys:svg('<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14.5h8"/>')
}
const poses=['hello','listen','think','talk0','talk1','happy','look','sorry']
const rehearse=params.get('ai')==='demo'
let demo=true,home,club,link,app,call=false,saying='',fresh=true,log=[],hold,quietTimer

async function request(url,options){
  let res
  try{res=await fetch(url,options)}catch{throw Error('连不上服务，请检查网络')}
  const data=await res.json()
  if(!res.ok)throw Object.assign(Error(data.error||'没做成，请再试一次'),{status:res.status})
  return data
}
const act=(action,payload={})=>request('/api/act',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,action,role,demoMember:member})})
const $=q=>root.querySelector(q)
function toast(text){
  notice.textContent=text;notice.hidden=false
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>notice.hidden=true,3200)
}

// —— 小教练 ——
// 短动作（高兴、抱歉）演完回到当前状态的表情。
function pose(name,ms){
  clearTimeout(hold)
  if(!ms)pose.base=name
  app.dataset.pose=name
  if(ms)hold=setTimeout(()=>app.dataset.pose=pose.base,ms)
}
let mouth=0
function level(v){
  app.style.setProperty('--level',v.toFixed(2))
  if(app.dataset.pose!=='talk')return
  // 张合之间留一点时间，免得嘴抖。
  const now=performance.now()
  if(now-mouth>90){app.toggleAttribute('data-open',v>.3);mouth=now}
}
function view(name){
  app.dataset.view=name
  if(name==='home'){card();app.dataset.state='';pose('hello');$('.you').textContent='';bubble(greeting())}
}
const greeting=()=>{
  const h=new Date(Date.now()+8*3600000).getUTCHours()
  return (h<11?'早上好':h<18?'下午好':'晚上好')+'，'+home.name+'！\n'+(home.plan&&!home.plan.consult?'今天练'+home.plan.sport+' '+home.plan.minutes+' 分钟？':'今天想练点什么？')
}
function bubble(text){saying='';fresh=true;$('.say').textContent=text;$('.say').classList.remove('dots')}
function say(text,face){bubble(text);note('ai',text);if(face)pose(face,face==='happy'||face==='sorry'?2200:0)}
function note(who,text){log.push([who,text]);if(log.length>60)log.shift()}

// —— 卡片 ——
function card(html='',name=''){
  const box=$('.card')
  app.toggleAttribute('data-card',!!html)
  box.className='card '+name
  box.innerHTML=html?`<button class="shut" data-do="shut" aria-label="收起">${icon.close}</button>`+html:''
  box.scrollTop=0
}
const kinds=['热身','练习','放松']
function planCard(){
  const {plan:p}=home
  if(!p){answers={...home.profile};return question(0)}
  app.dataset.view='chat'
  const parts=p.parts.map(([n,m],i)=>({n,m,c:i===0&&p.parts.length>1?0:i===p.parts.length-1&&p.parts.length>1?2:1}))
  card(`<p class="what">${esc(p.sport)} · 一周 ${p.times} 次</p><p class="min"><b>${p.minutes}</b> 分钟</p>
    <div class="parts" role="img" aria-label="${esc(parts.map(x=>x.n+x.m+'分钟').join('，'))}">${parts.map((x,i)=>`<span class="c${x.c}" style="--w:${x.m};--i:${i}">${x.m}</span>`).join('')}</div>
    <dl>${parts.map(x=>`<div><dt>${esc(x.n)}</dt><dd>${x.m} 分钟</dd></div>`).join('')}</dl>
    ${p.extra?`<p class="dim">想到每周 150 分钟，再加 ${p.extra.minutes} 分钟${esc(p.extra.sport)}。</p>`:''}
    <p class="warn">${esc(p.note)}</p>
    <details><summary>为什么这样定</summary><p>${p.why.map(esc).join('。')}。这不是医疗建议。</p></details>
    <div class="acts"><button data-do="again" class="soft">改情况</button>${role==='M001'?'<button data-ask="这周有网球活动吗">找人一起打</button>':''}</div>`,'plan')
}
const cheer=()=>{
  const p=home.profile,sore=(p.discomfort||[]).filter(x=>x!=='心脏或血压')
  return home.plan.consult?'先问问医生，这几天散散步就好。':sore.length?(sore[0]==='其他'?'身体':sore[0])+'不舒服，咱们先短一点，慢慢来。':p.age>=60?'不着急，稳稳地练。':'安排好了，照这个练。'
}

// 一次只问一件事。单选点了就走下一步。
const steps=[
  ['age','今年多大？',()=>[[15,'18 岁以下'],[30,'18 到 44'],[52,'45 到 59'],[65,'60 到 69'],[72,'70 以上']]],
  ['level','网球打过没有？',()=>home.levels.map(x=>[x,x])],
  ['times','一周能练几次？',()=>[1,2,3,4,5].map(n=>[n,n+' 次'])],
  ['discomfort','哪里不舒服吗？',()=>[['','都还好'],...home.aches.map(x=>[x,x])],true]
]
let answers={},at=0
const bucket=n=>n==null?null:n<18?15:n<45?30:n<60?52:n<70?65:72
function question(i){
  at=i
  const [key,title,list,many]=steps[i],now=key==='age'?bucket(answers.age):answers[key]
  app.dataset.view='chat'
  bubble(title)
  if(!call)pose(many?'think':'talk0')
  card(`<div class="dots4" role="img" aria-label="第 ${i+1} 项，共 4 项">${steps.map((_,n)=>`<i class="${n<=i?'on':''}"></i>`).join('')}</div>
    <div class="chips ${many?'many':''}">${list().map(([v,t])=>`<button data-v="${esc(v)}" aria-pressed="${many?(now?(v===''?!now.length:now.includes(v)):false):now===v}">${esc(t)}</button>`).join('')}</div>
    <div class="acts">${i?'<button data-do="prev" class="soft">上一项</button>':''}${many?'<button data-do="finish">看我的计划</button>':''}</div>
    ${i===0?`<p class="dim">只用来算练多久。发给 AI 时不带姓名。${Object.keys(home.profile).length?' <button data-do="forget" class="link">删掉我的情况</button>':''}</p>`:''}`,'ask')
}
async function choose(b){
  const [key,,,many]=steps[at],v=b.dataset.v
  if(!many){
    b.parentElement.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b))
    const value=key==='level'?v:Number(v)
    // 口头说过确切年龄，点回同一档就不覆盖。
    if(!(key==='age'&&bucket(answers.age)===value))answers[key]=value
    setTimeout(()=>question(at+1),220)
    return
  }
  const on=b.getAttribute('aria-pressed')==='true'
  for(const x of b.parentElement.children)if(!v||!x.dataset.v)x.setAttribute('aria-pressed',false)
  b.setAttribute('aria-pressed',v?!on:true)
}
async function finish(){
  const on=[...root.querySelectorAll('.chips [aria-pressed=true]')].map(b=>b.dataset.v)
  if(!on.length)return toast('选一个，没有就点“都还好”')
  answers.discomfort=on.filter(Boolean)
  Object.assign(home,await act('coach.save',{profile:answers}))
  if(!home.plan)return question(steps.findIndex(([k])=>home.profile[k]==null))
  planCard();say(cheer(),'happy')
  if(call)link.text('我刚在屏幕上填好了情况，计划是'+home.plan.sport+'每次'+home.plan.minutes+'分钟，一周'+home.plan.times+'次。',true)
}
function activityCard({intent,options}){
  if(!options?.length)return card()
  const ask=['signup','cancel'].includes(intent)
  app.dataset.view='chat'
  card(options.map(o=>`<article><b>${esc(o.name)}</b><p>${esc(o.when)}</p><p>${esc(o.place)}${o.left?'，还剩 '+o.left+' 个名额':''}</p>
    ${ask&&!(intent==='signup'&&o.mine)?`<button data-do="${intent}" data-id="${esc(o.id)}" data-name="${esc(o.name)}">${intent==='cancel'?'取消报名':o.left?'报名':'排候补'}</button>`:`<em>${esc(o.mine||'')}</em>`}</article>`).join(''),'activity')
}
function cameraCard(){
  app.dataset.view='chat'
  bubble('从侧面拍，我来看看。');if(!call)pose('look')
  card(`<ul class="how"><li>请人站在你侧面，离三四米</li><li>全身都拍进去</li><li>挥一拍，3 到 5 秒就够</li></ul>
    <div class="acts"><button data-do="pick">${icon.camera}拍一段</button></div>
    <p class="dim">只截几格画面发去识别，看完不保存。拍到别人，请先问一声。</p>`,'camera')
}
function snapCard(){
  app.dataset.view='chat';bubble('拍什么？');pose('look')
  card(`<div class="acts tall"><button data-do="camera">${icon.camera}看我的动作</button><button data-do="report" class="soft">${icon.camera}报备一场活动</button></div>`,'camera')
}
async function swing(file){
  app.dataset.view='chat'
  pose('look');bubble('我看看…')
  card('<figure class="look"><p>正在截取画面</p></figure>','swing')
  const box=$('.card.swing')
  try{
    const image=await frames(file)
    if(!box.isConnected||!box.classList.contains('swing'))return
    $('.look').innerHTML=`<img src="${image}" alt="挥拍的几个瞬间">`
    bubble('我一格一格看，大约半分钟。')
    const r=await link.swing(image)
    if(!box.classList.contains('swing'))return
    const seen=r.tennis&&r.rows.some(x=>x.state!=='看不清')
    $('.look').classList.remove('look')
    $('.swing').insertAdjacentHTML('beforeend',seen?`
      <p class="what">${r.stroke?esc(r.stroke)+'，':''}先改一件事</p><p class="fix">${esc(r.fix||'动作不错，接着练')}</p>
      <ul class="rows">${r.rows.map(x=>`<li data-s="${esc(x.state)}"><b>${esc(x.name)}</b><span>${esc(x.state==='看不清'?'没拍清楚':x.note)}</span></li>`).join('')}</ul>
      ${r.drill?`<p>回去练：${esc(r.drill)}</p>`:''}<p class="dim">${r.sample?'这是示例结果，还没接 AI。':'只看了几格画面，以现场教练为准。'}</p>
      <div class="acts"><button data-do="pick" class="soft">再拍一段</button></div>`:
      `<p class="what">${r.tennis?'画面看不太清':'没看出在打网球'}</p><p>换个亮一点的地方，从侧面再拍一段。</p><div class="acts"><button data-do="pick">再拍一段</button></div>`)
    say(seen?(r.fix?'先改这一件，别的不急。':'打得不错！'):'没看清，再来一次？',seen?'happy':'sorry')
    if(seen&&call&&!demo)link.text('我刚拍了动作，最该先改的是：'+r.fix+' 练法：'+r.drill+' 用两句话讲给我听。',true)
  }catch(err){say(err.message,'sorry');card(`<div class="acts"><button data-do="pick">换一段</button></div>`,'camera')}
}
function logCard(){
  card(log.length?`<div class="log">${log.map(([w,t])=>`<p class="${w}">${esc(t)}</p>`).join('')}</div>`:'<p class="dim">还没聊过。</p>','history')
  const box=$('.card');box.scrollTop=box.scrollHeight
}

// —— AI 来的消息 ——
const status={'':'','link':'正在接通',listen:'在听，直接说',think:'想一下',talk:'点小教练就停'}
function state(value){
  app.dataset.state=value
  $('.status').textContent=status[value]
  if(value)pose({link:'hello',listen:'listen',think:'think',talk:'talk'}[value])
  if(value!=='talk')app.removeAttribute('data-open')
  if(value==='think'){bubble('');$('.say').classList.add('dots')}
  clearTimeout(quietTimer)
  if(value==='listen'&&call)quietTimer=setTimeout(()=>{if(call&&app.dataset.state==='listen')bubble('我在听呢，慢慢说。')},12000)
}
function receive(m){
  switch(m.type){
    case 'state':state(m.value);if(!call&&m.value==='listen')settle();break
    case 'you':$('.you').textContent=m.text;note('you',m.text);break
    case 'say':
      if(fresh){saying='';fresh=false;$('.say').classList.remove('dots')}
      saying+=m.text;$('.say').textContent=saying
      break
    case 'say.end':if(saying)note('ai',saying);saying='';fresh=true;if(!call)settle();break
    case 'level':level(m.value);break
    case 'card':
      if(m.card==='plan'){Object.assign(home,{plan:m.plan,profile:m.profile,missing:m.missing});if(m.plan)planCard()}
      if(m.card==='activity')activityCard(m)
      if(m.card==='camera')cameraCard()
      break
    case 'end':if(call)hangup();say(m.reason,'sorry');break
  }
}
// 打字时没有在听，说完就站好。
function settle(){app.dataset.state='';app.removeAttribute('data-open');level(0);pose('listen')}
async function dial(){
  if(call)return hangup()
  call=true;app.dataset.call=1
  app.dataset.view='chat'
  $('.you').textContent='';bubble('来啦');state('link')
  try{await link.start({mic:true})}
  catch(err){
    if(!call)return
    hangup()
    say(err.plain?err.message:err.name==='NotAllowedError'?'没有话筒权限，先打字也行。':err.name==='NotFoundError'?'没找到话筒，先打字也行。':err.message,'sorry')
  }
}
function hangup(){
  call=false;delete app.dataset.call
  link.stop();level(0)
  clearTimeout(quietTimer)
  app.dataset.state='';app.removeAttribute('data-open')
  if($('.say').classList.contains('dots')||!$('.say').textContent)bubble('先到这，想问再叫我。')
  pose('hello')
}
function tell(text){
  app.dataset.view='chat'
  if(app.hasAttribute('data-card')&&!$('.card.plan'))card()
  $('.you').textContent=text;note('you',text)
  state('think')
  link.text(text)
}

// —— 页面 ——
function paint(){
  const asks=[['帮我定个练习计划','plan'],['正手老下网怎么办',''],home.swing?['看看我的动作','camera']:['发球老不进怎么办',''],role==='M001'?['这周有网球活动吗','']:['报备一场活动','report']]
  // 没接看图模型时，会员没有可拍的，负责人的相机直接用来报备。
  const snap=home.swing?'snap':role==='M002'?'report':''
  const lens=snap?`<button type="button" data-do="${snap}" class="round" aria-label="${snap==='report'?'拍照报备活动':'拍照或选视频'}">${icon.camera}</button>`:''
  root.innerHTML=`<div class="app" data-view="home" data-pose="hello">
    <div class="court"></div>
    <header><button data-do="back" aria-label="返回">${icon.back}</button><h1>AI 教练</h1>${demo?'<small>示范对话</small>':role==='M002'?`<small>今日语音 ${home.call.spent.toFixed(2)} / ${home.call.limit} 元</small>`:''}<button data-do="log" class="log-btn" aria-label="聊天记录">${icon.log}</button></header>
    <main>
      <button class="coach" data-do="poke" aria-label="小教练"><i class="ring"></i><i class="shade"></i>${poses.map(p=>`<img src="/coach-${p}.webp" data-p="${p}" alt="" draggable="false">`).join('')}</button>
      <div class="words"><p class="you"></p><p class="say" aria-live="polite"></p></div>
      <section class="card"></section>
      <div class="asks">${asks.map(([t,d])=>`<button ${d?`data-do="${d}"`:`data-ask="${esc(t)}"`}>${esc(t)}</button>`).join('')}</div>
    </main>
    <footer>
      <form class="${lens?'':'plain'}">${lens}
        <input name="line" maxlength="200" autocomplete="off" enterkeyhint="send" placeholder="发消息，或点话筒说" aria-label="给教练发消息">
        <button class="round send" aria-label="发送">${icon.send}</button><button type="button" data-do="call" class="round mic" aria-label="和小教练说话">${icon.mic}</button></form>
      <div class="calling">${lens||'<i class="gap"></i>'}<p class="status" role="status"></p><button data-do="call" class="hang" aria-label="挂断">${icon.close}</button></div>
    </footer>
    <input type="file" data-file="swing" accept="video/*,image/jpeg,image/png" hidden>
    <input type="file" data-file="report" accept="image/jpeg,image/png,image/webp" hidden>
  </div>`
  app=root.firstElementChild
  root.onclick=e=>{const b=e.target.closest('button');if(b)click(b).catch(err=>{b.disabled=false;say(err.message,'sorry')})}
  $('form').onsubmit=e=>{
    e.preventDefault()
    const i=e.target.elements.line,text=i.value.trim()
    if(!text)return
    i.value='';i.blur();$('form').classList.remove('typed')
    tell(text)
  }
  $('[name=line]').oninput=e=>$('form').classList.toggle('typed',!!e.target.value.trim())
  root.querySelectorAll('[data-file]').forEach(i=>i.onchange=()=>{
    const [file]=i.files
    i.value=''
    if(!file)return
    if(i.dataset.file==='swing')return swing(file)
    reportPhoto({role,esc,toast,act,refresh:async()=>say('报备好了，总部能看到。','happy'),data:club},file)
  })
  view('home')
}
const hellos=['嘿！','在呢，想练哪一拍？','点话筒，跟我说说话。']
async function click(b){
  if(b.dataset.ask)return tell(b.dataset.ask)
  if(b.closest('.chips'))return choose(b)
  switch(b.dataset.do){
    case 'call':return dial()
    case 'poke':
      if(app.dataset.state==='talk')return link.interrupt()
      if(call)return
      pose('happy',1300)
      if(app.dataset.view==='home')bubble(hellos[Math.floor(Math.random()*hellos.length)])
      return
    case 'plan':if(home.plan){planCard();return say(cheer(),'happy')}answers={...home.profile};return question(0)
    case 'again':answers={...home.profile};return question(0)
    case 'prev':return question(at-1)
    case 'finish':b.disabled=true;await finish();b.disabled=false;return
    case 'forget':Object.assign(home,await act('coach.forget'));card();return say('已经删掉了。')
    case 'snap':return role==='M002'?snapCard():cameraCard()
    case 'camera':return cameraCard()
    case 'pick':return $('[data-file=swing]').click()
    case 'report':return $('[data-file=report]').click()
    case 'log':return $('.card.history')?card():logCard()
    case 'shut':card();if(!call&&app.dataset.view==='chat')pose('listen');return
    case 'back':
      if(app.dataset.view==='home')return location.assign('/?role='+role+(member?'&member='+encodeURIComponent(member):''))
      if(call)hangup()
      return view('home')
    case 'signup':case 'cancel':{
      b.disabled=true
      const what=b.dataset.do,{status}=await act(what,{id:b.dataset.id})
      b.outerHTML=`<em>${what==='cancel'?'已取消':status==='候补'?'已排上候补':'报好了'}</em>`
      say(what==='cancel'?'好，帮你取消了。':status==='候补'?'排上候补了，有空位会补上。':'报好了！记得带拍子和水。',what==='cancel'?'':'happy')
      if(call&&!demo)link.text('我已经在屏幕上'+(what==='cancel'?'取消':'报名')+'了：'+b.dataset.name,true)
    }
  }
}
async function open(){
  root.innerHTML='<p class="boot">正在打开…</p>'
  ;[home,club]=await Promise.all([act('coach.home'),request('/api/state?role='+role+(member?'&member='+encodeURIComponent(member):''))])
  home.name=club.people.find(p=>p.id===(club.personId||role))?.name||''
  if(rehearse)home.swing=true
  demo=rehearse||!home.call.on
  link=await createLink({role,member,act,emit:receive,live:!demo})
  paint()
}
// 切到后台就挂断，不在口袋里继续收音。
document.addEventListener('visibilitychange',()=>{if(document.hidden&&call)hangup()})
open().catch(err=>{root.innerHTML=`<p class="boot">${esc(err.message)}<br><button>重新打开</button></p>`;root.querySelector('button').onclick=()=>location.reload()})
