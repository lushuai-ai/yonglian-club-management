'use strict'
const http=require('node:http')
const path=require('node:path')
const fs=require('node:fs')
const {openStore}=require('./store')
const {snapshot}=require('./state')
const {seedTrialTraining}=require('./training')
const {seedReviewExamples}=require('./review-examples')
const root=path.join(__dirname,'public')
// 与开发版已有的本地数据库隔离，升级后也不会自动读取旧台账。
const dbDefault=path.join(__dirname,'.demo','public-2026.sqlite')
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'}
function resetDemo(store,reviewExamples=true){
  store.transaction(()=>{
    store.reset()
    seedTrialTraining(store)
  })
  if(reviewExamples)seedReviewExamples(store)
}
function createApp({dbPath=dbDefault,reviewExamples=dbPath===dbDefault}={}) {
  const store=openStore(dbPath)
  store.transaction(()=>seedTrialTraining(store))
  if(reviewExamples)seedReviewExamples(store)
  const server=http.createServer(async(req,res)=>{
    const local=/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||'')
    const send=(status,body,type='application/json')=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; connect-src 'self'"+(local?' ws://'+req.headers.host:'')+"; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"})
      res.end(type==='application/json'?JSON.stringify(body):body)
    }
    try{
      const host=req.headers.host
      if(!local)return send(403,{error:'仅允许本机访问'})
      const url=new URL(req.url,'http://'+host)
      if(req.method==='GET'){
        if(url.pathname==='/member-template.xlsx') {
          // 共用预算导出的工作簿生成器。首表只含表头，无人员数据或外部链接。
          const {ledgerWorkbook}=require('./public/ledger-xlsx.js')
          const template=ledgerWorkbook([
            ['人员编号','姓名','俱乐部名称','入会日期（年-月-日）','退会日期（选填）']
          ],{sheetName:'会员导入'})
          res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent('会员导入模板.xlsx'),'Cache-Control':'no-store'})
          return res.end(template)
        }
        if(url.pathname==='/api/revision')return send(200,{revision:store.revision()})
        if(url.pathname==='/api/state'){
          const role=url.searchParams.get('role')??'M001'
          if(!Object.hasOwn(store.roles,role))return send(403,{error:'请选择有效的演示身份'})
          return send(200,{...snapshot(store,role,url.searchParams.get('member')),revision:store.revision()})
        }
        const name=url.pathname==='/'?'index.html':url.pathname.slice(1)
        if(/^[a-zA-Z0-9_-]+\.(webp|mp3)$/.test(name)&&fs.existsSync(path.join(root,name))){
          res.writeHead(200,{'Content-Type':name.endsWith('mp3')?'audio/mpeg':'image/webp','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'})
          return res.end(fs.readFileSync(path.join(root,name)))
        }
        if(/^[a-zA-Z0-9_-]+\.(js|css|html|svg)$/.test(name) && fs.existsSync(path.join(root,name))){
          return send(200,fs.readFileSync(path.join(root,name)),types[path.extname(name)])
        }
      }
      if(req.method==='POST' && ['/api/act','/api/notice'].includes(url.pathname)){
        if(req.headers.origin && req.headers.origin!=='http://'+host)return send(403,{error:'请求来自其他站点'})
        if(!/^application\/json\b/i.test(req.headers['content-type']||''))return send(415,{error:'需要 JSON 请求'})
        let bytes=0,items=[]
        for await(const chunk of req){
          bytes+=chunk.length
          if(bytes>(url.pathname==='/api/notice'?24000000:3000000))return send(413,{error:'内容过长，请减小附件尺寸'})
          items.push(chunk)
        }
        let input
        try{input=JSON.parse(Buffer.concat(items).toString())}catch{return send(400,{error:'请求格式错误'})}
        if(!input || typeof input!=='object' || !Object.hasOwn(store.roles,input.role))return send(403,{error:'请先选择演示身份'})
        if(url.pathname==='/api/notice'&&input.action!=='notice.parse')return send(400,{error:'此处仅接收活动通知'})
        if(input.action==='reset' && input.role==='M004' && input.confirm==='RESET'){
          resetDemo(store,reviewExamples)
          return send(200,{ok:true})
        }
        const result=await require('./actions').perform(store,input)
        return send(200,result||{ok:true})
      }
      send(404,{error:'页面不存在'})
    }catch(e){
      if(e.status)return send(e.status,{error:e.message})
      console.error('服务请求异常',e.code||e.name)
      send(500,{error:'本机服务异常，请刷新重试'})
    }
  })
  server.on('upgrade',(req,socket)=>require('./coach-call').upgrade(store,req,socket))
  server.once('close',()=>store.db.close())
  return server
}
if(require.main===module){
  if(process.argv.includes('--reset')){
    const s=openStore(dbDefault)
    resetDemo(s);s.db.close()
    console.log('本地演示样本已恢复，请刷新页面。')
  }else{
    const app=createApp()
    const port=Number(process.env.DEMO_PORT||3210)
    app.listen(port,'127.0.0.1',()=>console.log('永联文体俱乐部  http://127.0.0.1:'+port+'/'))
  }
}
module.exports={createApp}
