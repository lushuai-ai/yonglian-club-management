'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {crc32}=require('node:zlib')

// Read the stored entries via the central directory, checking offsets and CRCs.
function entries(bytes){
  assert.ok(bytes instanceof Uint8Array)
  const zip=Buffer.from(bytes),end=zip.length-22
  assert.equal(zip.readUInt32LE(end),0x06054b50)
  let pos=zip.readUInt32LE(end+16)
  const files={}
  for(let i=0;i<zip.readUInt16LE(end+10);i++){
    assert.equal(zip.readUInt32LE(pos),0x02014b50)
    assert.equal(zip.readUInt16LE(pos+10),0)
    const len=zip.readUInt16LE(pos+28),offset=zip.readUInt32LE(pos+42)
    const path=zip.toString('utf8',pos+46,pos+46+len)
    assert.equal(zip.readUInt32LE(offset),0x04034b50)
    const start=offset+30+len
    const data=zip.subarray(start,start+zip.readUInt32LE(pos+20))
    assert.equal(crc32(data),zip.readUInt32LE(pos+16))
    files[path]=data.toString('utf8')
    pos+=46+len
  }
  assert.equal(pos,end)
  return files
}

test('台账 Excel 冻结首行并可筛选，保留中文和数值，文本不执行公式',async()=>{
  const {ledgerWorkbook}=await import('../public/ledger-xlsx.js')
  const files=entries(ledgerWorkbook([
    ['编号','活动名称','预算金额（元）','参与人数','备注'],
    ['001','合唱 & <舞蹈>',620.35,0,'=1+1'],
    ['002','交流会',null,10,'首行\n次行\u0001']
  ]))
  assert.match(files['xl/workbook.xml'],/sheet name="活动台账"/)
  const sheet=files['xl/worksheets/sheet1.xml']
  assert.match(sheet,/ySplit="1" topLeftCell="A2"[^>]*state="frozen"/)
  assert.match(sheet,/<autoFilter ref="A1:E3"/)
  assert.match(sheet,/001<\/t>/)
  assert.match(sheet,/合唱 &amp; &lt;舞蹈&gt;/)
  assert.match(sheet,/r="C2"[^>]*><v>620\.35<\/v>/)
  assert.match(sheet,/r="D2"[^>]*><v>0<\/v>/)
  assert.match(sheet,/r="E2"[^>]*t="inlineStr".*>=1\+1<\/t>/)
  assert.match(sheet,/首行\n次行<\/t>/)
  assert.doesNotMatch(sheet,/r="C3"|<f[ >]/)
})
