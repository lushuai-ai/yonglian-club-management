import {activePerson,personName,reminders} from './member.js'

const beijing=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,19).replace('T',' ')
const labels={activity:'活动',training:'训练',daily:'每日'}
const paths={
  sign:'M9 3h6v4H9zM9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M8.5 14l2.5 2.5 5-5',
  close:'M6 6l12 12M6 18 18 6',
  chevron:'m6 9 6 6 6-6',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-3v6m10-6v6M3 11h18',
  locate:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 1v4m0 14v4M1 12h4m14 0h4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  check:'m4 12 5 5L20 6'
}
const icon=(key,size=17)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`

function targets(ctx){
  const {data}=ctx
  const day=beijing().slice(0,10)
  const person=activePerson(ctx)
  const find=(kind,id)=>data.attendance?.records.find(r=>r.kind===kind&&r.id===id&&r.valid&&r.person===person)
  const list=reminders(ctx).filter(e=>!e.wait).map(e=>{
    const kind=e.lesson?'training':'activity'
    const record=find(kind,e.id)
    return {...e,kind,key:`${kind}:${e.id}`,record,signed:!!(record||(e.lesson?e.member:e.checkedIn)),
      club:data.clubs.find(c=>c.id===e.clubId)?.name}
  })
  list.push({kind:'daily',key:'daily',id:day,name:'每日签到（不计活动或训练）',signed:data.daily,record:find('daily',day)})
  return list
}

export function openAttendance(ctx,kind,id){
  if(ctx.role!=='M001')return ctx.toast('请使用会员身份签到')
  if(document.querySelector('.mc-attendance[open]'))return
  const {esc}=ctx
  const rows=targets(ctx)
  const initial=kind?rows.find(r=>r.kind===kind&&(kind==='daily'||String(r.id)===String(id))):
    rows.find(r=>!r.signed)||rows[0]
  if(!initial)return ctx.toast('当前场次不可签到，请刷新后核对报名或训练通知')

  const option=r=>`<option value="${esc(r.key)}">${r.signed?'已签到 · ':''}${esc(r.name)}${r.kind==='daily'?'':` · ${esc(r.date.slice(5))} ${esc(r.time)}`}</option>`
  const choices=['activity','training'].map(k=>{
    const group=rows.filter(r=>r.kind===k)
    return group.length?`<optgroup label="${labels[k]}">${group.map(option).join('')}</optgroup>`:''
  }).join('')+option(rows.at(-1))
  const name=personName(ctx)
  const dialog=document.createElement('dialog')
  dialog.className='mc-attendance'
  dialog.setAttribute('aria-labelledby','ma-title')
  dialog.innerHTML=`<form>
    <header>
      <span class="ma-mark">${icon('sign',21)}</span><h2 id="ma-title">会员签到</h2>
      <button type="button" data-attendance-close aria-label="关闭签到">${icon('close',20)}</button>
    </header>
    <div class="ma-body">
      <div class="ma-identity">
        <label>会员姓名<input name="attendancePerson" value="${esc(name)}" readonly></label>
        <label>签到时间（北京时间）<input name="attendanceTime" readonly></label>
      </div>
      <label class="ma-select">所属活动或训练
        <span><select name="attendanceTarget" aria-describedby="ma-tip">${choices}</select>${icon('chevron')}</span>
      </label>
      <section class="ma-event" aria-live="polite"></section>
      <section class="ma-position">
        <div class="ma-line"><h3>地图定位</h3>
          <button type="button" data-locate>${icon('locate')}获取定位</button>
        </div>
        <p data-location-status role="status"></p>
        <div class="ma-map-actions" hidden>
          <button type="button" data-open-map title="打开 OpenStreetMap 并显示当前坐标">在地图中查看 ↗</button>
          <button type="button" data-clear-location>移除定位</button>
        </div>
      </section>
      <p id="ma-tip"></p>
    </div>
    <footer>
      <p role="alert" hidden></p>
      <button type="submit" data-attendance-submit></button>
    </footer>
  </form>`
  const q=selector=>dialog.querySelector(selector)
  const select=q('select'),close=q('[data-attendance-close]'),submit=q('[data-attendance-submit]')
  const time=q('[name=attendanceTime]'),error=q('[role=alert]')
  const locate=q('[data-locate]'),status=q('[data-location-status]'),actions=q('.ma-map-actions')
  let selected=initial,position=null,request=0,locating=false,busy=false
  const tick=()=>{
    const at=selected.record?.at
    time.value=selected.signed?(at?.length===10?at+'（仅日期）':at||'时间未记录'):beijing()
  }
  function buttons(){
    submit.disabled=busy||locating||selected.signed
    submit.innerHTML=busy?'正在签到…':selected.signed?`${icon('check')}已签到`:`${icon('check')}确认${labels[selected.kind]}签到`
    select.disabled=close.disabled=locate.disabled=busy
    q('[data-clear-location]').disabled=busy
    locate.innerHTML=icon('locate')+(locating?'取消定位':position?'重新定位':'获取定位')
  }
  function resetPosition(message=''){
    // getCurrentPosition cannot be aborted. Ignore late replies after changing a session.
    request++
    locating=false
    position=null
    actions.hidden=true
    status.textContent=message+(selected.place?'未定位时仅记录场次地点。':'未定位时会标记为“未定位”。')
    buttons()
  }
  function display(){
    const e=selected
    tick()
    const daily=e.kind==='daily'
    q('.ma-event').hidden=daily
    q('.ma-event').innerHTML=daily?'':`
      <div class="ma-line"><span class="ma-badge">${labels[e.kind]}${e.isSample?' · 体验场':''}</span>
        <strong>${esc(e.club)}</strong></div>
      <p>${icon('calendar')}<span>${esc(e.date)}　${esc(e.time)}</span></p>
      <p>${icon('pin')}<span data-attendance-place>${esc(e.place||'地点待定')}</span></p>`
    q('.ma-position').hidden=!!e.signed&&!e.record
    locate.hidden=!!e.signed
    q('[data-clear-location]').hidden=!!e.signed
    q('#ma-tip').textContent=rows.length===1?(e.signed?'今日已签到。':'暂无可选场次。')+'报名成功或收到训练通知后，可在这里选择场次。':
      e.signed?'已完成签到，无需重复提交。':
      daily?'每日签到只记录当天打卡。参加活动或训练请从上方选择对应场次。':
      '确认签到后，将按当前会员和所选场次记录出勤。'
    error.hidden=true
    resetPosition()
    if(e.record){
      position=e.record.location
      actions.hidden=!position
      status.textContent=position?coordinatesText(position):e.record.source==='场次地点'?'本次按场次地点签到。':'本次签到未记录定位。'
    }
  }
  function coordinatesText({latitude,longitude,accuracy}){
    return `纬度 ${latitude.toFixed(6)}　经度 ${longitude.toFixed(6)}`+(accuracy==null?'。':`　精度约 ${Math.ceil(accuracy)} 米。`)
  }
  select.value=initial.key
  select.onchange=()=>{
    selected=rows.find(r=>r.key===select.value)
    display()
  }
  locate.onclick=()=>{
    if(locating)return resetPosition()
    if(!navigator.geolocation)return resetPosition('当前浏览器不支持定位。')
    const token=++request
    const current=()=>dialog.open&&dialog.isConnected&&token===request
    locating=true
    position=null
    actions.hidden=true
    status.textContent='正在获取设备位置，请允许浏览器使用定位。'
    buttons()
    function unavailable(err){
      if(current())resetPosition(err?.code===1?'未获得定位权限。':err?.code===3?'定位超时。':'暂时无法获取位置。')
    }
    function success({coords}){
      if(!current())return
      const {latitude,longitude,accuracy}=coords
      if(![latitude,longitude,accuracy].every(Number.isFinite))return unavailable()
      locating=false
      position={latitude,longitude,accuracy}
      status.textContent=coordinatesText(position)+'确认签到将保存坐标。'
      actions.hidden=false
      buttons()
    }
    try{navigator.geolocation.getCurrentPosition(success,unavailable,{enableHighAccuracy:true,timeout:10000,maximumAge:0})}
    catch{unavailable()}
  }
  q('[data-clear-location]').onclick=()=>resetPosition()
  q('[data-open-map]').onclick=()=>{
    if(!position)return
    const lat=position.latitude.toFixed(6),lon=position.longitude.toFixed(6)
    window.open(`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`,'_blank','noopener,noreferrer')
  }
  q('form').onsubmit=async event=>{
    event.preventDefault()
    if(busy||locating||selected.signed)return
    busy=true
    error.hidden=true
    buttons()
    try{
      const result=await ctx.act('attendance.sign',{kind:selected.kind,id:selected.id,location:position})
      dialog.close()
      try{
        await ctx.refresh()
        ctx.toast(result.duplicate?'已签到，无需重复提交':`${labels[selected.kind]}签到成功`)
      }catch{ctx.toast('签到已记录，请刷新查看结果')}
    }catch(err){
      busy=false
      buttons()
      error.textContent=err.message
      error.hidden=false
    }
  }
  close.onclick=()=>dialog.close()
  dialog.oncancel=e=>{if(busy)e.preventDefault()}
  display()
  document.body.append(dialog)
  dialog.showModal()
  const timer=setInterval(tick,1000)
  dialog.onclose=()=>{
    clearInterval(timer)
    request++
    dialog.remove()
  }
}
