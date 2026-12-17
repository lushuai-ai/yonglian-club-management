'use strict'
const path=require('node:path')
const {spawn}=require('node:child_process')

const maxBytes=15*1024*1024
const errors={
  format:'文件损坏、已加密或格式不受支持，请上传原始通知或粘贴正文',
  docx:'Word 文件过大或格式异常，请另存为 DOCX 后重试',
  ocr:'本机缺少中文文字识别，请安装 Windows 中文 OCR 语言包或粘贴通知正文',
  pixels:'图片过大，请压缩至 3600 万像素以内，长边不超过 16000 像素',
  pages:'一次最多解析 12 页 PDF，请拆分后再上传',
  empty:'部分页面未识别到文字，请换用更清晰的文件或粘贴正文',
  'text-limit':'通知超过 8 万字，请截取相关内容上传',
  runtime:'本机未能启动 Windows 文件解析，请改用 TXT 或粘贴正文'
}
function issue(message){
  return Object.assign(new Error(message),{status:400})
}
function decodeText(bytes){
  if(bytes.length>500000)throw issue(errors['text-limit'])
  const unicode=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':null
  for(const encoding of unicode?[unicode]:['utf-8','gb18030']){
    let text
    try{text=new TextDecoder(encoding,{fatal:true}).decode(bytes)}catch{continue}
    if(!/[\u0000-\u0008\u000e-\u001f]/.test(text))return text
  }
  throw issue('TXT 编码无效，请另存为 UTF-8 编码后再试')
}

// The server passes only file types and bytes. Neither user-supplied paths nor uploaded
// text are ever treated as commands. The worker has no network or external API dependency.
function readDocuments(files){
  if(process.platform!=='win32')throw issue(errors.runtime)
  const shell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  return new Promise((resolve,reject)=>{
    const worker=spawn(shell,['-NoProfile','-NonInteractive','-File',path.join(__dirname,'notice-reader.ps1')],
      {windowsHide:true,stdio:['pipe','pipe','ignore']})
    let data=''
    const abort=message=>{
      worker.kill()
      reject(issue(message))
    }
    const timer=setTimeout(()=>abort('识别超时，请减少页数或粘贴通知正文'),60000)
    worker.stdout.setEncoding('utf8')
    worker.stdout.on('data',chunk=>{
      data+=chunk
      if(data.length>1024*1024)abort(errors['text-limit'])
    })
    worker.stdin.on('error',()=>abort(errors.runtime))
    worker.on('error',()=>reject(issue(errors.runtime)))
    worker.on('close',code=>{
      clearTimeout(timer)
      if(code!==0)return reject(issue(errors.runtime))
      let result
      try{result=JSON.parse(data)}catch{return reject(issue(errors.format))}
      if(result.error||result.texts?.length!==files.length)return reject(issue(errors[result.error]||errors.format))
      resolve(result.texts)
    })
    worker.stdin.end(JSON.stringify(files))
  })
}
async function readFiles(files){
  if(!Array.isArray(files)||!files.length||files.length>6)throw issue('每次请选择 1 至 6 个文件')
  let size=0
  const docs=[]
  const output=files.map(file=>{
    const type=typeof file?.name==='string'?path.extname(file.name).slice(1).toLowerCase():''
    if(!['jpg','jpeg','png','webp','pdf','docx','txt'].includes(type))throw issue('仅支持 JPG、PNG、WebP、PDF、DOCX 或 TXT 文件')
    const {base64}=file
    if(typeof base64!=='string'||!base64||base64.length%4||!/^[a-z0-9+/]+={0,2}$/i.test(base64))throw issue(errors.format)
    size+=Buffer.byteLength(base64,'base64')
    if(size>maxBytes)throw issue('通知文件合计不能超过 15 MB')
    if(type==='txt')return decodeText(Buffer.from(base64,'base64'))
    docs.push({type,base64})
    return null
  })
  const pages=docs.length?await readDocuments(docs):[]
  const text=output.map(value=>{
    const page=(value??pages.shift()).replace(/\r\n?/g,'\n').trim()
    if(!page)throw issue(errors.empty)
    return page
  }).join('\n\n')
  if(text.length>80000)throw issue(errors['text-limit'])
  return text
}
module.exports={readFiles}
