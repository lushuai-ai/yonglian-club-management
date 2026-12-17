import {createLink} from './ai-link.js'
import {frames} from './ai-sound.js'
import {styles,saved,keep,picture,voice} from './ai-style.js'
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
  sound:svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>'),
  log:svg('<path d="M5 5h14v11H11l-4 4v-4H5ZM9 9h6M9 12.5h4"/>'),keys:svg('<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14.5h8"/>')
}
const poses=['hello','listen','think','talk0','talk1','happy','look','sorry']
const rehearse=params.get('ai')==='demo'
let demo=true,home,club,link,app,call=false,log=[],hold,quietTimer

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
  app.toggleAttribute('data-past',log.length>0)
  if(name==='home'){app.dataset.state='';pose('hello');$('.say').textContent=greeting()}
  else down(true)
}
const greeting=()=>{
  const h=new Date(Date.now()+8*3600000).getUTCHours()
  return (h<11?'早上好':h<18?'下午好':'晚上好')+'，'+home.name+'！\n'+'今天想聊哪种球？'
}

// —— 挑小教练：第一次进来先挑，之后点「换装」再挑 ——
let who=''
const mine=()=>saved(who)||'tennis'
function dress(id){root.querySelectorAll('.coach img').forEach(i=>i.src=picture(id,i.dataset.p))}
function choose(first){
  if(call)hangup()
  const now=mine(),box=document.createElement('section')
  box.className='pick';box.setAttribute('role','dialog');box.setAttribute('aria-label','挑一个小教练')
  box.innerHTML=`<h2>${first?'先挑个小教练':'换个小教练'}</h2><p>衣服和声音不同，哪个都能教四种球</p>
    <div class="reel" tabindex="0">${styles.map(x=>`<button type="button" data-id="${x.id}" style="--bg:${x.bg}" aria-label="${x.name}"><img src="${picture(x.id,'hello')}" alt="" draggable="false"><b>${x.name}</b></button>`).join('')}</div>
    <div class="spots">${styles.map(()=>'<i></i>').join('')}</div>
    <button type="button" class="hear">${icon.sound}听听声音</button>
    <button type="button" class="take">就选他</button>${first?'':'<button type="button" class="later">不换了</button>'}`
  app.append(box)
  const reel=box.querySelector('.reel'),cards=[...reel.children],take=box.querySelector('.take')
  let at=-1
  const sample=new Audio(),hear=box.querySelector('.hear')
  const quiet=()=>{sample.pause();hear.classList.remove('on')}
  sample.onended=quiet
  hear.onclick=e=>{
    e.stopPropagation()
    if(hear.classList.contains('on'))return quiet()
    sample.src=voice(styles[at].id);hear.classList.add('on')
    sample.play().catch(()=>{quiet();toast('这个声音暂时放不出来')})
  }
  const center=i=>reel.scrollTo({left:cards[i].offsetLeft-(reel.clientWidth-cards[i].clientWidth)/2,behavior:'smooth'})
  const sync=()=>{
    const mid=reel.scrollLeft+reel.clientWidth/2
    const i=cards.reduce((best,c,n)=>Math.abs(c.offsetLeft+c.clientWidth/2-mid)<Math.abs(cards[best].offsetLeft+cards[best].clientWidth/2-mid)?n:best,0)
    if(i===at)return
    at=i
    cards.forEach((c,n)=>c.setAttribute('aria-pressed',n===i))
    box.querySelectorAll('.spots i').forEach((d,n)=>d.classList.toggle('on',n===i))
    box.style.setProperty('--now',styles[i].bg)
    quiet()
  }
  reel.addEventListener('scroll',sync,{passive:true})
  reel.onclick=e=>{e.stopPropagation();const c=e.target.closest('button');if(c)center(cards.indexOf(c))}
  box.querySelector('.later')?.addEventListener('click',e=>{e.stopPropagation();quiet();box.remove()})
  take.onclick=e=>{
    e.stopPropagation()
    const id=styles[at].id,changed=id!==now
    quiet()
    keep(who,id);dress(id)
    box.classList.add('done');setTimeout(()=>box.remove(),320)
    // 换了声音要重新接通，聊过的内容会带过去。
    if(changed)link.stop()
    if(changed&&app.dataset.view==='chat')say('换好了，接着聊。')
    pose('happy',1800)
  }
  reel.scrollLeft=cards[styles.findIndex(x=>x.id===now)].offsetLeft-(reel.clientWidth-cards[0].clientWidth)/2
  sync()
}

