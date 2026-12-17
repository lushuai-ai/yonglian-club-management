import {nameOf} from './leisure.js'
import {eventStatus,awaitingSettlement} from './leader-schedule.js'

export async function identity(ctx,{content,d,say}){
  const {act,role,personId=role,roles,data,esc}=ctx
  const storage='demo-login-'+role+(personId===role?'':':'+personId)
  let session=sessionStorage.getItem(storage)
  let logged=null
  if(session)try{logged=await act('local.status',{session})}catch{sessionStorage.removeItem(storage)}
  const notices=[]
  for(const t of data.trainingHub.sessions){
    if(!t.notified||role!=='M001'||(!t.roster.includes(personId)&&!t.registered))continue
    const signed=t.signs.some(r=>r.person===personId&&r.type==='member')
    notices.push(t.date+' · '+t.title+' · '+t.time+' · '+(t.completed?'已完成':signed?'已签到':'已通知'))
  }
  const events=[...data.events,...(data.showcase||[])]
  if(role==='M004'){
    for(const e of data.archives)if(e.settlementStatus==='待结算')notices.push(e.name+' · 待结算')
  }
  for(const e of events){
    if(role==='M001'&&e.status==='报名中')notices.push(e.name+' · '+(e.checkedIn?'已签到':e.signups.find(p=>p.id===personId)?.status||'开放报名'))
    if(role==='M002')notices.push(e.name+' · '+eventStatus(e))
    if(role==='M004'&&(e.status==='待审批'||awaitingSettlement(e)))notices.push(e.name+' · '+(awaitingSettlement(e)?'待结算':'待审批'))
  }
  function draw(){
    content.innerHTML=`<p class="yx-tip">仅本机联调 · 不请求飞书或微信，不读取真实账号，不向外发送消息。演示角色可自由切换。</p>
      <section><h3>${nameOf(ctx,personId)} · ${esc(roles[role].label)} · ${esc(personId)}</h3>
      ${logged?`<b class="yx-good">${esc(logged.provider)}模拟会话有效</b><div class="yx-actions"><button data-key="logout">退出模拟登录</button></div>`:
        '<p>选择一种方式，使用当前演示身份在本机完成一次授权码交换。</p><div class="yx-actions"><button class="primary" data-key="飞书">模拟飞书登录</button><button data-key="微信">模拟微信登录</button></div>'}</section>
      <section><h3>站内消息 · ${notices.length}</h3>${notices.map(n=>'<p>'+esc(n)+'</p>').join('')||'暂无通知'}</section>`
  }
  draw()
  return async key=>{
    if(key==='logout'){await act('local.logout',{session});sessionStorage.removeItem(storage);logged=null;draw();say('已注销本机模拟会话');return}
    const {code}=await act('local.code',{provider:key})
    logged=await act('local.exchange',{code})
    session=logged.session;sessionStorage.setItem(storage,session);draw()
  }
}
