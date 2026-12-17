// The mini-program share token is copied literally. It is not an HTTP address.
const share='#小程序://永联文体馆/1J4raupRcs5DMxI'
const sports=['羽毛球','篮球','乒乓球','桌球','健身房','射击','游泳','课程']
const offset=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10)
const stamp=t=>Date.parse(t.replace(' ','T')+'+08:00')
const china=t=>new Date(t+8*3600000).toISOString().slice(0,16).replace('T',' ')
const shortDate=date=>date.slice(5,10).replace('-','/')
const tab=(attr,id,txt,on)=>'<button type="button" data-'+attr+'="'+id+'" aria-pressed="'+on+'">'+txt+'</button>'
export async function openVenue(ctx,formDate,{fromApplication=false}={}){
  if(ctx.role==='M002'&&!fromApplication){
    const {openBoard}=await import('./venue-board.js')
    return openBoard(ctx,formDate||new URLSearchParams(location.search).get('date'),date=>openWechat(ctx,date,false))
  }
  return openWechat(ctx,formDate,fromApplication)
}
async function openWechat(ctx,formDate,fromApplication){
  const {act,esc,role}=ctx
  const admin=role==='M004',leader=role==='M002'
  if(!leader&&!admin)return ctx.toast('场地预约由俱乐部负责人办理')
  const readOnly=leader&&!fromApplication
  const d=document.createElement('dialog')
  d.className=leader?'wv wv-page':'wv'
  d.setAttribute('aria-label','永联文体馆场次')
  document.body.append(d)
  d.innerHTML=`<header>${leader?'<button data-wv="close">‹ 返回</button>':''}<div><h2>永联文体馆</h2><p>微信小程序场次 · 北京时间</p></div>
    <button data-wv="reload">刷新记录</button>${admin?'<button data-wv="close" aria-label="关闭" class="wv-x">×</button>':''}</header>
    <section class="wv-scroll"><div class="wv-view"></div></section>
    <footer><div class="wv-selected"></div><div class="wv-foot"></div>
      <div class="wv-guide" hidden><label>复制后到微信打开，也可直接搜索「永联文体馆」<input aria-label="小程序链接" value="${share}" readonly></label>
        <div data-guide></div></div><div role="status" aria-live="polite"></div></footer>`
  const $=s=>d.querySelector(s), view=$('.wv-view'), scroll=$('.wv-scroll'), msg=$('[role=status]')
  const params=new URLSearchParams(location.search)
  let sport=sports.includes(params.get('sport'))?params.get('sport'):'羽毛球',period='',only=false,pick=null
  let data,loading=false,timer,serverSkew=0,mode='browse',sending=false
  let orders=[],ordersReady=false,fromTop=0,editing=false
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('yl-demo'):null
  const now=()=>china(Date.now()+serverSkew)
  const today=()=>now().slice(0,10)
  const isPast=r=>data.date+' '+r.start<=now()
  const connected=()=>data.source==='live'||data.source==='sandbox'
  const available=r=>r.status==='可约'&&r.remaining!==0&&!isPast(r)
  const older=r=>!connected()&&(data.source==='offline'||Date.now()+serverSkew-stamp(r.checkedAt)>30*60*1000)
  const writable=()=>leader&&fromApplication&&connected()&&data.canBook===true
  const booked=()=>pick&&orders.find(o=>o.source===data.source&&o.date===data.date&&
    ['待确认','已确认','待支付'].includes(o.status)&&['sport','court','start','end'].every(k=>o[k]===pick[k]))
  const bookable=()=>writable()&&ordersReady&&pick&&available(pick)&&pick.slotId&&pick.quote&&!booked()
  const timeOf=r=>esc(r.start)+'–'+esc(r.end)
  const action=(name,label,style='')=>`<button type="button" data-wv="${name}" class="${style}">${label}</button>`
  function source(){
    const label={manual:'场馆接口待接入',offline:'场馆连接中断',sandbox:'联调沙箱 · 不占微信名额',live:'场馆接口'}[data.source]||'场馆接口待接入'
    const info=connected()?(writable()?'每 30 秒更新余量':'仅查询 · 每 30 秒更新余量'):
      data.source==='offline'?'历史记录仅供参考，已暂停下单':admin?'人工核对 · 请对照微信小程序更新场次':readOnly?'人工核对 · 非实时余量':'人工核对 · 请在微信完成预订'
    const link=leader?action('orders','我的预约'):''
    return `<section class="wv-connect ${data.source==='live'?'wv-on':''}"><div><strong>${label}</strong>
      <small>${info}</small>${data.notice?'<small>'+esc(data.notice)+'</small>':''}</div>${link}</section>`
  }
  function footer(){
    const summary=$('.wv-selected'),bar=$('.wv-foot')
    summary.innerHTML=''
    if(mode!=='browse'){
      $('.wv-guide').hidden=true
      bar.innerHTML=action('browse',mode==='review'?'返回修改':readOnly?'返回场次':'返回选场')+
        (mode==='review'?action('book',data.source==='sandbox'?'确认联调预约':'确认提交预约','wv-primary'):'')
      return
    }
    const which=pick?esc(pick.court.includes(sport)?pick.court:sport+' · '+pick.court)+' · '+timeOf(pick):esc(sport)
    let note='在微信选择相同日期和场次，以小程序确认为准'
    if(admin){
      note='场馆管理 · 仅俱乐部负责人可订场'
      bar.innerHTML=connected()?'':action('copy','复制核对链接')
    }else if(readOnly){
      note='此处仅供查询，请在训练申请中预约场地。活动方案不占用场地。'
      bar.innerHTML=''
    }else if(writable()){
      $('.wv-guide').hidden=true
      const existing=booked()
      note=!ordersReady?'未能核对已有订单，请刷新后操作':existing?'已有同场次订单 · '+esc(existing.status):
        !pick?'选择一个可约场地查看费用':!bookable()?'此场次暂不支持在线预约':
        (pick.price?esc(pick.price)+' · ':'')+(data.source==='sandbox'?'联调订单不会占用微信名额':'场馆确认后才算占位')
      bar.innerHTML=existing?action('orders','查看订单','wv-primary'):bookable()?action('review','核对预约','wv-primary'):''
    }else{
      bar.innerHTML=action('how','如何预订')+action('copy','复制小程序链接')
    }
    summary.innerHTML=`<strong>${shortDate(data.date)}　${which}</strong><small>${note}</small>`
    $('[data-guide]').textContent=admin?'请核对所选日期的场次、余量和价格。':sport==='课程'?'进入底部「预约」，选择日期和课程。':sport==='游泳'?'在首页点「游泳」，查看门票列表。':'在首页点「'+sport+'」，选择日期、场地与时段，核对后在小程序提交。'
  }
  function review(){
    const test=data.source==='sandbox'
    return `<section class="wv-sheet">
      <h3>${test?'核对联调预约':'核对预约信息'}</h3>
      <dl>${[['项目',sport],['场地',pick.court],['预约日期',data.date],['北京时间',pick.start+'–'+pick.end],
        ['剩余名额',pick.remaining??'场馆未提供数量'],['预约数量',1],['金额',pick.price||'场馆未提供']].map(([k,v])=>
         '<div><dt>'+k+'</dt><dd>'+esc(v)+'</dd></div>').join('')}</dl>
      <p class="wv-warning">${test?'仅用于接口联调，不会向微信小程序下单或占位。':'将向场馆提交预约。场馆确认前不算占位，本端不会自动扣款。'}</p>
    </section>`
  }
  function orderList(){
    const hints={
      '待确认':'场馆尚未确认占位，请查询状态，勿重复提交。',
      '待支付':'请在原微信小程序完成支付，是否占位以场馆订单为准。本端未扣款。',
      '已确认':'场馆已确认占位，请核对场馆订单号。',
      '已取消':'此预约已取消。','已过期':'此预约已过期。','未成功':'未预约成功，请重新核对场次。'
    }
    const cards=orders.map((o,i)=>{
      const test=o.source==='sandbox'
      const hint=test?'联调记录，不占用微信场次，不产生支付。'+(o.status==='待确认'?'请先查单，勿重复提交。':''):hints[o.status]
      return `<section class="wv-sheet wv-order">
        <div class="wv-head"><h3>${esc(o.sport)} · ${esc(o.court)}</h3>
          <b class="${o.status==='已确认'?'wv-ok':'wv-mark'}">${test?'联调 · ':''}${esc(o.status)}</b></div>
        <strong>${esc(o.date)}　${timeOf(o)}${o.price?'　'+esc(o.price):''}</strong>
        <p>${o.reference?'场馆订单号　'+esc(o.reference):'请求编号　'+esc(o.requestId)}</p>
        <p class="wv-warning">${hint||'请向场馆核对订单状态。'}</p>
        <div class="wv-head"><small>${o.updatedAt?esc(o.updatedAt)+' 更新':''}</small>
          <button data-wv="check" data-index="${i}">查询状态</button></div>
      </section>`
    }).join('')
    return '<h3>我的预约</h3>'+(cards||'<div class="wv-blank">'+(ordersReady?'当前没有预约记录':'无法读取预约记录，请刷新重试')+'</div>')
  }
  function render(){
    if(!data||!d.open)return
    $('[data-wv=reload]').textContent=mode==='orders'?'刷新订单':connected()?'刷新余量':'刷新记录'
    if(mode==='review'&&!bookable())mode='browse'
    footer()
    if(mode!=='browse'){
      view.innerHTML=mode==='review'?review():orderList()
      return
    }
    const all=data.records,rows=all.filter(r=>r.sport===sport)
    const stale=rows.length&&older(rows[0])
    const slots=[...new Set(rows.map(r=>r.start))].sort()
    const visible=slots.filter(t=>!period||(period==='上午'?t<'12:00':period==='下午'?t>='12:00'&&t<'18:00':t>='18:00'))
    const zone=r=>r.court.startsWith('南')?0:1
    const group=t=>rows.filter(r=>r.start===t).sort((a,b)=>zone(a)-zone(b)||a.court.localeCompare(b.court,'zh-CN',{numeric:true}))
    const shown=visible.filter(t=>!only||group(t).some(available))
    const count=slots.filter(t=>group(t).some(available)).length
    const refreshed=esc((rows[0]?.checkedAt||data.now).slice(5))
    const status=connected()?refreshed+' 更新':rows.length?
      `<span class="wv-mark">${data.source==='offline'?'历史记录':stale?'已超过 30 分钟，请复核':'人工核对 · 非实时'}</span> ${refreshed} 更新`:'暂未核对 · 请到微信查询'
    const days=['今天','明天','后天'].map((name,i)=>{
      const date=offset(today(),i)
      return tab('day',date,name+' '+shortDate(date),date===data.date)
    }).join('')
    const grid=sports.map(name=>{
      const subset=all.filter(r=>r.sport===name),n=new Set(subset.filter(available).map(r=>r.start)).size
      const desc=!subset.length?(connected()?'暂无场次':name==='游泳'?'门票列表':'待核对'):!n?'暂无可约':(older(subset[0])?'曾可约 ':'可约 ')+n+' 档'
      return tab('sport',name,'<b>'+name+'</b><small>'+desc+'</small>',name===sport)
    }).join('')
    function timeRow(t){
      const records=group(t),free=records.filter(available),past=isPast(records[0])
      const countText=past?'已开始或已过':!free.length?'暂无可约':(connected()?'可约 ':stale?'上次可约 ':'核对时可约 ')+free.length+' 项'
      const buttons=records.map(r=>{
        if(only&&!available(r))return ''
        const caption=esc(r.court)+(r.remaining!=null&&available(r)?' · 余 '+esc(r.remaining)+(connected()?'':' 人'):'')+
          (sport==='课程'||connected()?' · 至 '+esc(r.end):'')+(r.price?' · '+esc(r.price):'')
        const matrix=!['课程','健身房','游泳'].includes(sport)&&!r.price&&r.remaining==null&&r.court.length<=5
        return `<button type="button" data-court="${all.indexOf(r)}" ${matrix?'data-matrix':''} aria-pressed="${pick===r}" ${available(r)?'':'disabled'}>
        ${caption}${!available(r)&&!past?'<small> '+esc(r.status)+'</small>':''}</button>`
      }).join('')
      return `<article><div class="wv-time"><b>${esc(t)}</b><small>${countText}</small></div><div class="wv-courts">${buttons}</div></article>`
    }
    const hint=admin?(connected()?'场次与余量由场馆同步。':'请对照小程序核对日期、场地、时段及余量。'):readOnly?'场次与余量以永联文体馆微信小程序为准。':connected()?'场次与余量可能变化，提交时会重新核对。':sport==='游泳'?'小程序首页「游泳」进入门票列表，请在微信查看票种和余量。':
      sport==='课程'?'会员专属团课请在微信小程序底部「预约」中查询。':'请从微信小程序首页点「'+sport+'」，核对当日时段。'
    const empty=connected()?'所选时间没有符合条件的场次':!rows.length?'这天还没有核对记录':only?'所选时间暂无已核对的可约场次':'所选时间没有核对记录'
    view.innerHTML=source()+`
    <div class="wv-days">${days}<label class="wv-date"><input type="date" aria-label="预约日期" value="${data.date}" min="2000-01-01" max="2099-12-31"></label></div>
    <div class="wv-sports">${grid}</div>
    <section class="wv-results${stale?' wv-old':''}">
      <div class="wv-head"><h3>${esc(sport)} <span>${shortDate(data.date)}</span></h3>
      ${admin&&!connected()?'<button data-wv="edit">核对并更新场次</button>':rows.length?'<span>'+(connected()?'可约 ':'核对时可约 ')+count+' 档</span>':''}</div>
      <p class="wv-source">${status}</p>
      ${rows.length?`<div class="wv-filter">${['','上午','下午','晚上'].map(n=>tab('period',n,n||'全天',period===n)).join('')}
      <label><input type="checkbox" data-only ${only?'checked':''}> 只看可约</label></div>`:''}
      ${shown.length?shown.map(timeRow).join(''):'<div class="wv-blank"><b>'+empty+'</b><p>'+hint+'</p></div>'}
      ${shown.length?'<p class="wv-tip">'+hint+(connected()?'':' 仅列出已核对时段，未显示的场次状态未知。')+'</p>':''}
    </section>
    ${admin?'<button class="wv-demo" data-wv="demo">本地场馆管理 · 不会提交微信预约 →</button>':''}`
  }
  function enter(next){
    if(mode==='browse')fromTop=scroll.scrollTop
    mode=next
    render()
    scroll.scrollTop=next==='browse'?fromTop:0
  }
  async function syncOrders(){
    try{
      const {orders:list}=await act('venue.orders')
      // A dropped browser response is not a rejection. Keep the request ID
      // available for explicit lookup until the server supplies its outcome.
      const pending=orders.filter(o=>o.unknown&&!list.some(r=>r.requestId===o.requestId))
      orders=[...pending,...list]
      ordersReady=true
    }catch(e){
      ordersReady=false
      msg.textContent='订单列表读取失败，请刷新核对。'
    }
  }
  async function read(date,message='',quiet=false){
    if(loading||sending||!d.open)return
    loading=true
    const submit=$('[data-wv=book]')
    if(submit)submit.disabled=true
    if(!quiet)msg.textContent='正在查询场次…'
    try{
      const result=await act('venue.read',date?{date}:{})
      if(!d.open)return
      const same=data?.date===result.date
      const previous=data?.source
      serverSkew=stamp(result.now)-Date.now()
      if(!same){period='';scroll.scrollTop=0;pick=null}
      data={source:'manual',...result}
      msg.textContent=message
      if(leader&&(connected()||data.source==='offline'))await syncOrders()
      if(pick){
        const keys=['slotId','sport','court','start','end','remaining','price']
        const updated=data.records.find(r=>keys.every(k=>r[k]===pick[k]))
        pick=previous===data.source&&updated&&available(updated)?updated:null
        if(!pick)msg.textContent='场次、价格或余量有变化，请重新核对。'
      }
    }catch(e){
      pick=null
      if(data)data={...data,source:'offline',canBook:false,notice:''}
      msg.textContent=e.message
    }finally{
      loading=false
      render()
    }
  }
  async function showOrders(){
    loading=true
    msg.textContent='正在查询订单…'
    await syncOrders()
    loading=false
    if(ordersReady)msg.textContent=''
    enter('orders')
  }
  async function checkOrder(i){
    const target=orders[i]
    if(!target)return
    loading=true
    msg.textContent='正在核对订单状态…'
    try{
      const {order}=await act('venue.check',{requestId:target.requestId})
      orders[i]=order
      msg.textContent='最新订单状态 · '+order.status
    }catch(e){
      if(target.unknown&&e.status===404){
        orders.splice(i,1)
        msg.textContent='未查到该请求，请先向场馆核实再预约。'
      }else msg.textContent='暂时无法核对订单，显示上次结果，请勿重复提交。'
    }finally{loading=false;render()}
  }
  async function submitOrder(){
    if(mode!=='review'||!bookable()||sending){render();return}
    const requestId=crypto.randomUUID()
    const {slotId,quote,court,start,end,price}=pick
    const {date,source}=data
    sending=true
    d.querySelectorAll('button').forEach(b=>b.disabled=true)
    msg.textContent='正在提交预约，请勿重复操作…'
    try{
      const {order}=await act('venue.book',{date,slotId,quote,requestId})
      if(!order?.status)throw Error('场馆未返回预约结果')
      orders.unshift(order)
      msg.textContent=order.status==='待确认'?'尚未确认占位，请先查询状态。':''
    }catch(e){
      if(e.status>=400&&e.status<500){
        pick=null
        mode='browse'
        sending=false
        return await read(date,e.message)
      }
      orders.unshift({date,source,sport,court,start,end,price,requestId,status:'待确认',unknown:true})
      msg.textContent='提交结果未返回，请查询该笔订单，勿重复提交。'
    }finally{
      sending=false
      d.querySelectorAll('header button').forEach(b=>b.disabled=false)
    }
    pick=null
    enter('orders')
  }
  function showHelp(){
    $('.wv-guide').hidden=false
    footer()
  }
  d.addEventListener('click',async e=>{
    const btn=e.target.closest('button')
    if(!btn||btn.disabled||sending)return
    const {wv,day,period:range,sport:project,court}=btn.dataset
    if(wv==='close')return d.close()
    if(loading)return
    msg.textContent=''
    if(wv==='reload')return mode==='orders'?showOrders():read(data?.date)
    if(wv==='how'){if($('.wv-guide').hidden)showHelp();else $('.wv-guide').hidden=true;return}
    if(wv==='copy'){
      showHelp()
      try{await navigator.clipboard.writeText(share);msg.textContent=admin?'链接已复制。请在微信核对场次。':'链接已复制。请在微信打开并完成预订。'}
      catch{const input=$('.wv-guide input');input.focus();input.select();msg.textContent='请手动复制选中的小程序链接。'}
      return
    }
    if(!data)return
    if(day)return read(day)
    try{
      if(wv==='orders'&&leader)return showOrders()
      if(wv==='check'&&leader&&mode==='orders')return checkOrder(Number(btn.dataset.index))
      if(wv==='review'&&bookable())return enter('review')
      if(wv==='book'&&e.detail<=1)return await submitOrder()
      if(wv==='browse'){
        const reload=mode==='orders'
        enter('browse')
        if(reload)await read(data.date)
        return
      }
      if(wv==='edit'&&admin&&!connected()){
        editing=true
        try{
          const changed=await (await import('./venue-editor.js')).editVenue(ctx,data,sport)
          if(changed)await read(changed.date,'场次核对记录已更新，未向微信下单。')
        }finally{editing=false}
        return
      }
      if(wv==='demo'&&admin){
        const {openLeisure}=await import('./leisure.js')
        d.close()
        return openLeisure(ctx,'localVenues')
      }
      if(project){sport=project;period='';pick=null}
      if(range!==undefined){period=range;pick=null}
      if(court!==undefined){
        const r=data.records[Number(court)]
        if(!r||!available(r)){render();return}
        pick=pick===r?null:r
      }
      render()
    }catch(err){msg.textContent=err.message}
  })
  d.addEventListener('change',e=>{
    if(loading||sending)return
    if(e.target.type==='date'){
      if(e.target.value&&e.target.validity.valid)return read(e.target.value)
      render()
    }
    if(e.target.hasAttribute('data-only')){only=e.target.checked;pick=null;render()}
  })
  function refresh(){
    if(!data||!d.open||document.hidden||editing||loading||sending||mode==='orders'||d.querySelector('input:focus'))return
    read(data.date,'',true)
  }
  channel?.addEventListener('message',e=>{if(e.data==='venue.updated')refresh()})
  d.oncancel=e=>{if(sending)e.preventDefault()}
  window.addEventListener('focus',refresh)
  document.addEventListener('visibilitychange',refresh)
  d.addEventListener('close',()=>{
    clearInterval(timer)
    window.removeEventListener('focus',refresh)
    document.removeEventListener('visibilitychange',refresh)
    channel?.close()
    d.remove()
  },{once:true})
  d.showModal()
  timer=setInterval(refresh,30000)
  const requested=formDate||params.get('date')
  const valid=requested&&/^20\d\d-\d\d-\d\d$/.test(requested)&&Number.isFinite(Date.parse(requested))&&offset(requested,0)===requested
  await read(valid?requested:undefined)
}
