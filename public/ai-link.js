// AI 接口的唯一入口。页面只认下面这套约定，不关心后面接的是谁。
//
// createLink({role,member,act,emit}) 返回：
//   start({mic})   接通。mic=true 是语音通话，false 只打字。失败就抛错，错误文字会显示给会员
//   text(字)       会员打字，或页面告诉 AI 刚发生了什么（第二个参数 quiet=true）
//   interrupt()    会员点了小教练，马上停嘴
//   stop()         挂断
//   swing(图)      看动作，返回 {tennis,stroke,rows:[{name,state:'好|改|看不清',note}],fix,drill}
//
// emit(事件) 通知页面：
//   {type:'state',value:'listen'|'think'|'talk'}   小教练换表情
//   {type:'you',text}                              会员说的话（识别结果，可以晚到）
//   {type:'say',text}                              小教练说的话，一段段追加
//   {type:'say.end'}                               这句说完了
//   {type:'level',value:0–1}                       音量。听的时候是会员的，说的时候用来对口型
//   {type:'card',card:'plan',plan,profile,missing} 弹计划。时长只用服务端算的
//   {type:'card',card:'activity',intent,options}   弹活动。报名必须会员自己点
//   {type:'card',card:'camera'}                    请会员拍动作
//   {type:'end',reason}                            断了
//
// 换成自己的：新建 ai-link-xxx.js 导出同样的 createLink，把下面的 demo 换掉。
const which=new URLSearchParams(location.search).get('ai')==='live'?'live':'demo'
export const demo=which==='demo'
export const createLink=async options=>(await import('./ai-link-'+which+'.js')).createLink(options)
