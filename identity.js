'use strict'
const {randomBytes}=require('node:crypto')
// The demo implements the redirect and exchange locally. It never requests a third-party account.
const locks=new WeakMap()
const create=()=>randomBytes(18).toString('hex')
function valid(ok,msg){if(!ok)throw Object.assign(new Error(msg),{status:403})}
function flow(store,input){
  let pool=locks.get(store)
  if(!pool){pool=new Map();locks.set(store,pool)}
  const {action,role,provider}=input
  for(const [k,v] of pool)if(v.exp<Date.now())pool.delete(k)
  if(action==='local.code'){
    valid(['飞书','微信'].includes(provider),'不支持的联调渠道')
    const code=create()
    pool.set(code,{type:'code',provider,role,exp:Date.now()+60000})
    return {code}
  }
  const exchange=action==='local.exchange',id=exchange?input.code:input.session
  const value=pool.get(id)
  valid(value&&value.role===role&&value.type===(exchange?'code':'session'),'本机模拟会话已失效，请重新选择身份')
  if(exchange){
    pool.delete(id)
    const session=create()
    pool.set(session,{...value,type:'session',exp:Date.now()+4*3600000})
    return {session,role,provider:value.provider}
  }
  if(action==='local.logout'){pool.delete(id);return {ok:true}}
  valid(action==='local.status','联调动作无效')
  return {provider:value.provider,role}
}
module.exports={flow}
