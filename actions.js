'use strict'
const {dateCN,year}=require('./store')
const {balance,snapshot}=require('./state')
const directory=require('./directory')
const ext=require('./event-extra')
const {published,belongs,openForTrial,separateSampleSeat}=require('./member-activities')
const permissions={
 M001:['signup','cancel','checkin','poster'],
 M002:['coachProof.event','submit','end','settle','notify','complete','plan','achievement','eventFile','poster','clubProfile.save'],
 M004:['review','audit','summary','viewCertificate','eventFile','contract','importMembers','poster','clubProfile.save','model.configure','model.test','model.clear','model.status']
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
// Quantity is stored in ordinary units. Use thousandths for exact products,
// including compound quantities such as 2 people × 4 days.
function thousandths(n){
  check(Number.isFinite(n)&&n>0&&n<=1000000&&Math.round(n*1000)/1000===n,'预算数量应为正数，最多 100 万，可保留三位小数')
  return Math.round(n*1000)
}
function budgetLine(item,quotes){
  const category=lineText(item?.category,60)
  check(category&&hasMoney(item.amount),'请填写科目及正确的预算金额，待询价项目须先补价')
  const {amount,quantity,unitPrice,priceId}=item
  const quote=priceId?quotes.get(priceId):null
  check(!priceId||quote,'所选报价已失效，请重新选择')
  // Existing clients only supplied an amount, plus optional quotation data.
  if(!['unitPrice','unit','remark','supplier','covered','quantityExpression'].some(k=>Object.hasOwn(item,k))){
    check(amount>0,'预算金额须为正数，待询价项目须先补价')
    if(!quote)return {category,amount}
    const count=quantity??1
    check(Number.isInteger(count)&&count>0&&count<=10000,'请核对参考报价数量')
    return {category,amount,quote,quantity:count}
  }
  const unit=lineText(item.unit,12),remark=lineText(item.remark,500)
  const supplier=lineText(item.supplier,80)
  check(item.covered==null||typeof item.covered==='boolean','请核对预算承担方式')
  const line={category,amount,unit,remark,supplier}
  const scaled=item.covered&&quantity==null?null:thousandths(quantity)
  if(scaled!=null)line.quantity=quantity
  const expression=lineText(item.quantityExpression,48)
  if(expression){
    const factors=expression.split(/[×*xX]/).map(v=>v.trim())
    check(scaled&&factors.every(v=>/^(?:\d+|\d*\.\d{1,3})$/.test(v)),'数量仅支持正数及其乘法，例如 2×4')
    const product=factors.reduce((n,v)=>n*BigInt(thousandths(Number(v))),1n)
    check(product===BigInt(scaled)*1000n**BigInt(factors.length-1),'预算数量与计算式不一致')
    line.quantityExpression=expression
  }
  if(item.covered){
    check(remark,'请在备注中注明费用承担方')
    check(!quote&&amount===0&&(unitPrice==null||unitPrice===0),'外部承担项目不得计入本队费用，请清除报价及金额')
    return {...line,covered:true,unitPrice:0}
  }
  check(unit,'请填写预算单位')
  check(hasMoney(unitPrice)&&unitPrice>0,'请填写正确的单价，待询价项目须先补价')
  check(amount>0&&amount===Math.round(scaled*unitPrice/1000),'预算小计须为数量乘单价并四舍五入到分，且不能为零')
  if(quote){
    check(!supplier||supplier===quote.supplier,'所选报价与供应商不一致，请重新选择')
    Object.assign(line,{priceId,quote,supplier:quote.supplier})
  }
  return {...line,unitPrice}
}
function submit(s,input) {
  const clubId=directory.requireClub(s,input.role,input.clubId).id
  check(!input.coachId&&!input.coachName&&!input.teachingUnit,'授课教练或单位由管理员在审批时指定',403)
  const prev=input.id?s.getOrder(input.id):null
  if(prev)directory.requireClub(s,input.role,prev.clubId)
  check(!input.id || prev?.status==='已驳回','此申请不可重复提交，请刷新查看',409)
  const name=lineText(input.name,100),date=lineText(input.date,10)
  check(name,'请填写活动名称')
  const iso=new Date(date)
  check(/^2026-\d\d-\d\d$/.test(date) && Number.isFinite(+iso) && iso.toISOString().slice(0,10)===date,'请选择 2026 年的有效日期')
  const capacity=input.capacity??30
  check(Number.isInteger(capacity)&&capacity>=1&&capacity<=10000,'报名名额应为 1 至 10,000 的整数')
  check(Array.isArray(input.lines)&&input.lines.length&&input.lines.length<=30,'请选择预算科目，最多 30 项')
  const quotes=new Map(directory.proposalPrices(s).map(p=>[p.id,p]))
  const lines=input.lines.map(item=>budgetLine(item,quotes))
  const budget=lines.reduce((n,r)=>n+r.amount,0)
  const orders=s.orders()
  const {available}=balance(s,orders,clubId)
  check(available!=null && budget<=available,'预算超额 ¥'+fmt(budget-available)+'，当前可用 ¥'+fmt(available)+'。请调整预算后提交。',409)
  const reference=input.reference??prev?.reference??''
  if(reference){
    const source=directory.histories(s,orders).find(h=>h.id===reference)
    check(source,'无法识别参考活动')
    directory.requireClub(s,input.role,source.clubId)
  }
  const id=prev?.id||'YL-'+year+'-'+String(orders.length+1).padStart(3,'0')
  const order={id,name,date,capacity,purpose:lineText(input.purpose,600),plan:lineText(input.plan,6000),lines,budget,
    status:'待审批',clubId,reference,allowTrial:input.allowTrial===true,actual:null,note:'',数据来源:'演示数据'}
  ext.applyForm(s,input,order)
  s.save(order,input.role,prev?'重新提交':'提交申请','预占 ¥'+fmt(budget))
  return {id}
}
function registration(s,{id,action,role,trial},personId){
  const order=s.getOrder(id)
  check(order?.status==='报名中','活动未开放报名',409)
  check(role==='M001'||order.isSample,'请使用会员身份报名',403)
  const entries=s.signups(id)
  const mine=entries.find(r=>r.id===personId)
  const outside=!belongs(s,personId,order)
  if(outside){
    check(role==='M001'&&openForTrial(order)&&(mine?.trial||action==='signup'&&trial===true),'请从其他俱乐部的开放活动报名体验',403)
  }
  if(action==='signup') {
    if(mine&&(!outside||mine.trial))return {status:mine.status}
    check(!order.deadline||dateCN().slice(0,16).replace(' ','T')<=order.deadline,'报名已截止',409)
    if(mine)check(order.isSample&&separateSampleSeat(s,personId,order.clubId),'已有报名，请刷新后重试',409)
    const status=entries.filter(r=>r.status==='已报名').length>=order.capacity?'候补':'已报名'
    s.run('INSERT INTO registrations (oid,person,status,trial) VALUES(?,?,?,?)',id,personId,status,Number(outside))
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
function assignTeaching(s,order,input){
  // Pending applications from earlier versions may contain a leader's choice.
  delete order.coachId
  delete order.coachName
  delete order.teachingUnit
  if(!input.approve)return
  const coachId=lineText(input.coachId,80),unit=lineText(input.teachingUnit,80)
  check(!coachId||!unit,'授课教练和授课单位只能指定一项')
  if(coachId){
    const coach=require('./training').library(s).coaches.find(c=>c.id===coachId&&c.active)
    check(coach,'请选择教练库中可用的授课教练')
    order.coachId=coach.id
    order.coachName=coach.name
  }else if(unit){
    check(!/[\r\n]/.test(unit),'请填写单个授课单位名称')
    order.teachingUnit=unit
  }else{
    order.coachId=null // Explicitly unassigned, distinct from legacy records.
  }
}
function handleOrder(s,input){
  const {action,id,role,approve}=input
  const order=s.getOrder(id)
  check(order && !order.isSample,'未找到活动单',404)
  const note=lineText(input.note,1000)
  const guard=(...states)=>check(states.includes(order.status),'当前状态为「'+order.status+'」，请刷新查看最新进度',409)
  if(action==='coachProof.event'){
    guard('待结算','结算退回')
    const saved=require('./coach-proof').save(s,{kind:'event',id,proof:input.coachProof,replace:true})
    order.coachAttended=true
    s.save(order,role,'提交教练签到凭证')
    return saved
  }else if(action==='end'){
    guard('报名中')
    order.status='待结算'
    s.save(order,role,'结束活动')
  }else if(action==='settle'){
    guard('待结算','结算退回')
    const actual=ext.actualTotal(input,order)
    check(order.lines.every((line,i)=>!line.covered||(input.actuals?.[i]??actual)===0),'外部承担项目的本队实付金额应为零')
    check(hasMoney(actual),'请填写实际支付金额，最多保留两位小数')
    check(actual<=order.budget || note,'实付超出批复金额，请填写超支说明')
    const hasProof=!!s.one("SELECT 1 FROM coach_proofs WHERE kind='event' AND ref=?",id)
    check(hasProof||input.coachAttended===false,'请上传教练姓名和打卡照片，或确认本场无教练参加')
    check(!hasProof||input.coachAttended!==false,'已登记教练到场，请刷新后核对凭证',409)
    Object.assign(order,{actual,note,status:'结算待审',coachAttended:hasProof})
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
      assignTeaching(s,order,input)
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
  if(['coach.home','coach.swing'].includes(action))return require('./coach').act(s,input)
  if(action==='notice.parse'){
    const club=directory.requireClub(s,role,input.clubId)
    const text=input.text===undefined?require('./notice-reader').readFiles(input.files):lineText(input.text,80000)
    return Promise.resolve(text).then(source=>{
      check(typeof source==='string'&&source.trim(),'未能识别文字，请选择更清晰的文件或粘贴通知正文')
      check(source.length<=80000,'通知过长，请单独选择与活动相关的页')
      return {...require('./notice-parser').parseNotice(source,club.name,club.aliases),text:source}
    })
  }
  if(action.startsWith('roster.'))return s.transaction(()=>require('./session-roster').act(s,input,personId))
  if(role==='M002'){
    if(action==='plan')directory.requireClub(s,role,input.clubId)
    if(['end','settle','coachProof.event','eventFile','achievement','poster','merit.attendance'].includes(action)||
      action==='coachProof.view'&&input.kind==='event'){
      const order=s.getOrder(input.id)
      if(order)directory.requireClub(s,role,order.clubId)
    }
  }
  if(action.startsWith('local.'))return require('./identity').flow(s,{...input,role:personId})
  if(action.startsWith('coach.profile.'))return s.transaction(()=>require('./coach-profile').act(s,input,personId))
  if(action==='coach.ask')return require('./ai-coach').ask(s,input,personId)
  check(!(role==='M001' && action==='daily'),'请选择具体的活动或训练场次')
  if(action==='attendance.sign')return s.transaction(()=>require('./attendance').act(s,input,personId))
  if(action.startsWith('clubJoin.'))return s.transaction(()=>require('./club-join').act(s,input,personId))
  if(action.startsWith('merit.'))return s.transaction(()=>require('./merit').act(s,input))
  if(action==='venue.update')return s.transaction(()=>require('./venue-snapshot').update(s,input))
  if(action.startsWith('venue.'))return require('./venue-gateway').act(s,input,principal)
  if(action==='coachProof.view')return require('./coach-proof').view(s,input)
  if(action.startsWith('training.'))return s.transaction(()=>require('./training').act(s,input,personId))
  if(action.startsWith('leisure.'))return s.transaction(()=>require('./leisure').act(s,input,personId))
  check(Object.hasOwn(permissions,role) && permissions[role].includes(action),'当前演示身份无权执行此操作',403)
  if(action.startsWith('model.'))return require('./model').configure(s,input)
  if(action==='poster'){
    const order=s.getOrder(input.id)
    check(order && (role!=='M001'||(published(order)&&(belongs(s,personId,order)||openForTrial(order)))),'未找到公开活动',404)
    if(input.art){
      check(role!=='M001','请由负责人生成背景图',403)
      return require('./model').artwork(s,input.theme==='sport'?'运动跑道和跃动的几何线条':'音乐舞台、乐谱与音符')
    }
    return require('./drafts').poster(order,s)
  }
  if(action==='summary'||action==='plan'){
    const drafts=require('./drafts')
    const data=snapshot(s,role)
    if(action==='summary')return drafts.summary(data,input.official===true,s)
    const name=lineText(input.name,100),purpose=lineText(input.purpose,600)
    check(name&&purpose,'请输入活动名称和目的')
    check(!input.reference||data.histories.some(h=>h.id===input.reference),'请使用本俱乐部的参考活动',403)
    return drafts.plan(data,{...input,clubId:data.managedClubId,name,purpose},s)
  }
  return s.transaction(()=>{
    switch(action){
      case 'clubProfile.save':return require('./club-profile').save(s,input)
      case 'contract':return directory.contract(s,input)
      case 'importMembers':return directory.processRows(s,input)
      case 'eventFile':return ext.attachment(s,input)
      case 'achievement':return require('./achievements').add(s,input)
      case 'viewCertificate':{
        check(Number.isSafeInteger(input.id),'证书编号无效')
        const file=s.one('SELECT image FROM certificates WHERE id=?',input.id)
        check(file,'证书不存在',404)
        return {image:'data:image/jpeg;base64,'+Buffer.from(file.image).toString('base64')}
      }
      case 'submit':return submit(s,input)
      case 'signup':
      case 'cancel':return registration(s,input,personId)
      case 'checkin':{
        check(input.kind===undefined||input.kind==='training','请选择具体的活动或训练场次')
        const id=input.sessionId??1
        require('./attendance').act(s,{...input,action:'attendance.sign',kind:'training',id},personId)
        return snapshot(s,role,personId).trainingHub.sessions.find(t=>t.id===Number(id))
      }
      case 'notify':
      case 'complete':return require('./training').act(s,input)
      default:return handleOrder(s,input)
    }
  })
}
module.exports={perform}