// —— 对话记录：一条条往下排，可以往上翻 ——
let cur=null,slots=[],pinned=true,bottom=0
const stream=()=>$('.stream')
// 会员正在往上翻时不拽回底部，只亮出「最新」按钮。
function down(force){
  const box=stream()
  if(force)pinned=true
  else if(box.scrollTop<bottom-60)pinned=false
  if(pinned){box.scrollTop=box.scrollHeight;bottom=box.scrollTop}
  app.toggleAttribute('data-up',!pinned)
}
function put(el,force){stream().append(el);down(force);return el}
function line(who,text=''){
  const p=document.createElement('p')
  p.className=who;p.textContent=text
  return p
}
function note(who,text){log.push([who,text]);if(log.length>60)log.shift()}
function say(text,face){
  if(app.dataset.view==='home')$('.say').textContent=text
  else{drop();put(line('ai',text));note('ai',text)}
  if(face)pose(face,face==='happy'||face==='sorry'?2200:0)
}
// 还没说出字的气泡直接撤掉。
function drop(){if(cur&&!cur.textContent)cur.remove();cur=null}

// —— 卡片，跟着对话排。同类只留最新一张 ——
function card(html,name){
  stream().querySelectorAll('.card.'+name).forEach(x=>x.remove())
  const box=document.createElement('section')
  box.className='card '+name;box.innerHTML=html
  return put(box,true)
}
function activityCard({intent,options}){
  if(!options?.length)return
  const ask=['signup','cancel'].includes(intent)
  card(options.map(o=>`<article><b>${esc(o.name)}</b><p>${esc(o.when)}</p>${o.trial?`<p>${esc(o.club)}，体验场</p>`:''}<p>${esc(o.place)}${o.left?'，还剩 '+o.left+' 个名额':''}</p>
    ${ask&&!(intent==='signup'&&o.mine)?`<button data-do="${intent}" data-id="${esc(o.id)}" data-name="${esc(o.name)}"${o.trial?' data-trial':''}>${intent==='cancel'?'取消报名':o.left?o.trial?'报名体验':'报名':'排候补'}</button>`:`<em>${esc(o.mine||'')}</em>`}</article>`).join(''),'activity')
}
function cameraCard(){
  view('chat')
  say('从侧面拍，我来看看。');if(!call)pose('look')
  card(`<ul class="how"><li>请人站在你侧面，离三四米</li><li>全身都拍进去</li><li>挥一拍，3 到 5 秒就够</li></ul>
    <div class="acts"><button data-do="pick">${icon.camera}拍一段</button></div>
    <p class="dim">只截几格画面发去识别，看完不保存。拍到别人，请先问一声。</p>`,'camera')
}
function snapCard(){
  view('chat');say('拍什么？');pose('look')
  card(`<div class="acts tall"><button data-do="camera">${icon.camera}看我的动作</button><button data-do="report" class="soft">${icon.camera}报备一场活动</button></div>`,'camera')
}
async function swing(file){
  view('chat')
  pose('look');say('我一格一格看，大约半分钟。')
  const box=card('<figure class="look"><p>正在截取画面</p></figure>','swing')
  try{
    const image=await frames(file)
    if(!box.isConnected)return
    $('.look').innerHTML=`<img src="${image}" alt="挥拍的几个瞬间">`
    const r=await link.swing(image)
    if(!box.isConnected)return
    const seen=r.tennis&&r.rows.some(x=>x.state!=='看不清')
    $('.look').classList.remove('look')
    box.insertAdjacentHTML('beforeend',seen?`
      <p class="what">${r.stroke?esc(r.stroke)+'，':''}先改一件事</p><p class="fix">${esc(r.fix||'动作不错，接着练')}</p>
      <ul class="rows">${r.rows.map(x=>`<li data-s="${esc(x.state)}"><b>${esc(x.name)}</b><span>${esc(x.state==='看不清'?'没拍清楚':x.note)}</span></li>`).join('')}</ul>
      ${r.drill?`<p>回去练：${esc(r.drill)}</p>`:''}<p class="dim">${r.sample?'这是示例结果，还没接 AI。':'只看了几格画面，以现场教练为准。'}</p>
      <div class="acts"><button data-do="pick" class="soft">再拍一段</button></div>`:
      `<p class="what">${r.tennis?'画面看不太清':'没看出在打网球'}</p><p>换个亮一点的地方，从侧面再拍一段。</p><div class="acts"><button data-do="pick">再拍一段</button></div>`)
    say(seen?(r.fix?'先改这一件，别的不急。':'打得不错！'):'没看清，再来一次？',seen?'happy':'sorry')
    if(seen&&call&&!demo)link.text('我刚拍了动作，最该先改的是：'+r.fix+' 练法：'+r.drill+' 用两句话讲给我听。',true)
  }catch(err){say(err.message,'sorry');card(`<div class="acts"><button data-do="pick">换一段</button></div>`,'camera')}
}
// —— AI 来的消息 ——
const status={'':'','link':'正在接通',listen:'在听，直接说',think:'想一下',talk:'点小教练就停'}
function state(value){
  app.dataset.state=value
  $('.status').textContent=status[value]
  if(value)pose({link:'hello',listen:'listen',think:'think',talk:'talk'}[value])
  if(value!=='talk')app.removeAttribute('data-open')
  if(value==='think'&&!cur){cur=put(line('ai'));cur.classList.add('dots')}
  if(value==='listen')drop()
  clearTimeout(quietTimer)
  if(value==='listen'&&call)quietTimer=setTimeout(()=>{if(call&&app.dataset.state==='listen')$('.status').textContent='我在听呢，慢慢说'},12000)
}
function receive(m){
  switch(m.type){
    case 'state':state(m.value);if(!call&&m.value==='listen')settle();break
    // 识别结果可能比回答晚到，先按说话的顺序占好位置。
    case 'heard':drop();slots.push([put(line('you')),log.push(['you',''])&&log.at(-1)]);break
    case 'you':{
      const [el,row]=slots.shift()||[]
      if(el){el.textContent=m.text;row[1]=m.text;down()}
      else{put(line('you',m.text));note('you',m.text)}
      break
    }
    case 'say':
      cur??=put(line('ai'))
      cur.classList.remove('dots')
      cur.textContent+=m.text
      down()
      break
    case 'say.end':if(cur?.textContent){note('ai',cur.textContent);cur=null}if(!call)settle();break
    case 'level':level(m.value);break
    case 'card':
      if(m.card==='activity')activityCard(m)
      if(m.card==='camera')cameraCard()
      break
    case 'end':if(call)hangup();say(m.reason,'sorry');break
  }
}
// 打字时没有在听，说完就站好。
function settle(){drop();app.dataset.state='';app.removeAttribute('data-open');level(0);pose('listen')}
async function dial(){
  if(call)return hangup()
  call=true;app.dataset.call=1
  view('chat');state('link')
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
  if(cur?.textContent)note('ai',cur.textContent)
  drop();slots=[]
  pose('hello')
}
function tell(text){
  if(app.dataset.view==='home')view('chat')
  if(cur?.textContent)note('ai',cur.textContent)
  drop()
  put(line('you',text),true);note('you',text)
  state('think')
  link.text(text)
}

