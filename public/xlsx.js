// The membership template stores only A–E in the first sheet. Ignore formula helpers,
// media, macros, relationships and all other sheets. Only the five fields leave the browser.
const decoder=new TextDecoder('utf-8',{fatal:true})
function verify(ok,reason='Excel 文件不完整，请用模板另存为 .xlsx'){if(!ok)throw Error(reason)}
async function extract(file){
  verify(file.size>22&&file.size<=5*1024*1024,'请选择不超过 5 MB 的 .xlsx 文件')
  const buffer=await file.arrayBuffer(), view=new DataView(buffer)
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true)
  let end=buffer.byteLength-22
  while(end>=0 && u32(end)!==0x06054b50)end--
  verify(end>=0 && u16(end+10)<500)
  let pos=u32(end+16)
  const out={}
  for(let i=0;i<u16(end+10);i++){
    verify(u32(pos)===0x02014b50)
    const method=u16(pos+10),size=u32(pos+20),n=u16(pos+28),offset=u32(pos+42)
    const name=decoder.decode(buffer.slice(pos+46,pos+46+n))
    pos+=46+n+u16(pos+30)+u16(pos+32)
    if(!['xl/worksheets/sheet1.xml','xl/sharedStrings.xml','xl/workbook.xml'].includes(name))continue
    verify([0,8].includes(method)&&u32(offset)===0x04034b50)
    const start=offset+30+u16(offset+26)+u16(offset+28)
    const blob=new Blob([buffer.slice(start,start+size)])
    const stream=method===8?blob.stream().pipeThrough(new DecompressionStream('deflate-raw')):blob.stream()
    const reader=stream.getReader()
    let len=0,parts=[]
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      len+=value.length
      if(len>6*1024*1024){await reader.cancel();throw Error('工作表过大，请按模板分批导入')}
      parts.push(value)
    }
    const xml=decoder.decode(await new Blob(parts).arrayBuffer())
    verify(!/<!DOCTYPE|<!ENTITY/i.test(xml))
    const doc=new DOMParser().parseFromString(xml,'application/xml')
    verify(!doc.querySelector('parsererror'))
    out[name]=doc
  }
  verify(out['xl/worksheets/sheet1.xml'])
  return out
}
const tags=(el,name)=>el?[...el.getElementsByTagNameNS('*',name)]:[]
const strings=el=>tags(el,'t').map(x=>x.textContent).join('')
export async function readMembers(file){
  const files=await extract(file)
  const names=tags(files['xl/sharedStrings.xml'],'si').map(strings)
  const first=tags(files['xl/workbook.xml'],'workbookPr')[0]
  const epoch=['1','true'].includes(first?.getAttribute('date1904'))?24107:25569
  const lines=[]
  for(const row of tags(files['xl/worksheets/sheet1.xml'],'row')){
    const values=['','','','','']
    for(const cell of tags(row,'c')){
      const key=cell.getAttribute('r')?.match(/^([A-E])\d+$/)?.[1]
      if(!key)continue
      const index='ABCDE'.indexOf(key)
      verify(!tags(cell,'f').length,'请将前五列的公式转换为值再导入')
      const raw=tags(cell,'v')[0]?.textContent||''
      const type=cell.getAttribute('t')
      let value=type==='s'?names[+raw]||'':type==='inlineStr'?strings(cell):raw
      if(index>=3 && /^\d{1,5}(?:\.\d+)?$/.test(value))value=new Date((Math.trunc(+value)-epoch)*86400000).toISOString().slice(0,10)
      if(index>=3)value=value.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:T.*)?$/,(_,y,m,d)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'))
      values[index]=value.trim()
    }
    if(values.some(Boolean))lines.push({row:+row.getAttribute('r'),values})
  }
  const headers=lines.shift()?.values
  verify(headers&&['人员编号','姓名','俱乐部名称','入会日期','退会日期'].every((h,i)=>headers[i].startsWith(h)),'未识别模板的前五列，请先下载会员模板')
  verify(lines.length>0&&lines.length<=500,'请填写 1 至 500 条会员记录')
  verify(!lines.some(line=>line.values.some(v=>/\d{11}/.test(v))),'检测到疑似手机号或证件号，文件未上传。请仅使用脱敏的测试名单。')
  return lines
}
