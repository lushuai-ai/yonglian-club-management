'use strict'
// The venue service owns inventory. SQLite holds receipts, never sellable stock.
const {createHash,createHmac,randomBytes}=require('node:crypto')
const {dateCN}=require('./store')
const snapshots=require('./venue-snapshot')
const signingKey=randomBytes(32)
const active=['待确认','待支付','已确认']
const states=[...active,'未成功','已取消','已过期']
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9.:_-]{1,128}$/.test(v)
const validDay=d=>typeof d==='string'&&/^(?!0000)\d{4}-\d\d-\d\d$/.test(d)&&
  Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
const clock=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)
const label=v=>typeof v==='string'&&v.trim()&&v.length<=100&&!/[\x00-\x1f\x7f<>]/.test(v)
const price=fen=>'¥'+(fen/100).toFixed(2)
const cn=ms=>new Date(ms+8*3600000).toISOString().slice(0,19).replace('T',' ')
const digest=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex')
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}

function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS venue_orders (
    requestId TEXT PRIMARY KEY, owner TEXT NOT NULL, source TEXT NOT NULL, slotId TEXT NOT NULL,
    date TEXT NOT NULL, sport TEXT NOT NULL, court TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL,
    priceFen INTEGER NOT NULL, reference TEXT NOT NULL, status TEXT NOT NULL, updatedAt TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS venue_one_active ON venue_orders(owner,date,slotId)
      WHERE status IN ('待确认','待支付','已确认');`)
}

// Only a server-authenticated principal supplied separately by the HTTP layer
// may write to a live venue. Body fields and demo roles cannot grant that right.
function settings(role,principal){
  const {YL_VENUE_URL:base,YL_VENUE_TOKEN:token}=process.env
  if(!base&&!token)return {source:'manual'}
  const url=URL.parse(base||'')
  const sandbox=url?.protocol==='http:'&&url.hostname==='127.0.0.1'
  if(!url||(!sandbox&&url.protocol!=='https:')||url.username||url.password||url.search||url.hash||
    !token||!/^[\x21-\x7e]+$/.test(token))return {source:'offline'}
  const root=url.href.replace(/\/+$/,'')
  const memberRef=role==='M002'?(sandbox?'sandbox-M002':principal?.authorizedVenueMember):null
  const owner=id(memberRef)?digest([root,memberRef]):null
  return {root,token,source:sandbox?'sandbox':'live',memberRef,owner,role}
}

async function remote(config,path,data){
  const headers={Authorization:'Bearer '+config.token,Accept:'application/json'}
  if(data)Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':data.requestId})
  const response=await fetch(config.root+path,{
    method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined,
    redirect:'error',signal:AbortSignal.timeout(5000),cache:'no-store'
  })
  if(!response.ok&&!(data&&response.status===409)){
    await response.body?.cancel()
    throw Error('场馆未返回有效记录')
  }
  let bytes=0
  const chunks=[]
  for await(const chunk of response.body){
    bytes+=chunk.length
    if(bytes>1024*1024)throw Error('场馆响应过大')
    chunks.push(chunk)
  }
  const result=JSON.parse(Buffer.concat(chunks).toString())
  if(response.status===409&&result?.status!=='未成功')throw Error('场馆返回有冲突')
  return result
}

async function inventory(config,date){
  const data=await remote(config,'/slots?date='+date)
  const asOf=Date.parse(data?.asOf)
  check(data?.date===date&&typeof data.asOf==='string'&&/T.*(Z|[+-]\d\d:\d\d)$/.test(data.asOf)&&
    asOf>=Date.now()-60000&&asOf<=Date.now()+5000&&Array.isArray(data.slots),'场次时间无效')
  const seen=new Set(),courts=new Set()
  const slots=data.slots.map(row=>{
    const {id:slotId,sport,court,start,end,remaining,priceFen,status,version}=row
    const courtTime=JSON.stringify([sport,court,start,end])
    check(id(slotId)&&id(version)&&!seen.has(slotId)&&!courts.has(courtTime)&&
      ['健身房','羽毛球','篮球','桌球','乒乓球','射击','游泳','课程'].includes(sport)&&
      label(court)&&clock(start)&&clock(end)&&start<end&&
      Number.isSafeInteger(remaining)&&remaining>=0&&Number.isSafeInteger(priceFen)&&priceFen>=0&&priceFen<=9999999999&&
      ['可约','已满','未开放','不可约'].includes(status)&&!(status==='可约'&&!remaining||status==='已满'&&remaining),
      '场次字段无效')
    seen.add(slotId)
    courts.add(courtTime)
    return {slotId,sport,court,start,end,remaining,priceFen,status,version}
  })
  return {slots,asOf}
}
const available=(date,row)=>row?.status==='可约'&&date+' '+row.start>dateCN().slice(0,16)
function quote(owner,date,row,expiry){
  const signature=createHmac('sha256',signingKey).update(JSON.stringify([owner,date,row,expiry])).digest('hex')
  return expiry+'.'+signature
}
async function read(s,config,date){
  check(validDay(date),'请选择有效日期')
  const {source,owner}=config
  if(source==='manual')return {...snapshots.read(s,date),source,canBook:false,notice:''}
  if(config.root){
    try{
      const {asOf,slots}=await inventory(config,date)
      const records=slots.map(slot=>{
        const {slotId,sport,court,start,end,remaining,status,priceFen}=slot
        return {slotId,sport,court,start,end,remaining,status,price:price(priceFen),checkedAt:cn(asOf),
          quote:owner&&available(date,slot)?quote(owner,date,slot,Date.now()+90000):''}
      })
      return {date,now:dateCN(),records,source,canBook:!!owner,
        notice:source==='live'&&config.role==='M002'&&!owner?'负责人尚未绑定场馆账号，请在微信完成预订。':''}
    }catch{/* Never substitute a manual record for a bookable quote. */}
  }
  return {...snapshots.read(s,date),source:'offline',canBook:false,
    notice:config.root?'本次未获取有效余量，请稍后重试。':'请核对服务端的场馆接口配置。'}
}

const receipt=({owner,slotId,priceFen,...order})=>({...order,price:price(priceFen)})
const lookup=(s,config,requestId)=>s.one('SELECT * FROM venue_orders WHERE owner=? AND requestId=?',config.owner,requestId)
function existing(s,config,{requestId,date,slotId}){
  const row=s.one('SELECT * FROM venue_orders WHERE requestId=?',requestId)
  if(row){
    check(row.owner===config.owner&&row.date===date&&row.slotId===slotId,'请求编号已使用，请核对原订单',409)
    return row
  }
  const held=s.one(`SELECT 1 FROM venue_orders WHERE owner=? AND date=? AND slotId=?
    AND status IN ('待确认','待支付','已确认')`,config.owner,date,slotId)
  check(!held,'已有同场次订单，请先查询订单状态',409)
}
// Keep the pending receipt when delivery is uncertain. A later status check
// can resolve it by request ID without ever replaying the POST.
async function reconcile(s,config,row,body){
  const {requestId,slotId,date,priceFen}=row
  let result
  try{
    result=await remote(config,body?'/orders':'/orders/'+requestId,body)
    check(result?.requestId===requestId&&result.slotId===slotId&&result.date===date&&
      result.memberRef===config.memberRef&&result.priceFen===priceFen&&states.includes(result.status)&&
      (id(result.reference)||result.reference===''&&!['已确认','待支付'].includes(result.status)),'无效回执')
  }catch{
    if(!body)check(false,'暂未取得有效场馆回执，原状态保留，请稍后查单',502)
    return {order:receipt(lookup(s,config,requestId))}
  }
  const order=s.transaction(()=>{
    const latest=lookup(s,config,requestId)
    // A late response may not overwrite a final result or undo a confirmation.
    if(!active.includes(latest.status)||latest.status==='已确认'&&!['已确认','已过期','已取消'].includes(result.status)||
      latest.status==='待支付'&&result.status==='待确认'||latest.reference&&latest.reference!==result.reference)return latest
    s.run('UPDATE venue_orders SET reference=?,status=?,updatedAt=? WHERE requestId=?',
      result.reference,result.status,dateCN(),requestId)
    return lookup(s,config,requestId)
  })
  return {order:receipt(order)}
}

async function book(s,config,input){
  const {date,slotId,requestId,quote:provided}=input
  check(validDay(date)&&id(slotId),'请选择有效场次')
  const previous=existing(s,config,input)
  if(previous)return {order:receipt(previous)}
  check(typeof provided==='string'&&/^\d{13}\.[a-f0-9]{64}$/.test(provided),'请选择有效的预约报价')
  const expires=Number(provided.slice(0,13))
  let slot
  try{slot=(await inventory(config,date)).slots.find(r=>r.slotId===slotId)}
  catch{check(false,'本次无法核对场馆余量，未提交预约，请稍后刷新',409)}
  check(available(date,slot)&&expires>Date.now()&&provided===quote(config.owner,date,slot,expires),
    '场次已变化或报价已过期，未提交预约，请重新选择',409)
  const {sport,court,start,end,priceFen,version}=slot
  // Claim the idempotency key before contacting the venue, including when
  // two different windows finished preflight at almost the same time.
  const same=s.transaction(()=>{
    const other=existing(s,config,input)
    if(other)return other
    s.run(`INSERT INTO venue_orders(requestId,owner,source,slotId,date,sport,court,start,end,priceFen,reference,status,updatedAt)
      VALUES(?,?,?,?,?,?,?,?,?,?,'','待确认',?)`,
      requestId,config.owner,config.source,slotId,date,sport,court,start,end,priceFen,dateCN())
  })
  if(same)return {order:receipt(same)}
  return reconcile(s,config,lookup(s,config,requestId),{requestId,memberRef:config.memberRef,slotId,date,version,priceFen,quantity:1})
}

async function act(s,input,principal){
  const {action,role,requestId}=input
  // Check permissions before fetching even a manual or sandbox slot list.
  check(role==='M002'||(role==='M004'&&action==='venue.read'),'仅俱乐部负责人可操作场地预约',403)
  const config=settings(role,principal)
  if(action==='venue.read')return read(s,config,input.date??dateCN().slice(0,10))
  if(action==='venue.orders'){
    const rows=config.owner?s.all('SELECT * FROM venue_orders WHERE owner=? ORDER BY rowid DESC',config.owner):[]
    return {orders:rows.map(receipt)}
  }
  check(config.owner,'尚未开通场馆下单或绑定负责人账号，请在微信预订',403)
  check(typeof requestId==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId),'预约请求编号无效')
  if(action==='venue.book')return book(s,config,input)
  check(action==='venue.check','此操作不可用',403)
  const row=lookup(s,config,requestId)
  check(row,'未找到本人的预约记录',404)
  return reconcile(s,config,row)
}
module.exports={init,act}
