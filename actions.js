'use strict'
const {dateCN,year}=require('./store')
const {balance,snapshot}=require('./state')
const directory=require('./directory')
const ext=require('./event-extra')
const {published,belongs}=require('./member-activities')
const permissions={
 M001:['signup','cancel','checkin','poster'],
 M002:['submit','end','settle','notify','complete','plan','achievement','eventFile','poster'],
 M003:['checkin','signup','cancel','certificate','viewCertificate'],
 M004:['review','audit','summary','viewCertificate','eventFile','contract','importMembers','poster','model.configure','model.test','model.clear','model.status']
}
function check(ok,message,status=400) {
  if(!ok)throw Object.assign(new Error(message),{status})
}
function lineText(value,max=500) {
  check(value==null||typeof value==='string','请填写文本')
  const text=(value||'').trim()
  check(text.length<=max,'内容太长，请控制在 '+max+' 字以内')
  return text
}
const hasMoney=val=>Number.isSafeInteger(val)&&val>=0&&val<=9999999999
const fmt=n=>(n/100).toLocaleString('zh-CN',{maximumFractionDigits:2})
function submit(s,input) {
  const prev=input.id?s.getOrder(input.id):null
  check(!input.id || prev?.status==='已驳回','此申请不可重复提交，请刷新查看',409)
  const name=lineText(input.name,100),date=lineText(input.date,10)
  check(name,'请填写活动名称')
  const iso=new Date(date)
  check(/^2026-\d\d-\d\d$/.test(date) && Number.isFinite(+iso) && iso.toISOString().slice(0,10)===date,'请选择 2026 年的有效日期')
  const capacity=input.capacity??30
  check(Number.isInteger(capacity)&&capacity>=1&&capacity<=10000,'报名名额应为 1 至 10,000 的整数')
  check(Array.isArray(input.lines)&&input.lines.length&&input.lines.length<=30,'请选择预算科目，最多 30 项')
  const quotes=new Map(directory.prices(s).map(p=>[p.id,p]))
  const lines=input.lines.map(item=>{
    const category=lineText(item?.category,60)
    check(category&&hasMoney(item.amount)&&item.amount>0,'请填写科目及正确的预算金额，待询价项目须先补价')
    if(!item.priceId)return {category,amount:item.amount}
    const quote=quotes.get(item.priceId)
    check(quote,'所选报价已失效，请重新选择')
    const quantity=item.quantity??1
    check(Number.isInteger(quantity)&&quantity>0&&quantity<=10000,'请核对参考报价数量')
    return {category,amount:item.amount,quote,quantity}
  })
  const budget=lines.reduce((n,r)=>n+r.amount,0)
  const orders=s.orders()
  const clubId=input.clubId||prev?.clubId||'C21'
  check(s.seed.club.some(c=>c.active && c.id===clubId),'俱乐部不存在')
  const {available}=balance(s,orders,clubId)
  check(available!=null && budget<=available,'预算超额 ¥'+fmt(budget-available)+'，当前可用 ¥'+fmt(available)+'。请调整预算后提交。',409)
  const reference=input.reference||prev?.reference||''
  check(!reference || directory.histories(s,orders).some(h=>h.id===reference),'无法识别参考活动')
  const id=prev?.id||'YL-'+year+'-'+String(orders.length+1).padStart(3,'0')
  const order={id,name,date,capacity,purpose:lineText(input.purpose,600),plan:lineText(input.plan,6000),lines,budget,
    status:'待审批',clubId,reference,actual:null,note:'',数据来源:'演示数据'}
  ext.applyForm(s,input,order)
  if(input.venueId||input.slot)require('./leisure').reserveEvent(s,input,order)
  s.save(order,input.role,prev?'重新提交':'提交申请','预占 ¥'+fmt(budget))
  return {id}
}
function registration(s,{id,action,role},personId){
  const order=s.getOrder(id)
  check(order?.status==='报名中','活动未开放报名',409)
  check(role==='M001'||order.isSample,'请使用会员身份报名',403)
  check(belongs(s,personId,order),'仅限活动所属俱乐部的会员报名',403)
  const entries=s.signups(id)
  const mine=entries.find(r=>r.id===personId)
  if(action==='signup') {
    if(mine)return {status:mine.status}
    check(!order.deadline||dateCN().slice(0,16).replace(' ','T')<=order.deadline,'报名已截止',409)
    const status=entries.filter(r=>r.status==='已报名').length>=order.capacity?'候补':'已报名'
    s.run('INSERT INTO registrations (oid,person,status) VALUES(?,?,?)',id,personId,status)
    return {status}
  }
  if(mine){
    check(!require('./attendance').signed(s,personId,id),'已签到的活动不能取消报名',409)
    s.run('DELETE FROM registrations WHERE oid=? AND person=?',id,personId)
    const next=entries.find(x=>x.status==='候补')
    if(mine.status==='已报名' && next)s.run("UPDATE registrations SET status='已报名' WHERE oid=? AND person=?",id,next.id)
  }
  return {status:'已取消'}
}
function handleOrder(s,input){
  const {action,id,role,approve}=input
  const order=s.getOrder(id)
  check(order && !order.isSample,'未找到活动单',404)
  const note=lineText(input.note,1000)
  const guard=(...states)=>check(states.includes(order.status),'当前状态为「'+order.status+'」，请刷新查看最新进度',409)
  if(action==='end'){
    guard('报名中')
    order.status='待结算'
    s.save(order,role,'结束活动')
  }else if(action==='settle'){
    guard('待结算','结算退回')
    const actual=ext.actualTotal(input,order)
    check(hasMoney(actual),'请填写实际支付金额，最多保留两位小数')
    check(actual<=order.budget || note,'实付超出批复金额，请填写超支说明')
    Object.assign(order,{actual,note,status:'结算待审'})
    ext.applySettlement(s,input,order)
    s.save(order,role,'提交结算','实付 ¥'+fmt(actual)+(note?' · '+note:''))
  }else {
    const audit=action==='audit'
    guard(audit?'结算待审':'待审批')
    check(typeof approve==='boolean','请明确审核结果')
    check(approve || note,'请填写退回原因')
    if(audit){
      order.status=approve?'已结算':'结算退回'
      const delta=order.budget-order.actual
      const diff=delta===0?'实付与批复一致':(delta>0?'回补':'追加占用')+' ¥'+fmt(Math.abs(delta))
      s.save(order,role,approve?'结算通过':'退回结算',approve?[diff,note].filter(Boolean).join(' · '):note)
    }else{
      order.status=approve?'报名中':'已驳回'
      s.save(order,role,approve?'审批通过并发布':'驳回并释放预占',note)
    }
  }
  return {id,status:order.status}
}
function perform(s,input,principal){
  const {action,role}=input
  check(typeof action==='string' && typeof role==='string' && Object.hasOwn(permissions,role),'请检查操作或演示身份',403)
  const personId=input.demoMember==null?role:directory.demoPerson(s,role,input.demoMember)
  if(action.startsWith('voice.'))return require('./voice').act(s,input,personId)
  if(action.startsWith('photo.'))return require('./photo').act(s,input)
  if(action.startsWith('coach.'))return require('./coach').act(s,input,personId)
  if(action.startsWith('local.'))return require('./identity').flow(s,{...input,role:personId})
  check(!(role==='M001' && action==='daily'),'请选择具体的活动或训练场次')
  if(action==='attendance.sign')return s.transaction(()=>require('./attendance').act(s,input,personId))
  if(action.startsWith('merit.'))return s.transaction(()=>require('./merit').act(s,input))
  if(action==='venue.update')return s.transaction(()=>require('./venue-snapshot').update(s,input))
  if(action.startsWith('venue.'))return require('./venue-gateway').act(s,input,principal)
  if(action.startsWith('training.'))return s.transaction(()=>require('./training').act(s,input,personId))
  if(action.startsWith('leisure.'))return s.transaction(()=>require('./leisure').act(s,input,personId))
  check(Object.hasOwn(permissions,role) && permissions[role].includes(action),'当前演示身份无权执行此操作',403)
  if(action.startsWith('model.'))return require('./model').configure(s,input)
  if(action==='poster'){
    const order=s.getOrder(input.id)
    check(order && (role!=='M001'||(published(order)&&belongs(s,personId,order))),'未找到公开活动',404)
    if(input.art){
      check(role!=='M001','请由负责人生成背景图',403)
      return require('./model').artwork(s,input.theme==='sport'?'运动跑道和跃动的几何线条':'音乐舞台、乐谱与音符')
    }
    return require('./drafts').poster(order,s)
  }
  if(action==='summary'||action==='plan'){
    const drafts=require('./drafts')
    const data=snapshot(s)
    if(action==='summary')return drafts.summary(data,input.official===true,s)
    const name=lineText(input.name,100),purpose=lineText(input.purpose,600)
    check(name&&purpose,'请输入活动名称和目的')
    return drafts.plan(data,{...input,name,purpose},s)
  }
  return s.transaction(()=>{
    switch(action){
      case 'contract':return directory.contract(s,input)
      case 'importMembers':return directory.processRows(s,input)
      case 'eventFile':return ext.attachment(s,input)
      case 'achievement':return require('./achievements').add(s,input)
      case 'certificate':{
        const name=lineText(input.name,60)
        check(name && typeof input.image==='string' && input.image.length<=900000 && input.image.startsWith('data:image/jpeg;base64,'),'请填写证书名称并选择演示图片')
        const bytes=Buffer.from(input.image.slice(23),'base64')
        check(bytes.length>100 && bytes.readUInt16BE(0)===0xffd8 && bytes.readUInt16BE(bytes.length-2)===0xffd9,'请使用有效图片')
        check(s.one('SELECT count(*) as n FROM certificates').n<10,'演示库最多保存 10 份样本')
        s.run('INSERT INTO certificates(person,name,image) VALUES(?,?,?)',role,name,bytes)
        return {ok:true}
      }
      case 'viewCertificate':{
        check(Number.isSafeInteger(input.id),'证书编号无效')
        const file=role==='M004'?s.one('SELECT image FROM certificates WHERE id=?',input.id):s.one('SELECT image FROM certificates WHERE person=? AND id=?',role,input.id)
        check(file,'证书不存在',404)
        return {image:'data:image/jpeg;base64,'+Buffer.from(file.image).toString('base64')}
      }
      case 'submit':return submit(s,input)
      case 'signup':
      case 'cancel':return registration(s,input,personId)
      case 'checkin':
        if(role==='M001'){
          check(input.kind===undefined||input.kind==='training','请选择具体的活动或训练场次')
          const id=input.sessionId??1
          require('./attendance').act(s,{...input,action:'attendance.sign',kind:'training',id},personId)
          return snapshot(s,role,personId).trainingHub.sessions.find(t=>t.id===Number(id))
        }
        return require('./training').act(s,input)
      case 'notify':
      case 'complete':return require('./training').act(s,input)
      default:return handleOrder(s,input)
    }
  })
}
module.exports={perform}
