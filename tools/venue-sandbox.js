'use strict'
// Standalone in-memory venue for local integration tests. No WeChat API or club database.
const http=require('node:http')
const {randomUUID}=require('node:crypto')

const validDate=d=>typeof d==='string'&&/^(?!0000)\d{4}-\d\d-\d\d$/.test(d)&&
  Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
const validKey=k=>typeof k==='string'&&/^[a-zA-Z0-9.:_-]{1,128}$/.test(k)&&k!=='.'&&k!=='..'
function inventory(date){
  const slot=(id,sport,court,start,end,remaining,priceFen)=>({
    id:date+':'+id,sport,court,start,end,remaining,priceFen,status:remaining?'可约':'已满',version:'v1'
  })
  return [
    slot('badminton-1','羽毛球','南1号场','18:00','19:00',1,2000),
    slot('badminton-2','羽毛球','南2号场','18:00','19:00',4,2000),
    slot('badminton-3','羽毛球','北1号场','18:00','19:00',0,2500),
    slot('badminton-4','羽毛球','南1号场','19:00','20:00',1,2500),
    slot('basketball-1','篮球','半场 A','19:00','20:00',1,5000),
    slot('basketball-2','篮球','半场 B','20:00','21:00',6,1000)
  ]
}
function change(slot,amount){
  slot.remaining+=amount
  slot.status=slot.remaining?'可约':'已满'
  slot.version='v'+(Number(slot.version.slice(1))+1)
}
function createSandbox({token='local-test-only'}={}){
  if(typeof token!=='string'||!token.trim())throw Error('需要本地联调令牌')
  const dates=new Map(),orders=new Map()
  function slots(date){
    if(!dates.has(date))dates.set(date,inventory(date))
    return dates.get(date)
  }
  // No await between the idempotency check, stock mutation and receipt creation.
  function place(body,key,send){
    const {requestId,memberRef,slotId,date,version,quantity,priceFen}=body||{}
    if(!validKey(requestId)||key!==requestId||!validDate(date)||!validKey(slotId)||!validKey(version)||
      typeof memberRef!=='string'||!memberRef.trim()||memberRef.length>128||
      quantity!==1||!Number.isSafeInteger(priceFen)||priceFen<0)return send(400,{error:'请检查预约参数和幂等键'})
    const order={requestId,slotId,date,memberRef,priceFen,reference:'',status:'未成功'}
    const previous=orders.get(requestId)
    if(previous){
      const same=previous.version===version&&['slotId','date','memberRef','priceFen'].every(k=>previous.order[k]===order[k])
      if(!same)return send(409,order)
      return send(previous.order.status==='未成功'?409:200,previous.order)
    }
    const slot=slots(date).find(s=>s.id===slotId)
    const alreadyBooked=Array.from(orders.values()).some(r=>r.order.slotId===slotId&&
      r.order.memberRef===memberRef&&r.order.status==='已确认')
    if(slot&&slot.remaining>0&&slot.version===version&&slot.priceFen===priceFen&&!alreadyBooked&&
      Date.parse(date+'T'+slot.start+':00+08:00')>Date.now()){
      order.reference='TEST-'+randomUUID()
      order.status='已确认'
      change(slot,-1)
    }
    orders.set(requestId,{order,version,slot})
    return send(order.status==='未成功'?409:200,order)
  }
  return http.createServer(async(req,res)=>{
    function send(code,data){
      res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
      res.end(JSON.stringify(data))
    }
    if(!['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress))return send(403,{error:'仅本机联调'})
    if(req.headers.authorization!=='Bearer '+token)return send(401,{error:'联调鉴权失败'})
    try{
      const url=new URL(req.url,'http://127.0.0.1')
      if(req.method==='GET'&&url.pathname==='/slots'){
        const date=url.searchParams.get('date')
        if(!validDate(date))return send(400,{error:'日期无效'})
        return send(200,{date,asOf:new Date().toISOString(),slots:slots(date)})
      }
      if(req.method==='POST'&&url.pathname==='/orders'){
        if(!/^application\/json\b/i.test(req.headers['content-type']||''))return send(415,{error:'请使用 JSON'})
        const chunks=[]
        let bytes=0
        for await(const chunk of req){
          bytes+=chunk.length
          if(bytes>8192)return send(413,{error:'请求过大'})
          chunks.push(chunk)
        }
        return place(JSON.parse(Buffer.concat(chunks).toString()),req.headers['idempotency-key'],send)
      }
      const match=/^\/orders\/([^/]+)$/.exec(url.pathname)
      if(match&&(req.method==='GET'||req.method==='DELETE')){
        const record=orders.get(decodeURIComponent(match[1]))
        if(!record)return send(404,{error:'没有此联调订单'})
        const {order,slot}=record
        if(req.method==='DELETE'&&order.status==='已确认'){
          change(slot,1)
          order.status='已取消'
        }
        return send(200,order)
      }
      return send(404,{error:'没有此联调接口'})
    }catch{return send(400,{error:'请求格式无效'})}
  })
}
if(require.main===module){
  const token=process.env.YL_VENUE_TOKEN
  if(!token?.trim())throw Error('请先设置仅供本机联调的 YL_VENUE_TOKEN')
  const port=Number(process.env.YL_VENUE_PORT||3211)
  createSandbox({token}).listen(port,'127.0.0.1',()=>console.log('本地场馆联调服务 http://127.0.0.1:'+port+'，数据仅在内存，未连接微信。'))
}
module.exports={createSandbox}