// —— 页面 ——
function paint(){
  const asks=[['网球正手老下网怎么办',''],['羽毛球打不到后场',''],home.swing?['看看我的动作','camera']:['乒乓球接发球老出台',''],role==='M001'?['这周有什么活动','']:['报备一场活动','report']]
  // 没接看图模型时，会员没有可拍的，负责人的相机直接用来报备。
  const snap=home.swing?'snap':role==='M002'?'report':''
  const lens=snap?`<button type="button" data-do="${snap}" class="round" aria-label="${snap==='report'?'拍照报备活动':'拍照或选视频'}">${icon.camera}</button>`:''
  root.innerHTML=`<div class="app" data-view="home" data-pose="hello">
    <div class="court"></div>
    <header><button data-do="back" aria-label="返回">${icon.back}</button><h1>小教练</h1>${demo?'<small>示范对话</small>':role==='M002'?`<small>今日语音 ${home.call.spent.toFixed(2)} / ${home.call.limit} 元</small>`:''}<button data-do="dress" class="dress">换装</button><button data-do="log" class="log-btn" aria-label="刚才聊的">${icon.log}</button></header>
    <main>
      <button class="coach" data-do="poke" aria-label="小教练"><i class="ring"></i><i class="shade"></i>${poses.map(p=>`<img src="${picture(mine(),p)}" data-p="${p}" alt="" draggable="false">`).join('')}</button>
      <div class="words"><p class="say"></p></div>
      <div class="stream" aria-live="polite" tabindex="0" aria-label="对话记录"></div>
      <button class="latest" data-do="latest">↓ 最新</button>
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
  stream().addEventListener('scroll',()=>{const b=stream();pinned=b.scrollHeight-b.scrollTop-b.clientHeight<60;app.toggleAttribute('data-up',!pinned)},{passive:true})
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
  if(!saved(who))choose(true)
}
const hellos=['嘿！','在呢，想聊哪种球？','点话筒，跟我说说话。']
async function click(b){
  if(b.dataset.ask)return tell(b.dataset.ask)
  switch(b.dataset.do){
    case 'call':return dial()
    case 'poke':
      if(app.dataset.state==='talk')return link.interrupt()
      if(call)return
      pose('happy',1300)
      if(app.dataset.view==='home')$('.say').textContent=hellos[Math.floor(Math.random()*hellos.length)]
      return
    case 'snap':return role==='M002'?snapCard():cameraCard()
    case 'camera':return cameraCard()
    case 'pick':return $('[data-file=swing]').click()
    case 'report':return $('[data-file=report]').click()
    case 'log':view('chat');pose('listen');return
    case 'dress':return choose()
    case 'latest':return down(true)
    case 'back':
      if(app.dataset.view==='home')return location.assign('/?role='+role+(member?'&member='+encodeURIComponent(member):''))
      if(call)hangup()
      return view('home')
    case 'signup':case 'cancel':{
      b.disabled=true
      const what=b.dataset.do,{status}=await act(what,{id:b.dataset.id,...(what==='signup'&&'trial' in b.dataset?{trial:true}:{})})
      b.outerHTML=`<em>${what==='cancel'?'已取消':status==='候补'?'已排上候补':'报好了'}</em>`
      say(what==='cancel'?'好，帮你取消了。':status==='候补'?'排上候补了，有空位会补上。':'报好了！记得带水。',what==='cancel'?'':'happy')
      if(call&&!demo)link.text('我已经在屏幕上'+(what==='cancel'?'取消':'报名')+'了：'+b.dataset.name,true)
    }
  }
}
async function open(){
  root.innerHTML='<p class="boot">正在打开…</p>'
  ;[home,club]=await Promise.all([act('coach.home'),request('/api/state?role='+role+(member?'&member='+encodeURIComponent(member):''))])
  who=club.personId||role
  home.name=club.people.find(p=>p.id===(club.personId||role))?.name||''
  if(rehearse)home.swing=true
  demo=rehearse||!home.call.on
  link=await createLink({role,member,act,emit:receive,style:mine,past:()=>log.filter(x=>x[1]).slice(-12),live:!demo})
  paint()
}
// 切到后台就挂断，不在口袋里继续收音。
document.addEventListener('visibilitychange',()=>{if(document.hidden&&call)hangup()})
open().catch(err=>{root.innerHTML=`<p class="boot">${esc(err.message)}<br><button>重新打开</button></p>`;root.querySelector('button').onclick=()=>location.reload()})
