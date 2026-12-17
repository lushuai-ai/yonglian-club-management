const root=document.querySelector('#app')
const dialog=document.querySelector('#switcher'), notice=document.querySelector('#notice')
const params=new URLSearchParams(location.search)
const role=params.get('role')?.match(/^M00[124]$/)?.[0]||'M001'
const demoMember=role==='M001'?params.get('member')||undefined:undefined
const esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const money=x=>x==null?'未填':(x/100).toLocaleString('zh-CN',{maximumFractionDigits:2})
let roles,timer,revision=0
function toast(msg){
  clearTimeout(timer)
  notice.textContent=msg
  notice.hidden=false
  timer=setTimeout(()=>notice.hidden=true,3400)
}
async function request(url,options){
  let res
  try{res=await fetch(url,options)}catch{throw Error('无法连接本机服务，请检查服务是否启动')}
  const data=await res.json()
  if(!res.ok) throw Object.assign(Error(data.error||'请求失败，请刷新后重试'),{status:res.status})
  return data
}
// Let other windows in the same browser see changes without discarding edits.
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('yl-demo'):null
async function act(action,payload={}){
  const result=await request(action==='notice.parse'?'/api/notice':'/api/act',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,action,role,demoMember})})
  if(['notice.parse','publicity.preview','roster.view','honor.view','certificate.view'].includes(action))return result
  if(!/^(local\.|model\.|voice\.|photo\.read|coach\.(home|swing))/.test(action)&&!['summary','plan','viewCertificate','coachProof.view','coach.ask','leisure.image','leisure.view','eventFile','poster','venue.read','venue.orders','venue.check','merit.board'].includes(action))channel?.postMessage(action.startsWith('venue.')?'venue.updated':'changed')
  return result
}
let pending=false
function reconcile(){
  if(pending&&current?.preserveLedger?.()){
    refresh().catch(e=>toast(e.message))
    return
  }
  if(!pending || !roles || document.querySelector('dialog[open],details[open]:not(.mc-point-log,.mc-mark-log,.mc-extra),.yl-main textarea:not(.ac-form textarea,.cj-review textarea),.yl-main input[name="date"],.yl-main input:focus,.yl-main select:focus,:is(.yr-board,.ca-board) :is(input,select):focus'))return
  pending=false
  refresh().catch(e=>toast(e.message))
}
channel?.addEventListener('message',()=>{pending=true;reconcile()})
document.addEventListener('close',reconcile,true)
// Separate browsers do not share BroadcastChannel. Check only a small version
// token, and leave any currently edited forms or open review drawers alone.
let checking=false
async function checkForUpdates(){
  if(checking||document.hidden||!current?.data?.revision)return
  checking=true
  try{
    const {revision:latest}=await request('/api/revision')
    // A scheduled start or finish changes the leader's lists without a database write.
    const boundary=root.querySelector('[data-schedule-change]')?.dataset.scheduleChange
    if(boundary&&Date.now()>=Number(boundary))pending=true
    if(current.data.revision!==latest){
      pending=true
      document.dispatchEvent(new CustomEvent('yl-revision',{detail:latest}))
      for(const form of document.querySelectorAll('[data-booking]')){
        form.dispatchEvent(new CustomEvent('booking-revision',{detail:latest}))
      }
    }
    reconcile()
  }catch{
    // Keep the existing screen visible during a service restart.
  }finally{checking=false}
}
window.addEventListener('focus',checkForUpdates)
document.addEventListener('visibilitychange',checkForUpdates)
setInterval(checkForUpdates,1500)
const displayName=()=>current?.data.people.find(p=>p.id===current.personId)?.name||roles[role].name
const roleButton=()=>`<button type="button" class="role-switch" data-role-switch aria-label="切换角色，当前${esc(roles[role].label)} · ${esc(displayName())}" aria-haspopup="dialog"><span class="face">${esc(displayName()[0])}</span>${role==='M002'?'负责人':esc(roles[role].label)}模式<svg width="12" height="12" viewBox="0 0 12 12"><path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`
const closeButton='<button class="sw-close" data-dismiss aria-label="关闭">×</button>'
function choose(){
  const choices=Object.entries(roles).map(([id,r])=>{
    const active=id===role
    const name=active?displayName():r.name
    const person=active?current.personId:id
    return `<button class="sw-choice" data-user="${id}" aria-current="${active}"><span class="face">${esc(name[0])}</span><strong>${esc(r.label)}<small>${esc(name)} · ${esc(person)}</small></strong>${active?'当前':'→'}</button>`
  })
  dialog.innerHTML=closeButton+`<h2>切换演示身份</h2><p>本机演示 · 会员、负责人和管理员共用一份数据</p>`+
    choices.join('')+
    `<button data-choose-member class="sw-local">按俱乐部切换会员　→</button>
    <button data-module="identity" class="sw-local">登录联调与站内消息</button><div class="sw-footer"><button data-reload>刷新数据</button>${role==='M004'?'<button class="sw-danger" data-reset>恢复初始样本</button>':''}</div>`
  if(!dialog.open)dialog.showModal()
}
function chooseMember(){
  const {people,memberships,clubs}=current.data
  const teams=new Map(clubs.map(c=>[c.id,c.name]))
  const byId=new Map()
  for(const m of memberships){
    if(!byId.has(m.person_id))byId.set(m.person_id,new Set())
    byId.get(m.person_id).add(m.club_id)
  }
  const members=people.filter(p=>byId.has(p.id)&&(p.id==='M001'||!Object.hasOwn(roles,p.id)))
  dialog.innerHTML=closeButton+`<h2>切换演示会员</h2><p>选择会员后，按本人的会籍查看活动和训练。</p>
    <div class="sw-pick">
      <select aria-label="按俱乐部选会员" name="demoClub"><option value="">全部俱乐部</option>${clubs.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
      <input type="search" aria-label="搜索姓名或会员编号" placeholder="搜索姓名或会员编号" name="demoSearch">
      <div class="sw-members"></div>
    </div><div class="sw-footer"><button data-back-roles>返回角色选择</button></div>`
  const select=dialog.querySelector('select'),search=dialog.querySelector('input'),list=dialog.querySelector('.sw-members')
  function render(){
    const term=search.value.trim().toLowerCase()
    const items=members.filter(p=>(!select.value||byId.get(p.id).has(select.value))&&
      (p.name.toLowerCase().includes(term)||p.id.toLowerCase().includes(term)))
    list.innerHTML=items.map(p=>{
      const active=p.id===current.personId
      const clubs=[...byId.get(p.id)].map(id=>teams.get(id)).join('、')
      return `<button class="sw-choice" aria-current="${active}" data-member="${esc(p.id)}"><strong>${esc(p.name)} · ${esc(p.id)}<small>${esc(clubs)}</small></strong>${active?'当前':'→'}</button>`
    }).join('')||'<p>没有符合条件的演示会员</p>'
    list.scrollTop=0
  }
  select.onchange=search.oninput=render
  render()
  select.focus()
}
document.addEventListener('click',e=>{if(e.target.closest('[data-role-switch]'))choose()})
dialog.addEventListener('click',async e=>{
  const button=e.target.closest('button')
  if(!button)return
  const b=button.dataset
  if('chooseMember' in b)return chooseMember()
  if('backRoles' in b)return choose()
  if(b.member)location.assign('/?role=M001'+(b.member==='M001'?'':'&member='+encodeURIComponent(b.member)))
  if(b.user===role)return dialog.close()
  if(b.user)location.assign('/?role='+b.user)
  if('reload' in b)location.reload()
  if('dismiss' in b)dialog.close()
  if('reset' in b)dialog.innerHTML='<h2>恢复初始样本？</h2><p>这会清空本机演示中新增的业务记录，包括 AI 教练个人资料、俱乐部资料修改、入会申请、试导入会籍、供应商报价、场地预约、动态、训练、课时核对记录、证书和图片。原始台账保持不变。其他窗口请刷新。</p><div class="sw-footer"><button data-dismiss>取消</button><button class="sw-danger" data-confirm>确认恢复</button></div>'
  if('confirm' in b){
    try{button.disabled=true;await act('reset',{confirm:'RESET'});location.reload()}
    catch(err){dialog.close();toast(err.message)}
  }
})
const venueModule=key=>key==='venues'||key==='localVenues'
const venueAccess=role==='M002'||role==='M004'
const fresh=async()=>{
  try{
    const data=await request('/api/state?role='+role+(demoMember?'&member='+encodeURIComponent(demoMember):''))
    if(demoMember&&data.personId!==demoMember)throw new Error('会员身份已变化，请重新选择')
    return data
  }catch(err){
    if(demoMember&&err.status===403)location.replace('/?role=M001')
    throw err
  }
}
let current
async function editClubProfile(clubId){
  if(role!=='M002'&&role!=='M004')return toast('仅俱乐部负责人和后台管理员可修改资料')
  const [editor,data]=await Promise.all([import('./club-profile-editor.js'),fresh()])
  return editor.openClubProfile({...current,data},clubId)
}
async function openAttendance(kind,id,host=current){
  if(!['M001','M002'].includes(role))return
  try{
    const [form,data]=await Promise.all([import('./attendance.js'),fresh()])
    form.openAttendance({...host,data},kind,id)
  }catch(err){host.toast(err.message)}
}
document.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-module]')
  if(!btn||!current||btn.disabled)return
  e.preventDefault()
  const section=role==='M002'&&btn.dataset.module==='localVenues'?'venues':btn.dataset.module
  if(venueModule(section)&&!venueAccess)return toast('场地预约仅对俱乐部负责人开放')
  const ctx={...current,official:!!document.querySelector('[data-source=official][aria-pressed=true]')}
  btn.disabled=true
  try{
    if(['sessions','trainingApply','trainingReview'].includes(section))await (await import('./training.js')).openTraining(ctx,section,btn.dataset)
    else if(section==='clubJoin'&&role==='M001')await (await import('./club-join.js')).openClubJoin(ctx)
    else if(section==='clubProfile')await editClubProfile(btn.dataset.id)
    else if(section==='attendanceLog'&&role==='M002')await (await import('./attendance-log.js')).openAttendanceLog(ctx,btn.dataset.year)
    else if(section==='excellence'&&role==='M004')await (await import('./excellence.js')).openExcellence(ctx)
    else if(section==='venues')await (await import('./venue.js')).openVenue(ctx)
    else if(['localVenues','feed'].includes(section))await (await import('./leisure.js')).openLeisure(ctx,section)
    else await (await import('./tools.js')).openTool(ctx,section,btn.dataset.id)
  }catch(err){toast(err.message)}
  finally{btn.disabled=false}
})
async function refresh(){
  pending=false
  const version=++revision
  const data=await fresh()
  if(version!==revision)return
  roles=data.roles
  const admin=role==='M004'
  document.body.className=admin?'admin':'mobile'
  document.title='永联文体俱乐部 · '+roles[role].label
  const ctx=current={role,personId:data.personId||role,roles,data,act,refresh,fresh,esc,money,toast,roleButton,openAttendance}
  if(admin){
    const mod=await import('./admin.js')
    mod.renderAdmin(root,ctx)
  }else{
    const mod=await import('./mobile.js')
    mod.renderMobile(root,ctx)
    if(role==='M001')(await import('./guide.js')).mountGuide(ctx)
    if(role==='M002')(await import('./photo.js')).mountPhoto(ctx)
  }
}
if(role==='M004')window.addEventListener('popstate',()=>{
  document.querySelector('.yx-import[open]')?.close()
  refresh().catch(e=>toast(e.message))
})
refresh().then(()=>{
  const requested=params.get('panel')
  const panel=role==='M004'&&['coaches','contracts'].includes(requested)?'suppliers':
    role==='M002'&&requested==='localVenues'?'venues':requested
  if(role==='M001'&&panel==='agenda')root.querySelector('[data-do=agenda]')?.click()
  if(role==='M001'&&panel==='training')root.querySelector('[data-do=recentTraining]')?.click()
  if(role==='M004'&&['training','attendanceLog'].includes(panel)){
    const statsUrl=new URL(location.href)
    statsUrl.searchParams.set('panel','training')
    return import('./training.js').then(({openTraining})=>openTraining({...current},'sessions',{
      statsMonth:params.get('month')||'',statsClub:params.get('club')||'',statsUrl
    }))
  }
  if(panel==='attendance')return openAttendance()
  if(role==='M002'&&panel==='activityApply')root.querySelector('[data-do=create]')?.click()
  if(panel==='clubJoin'&&role==='M001')root.querySelector('[data-module=clubJoin]')?.click()
  if(panel==='clubProfile')return editClubProfile(params.get('club')||current.data.managedClubId).catch(err=>toast(err.message))
  if(venueModule(panel)&&!venueAccess)return toast('场地预约仅对俱乐部负责人开放')
  if(panel==='localVenues')return import('./leisure.js').then(m=>m.openLeisure(current,panel))
  const modules=role==='M004'?['sessions','trainingReview','suppliers','model','venues','excellence']:['sessions',...(role==='M002'?['trainingApply','attendanceLog','venues']:[])]
  if(modules.includes(panel))root.querySelector('[data-module="'+panel+'"]')?.click()
  if(role==='M004'&&['wallet','review','settlement','calendar','media'].includes(panel))root.querySelector('[data-open="'+panel+'"]')?.click()
  if(role==='M004'&&panel==='settlement'&&params.get('tab')==='fees')root.querySelector('.yd-drawer [data-filter="fees"]')?.click()
}).catch(e=>{
  console.error(e)
  root.innerHTML='<div class="sw-cover">'+(roles?roleButton():'')+'<h1>永联文体俱乐部</h1><p>页面加载失败，请刷新重试</p><button id="retry">重新加载</button></div>'
  document.getElementById('retry').onclick=()=>location.reload()
})
