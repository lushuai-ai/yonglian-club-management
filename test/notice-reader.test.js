'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {readFiles}=require('../notice-reader')
const text=value=>({name:'通知.TXT',base64:Buffer.from(value).toString('base64')})

test('通知按选取顺序合并 UTF-8、GB18030 和带 BOM 的 UTF-16 文本',async()=>{
  const files=[text('\ufeff一、活动名称\r\n俱乐部交流赛'),{name:'时间.txt',base64:'tv6horvutq/Ksbzk'},
    {name:'补充.txt',base64:Buffer.from('\ufeff2026年2月15日','utf16le').toString('base64')}]
  assert.equal(await readFiles(files),'一、活动名称\n俱乐部交流赛\n\n二、活动时间\n\n2026年2月15日')
})

test('通知限制文件数量、格式、编码和内容长度，不能无提示略过损坏文件',async()=>{
  const valid=text('有效正文')
  for(const files of [[],[valid,null],Array(7).fill(valid),[{...valid,name:'文件.doc'}],
    [valid,{name:'错.pdf',base64:'%%??'}],[text('  ')],[text('空\u0000字')],[text('文'.repeat(120001))]]){
    await assert.rejects(readFiles(files),{status:400})
  }
})

// Tiny synthetic ZIP fixtures containing only word/document.xml. No user files are stored.
test('DOCX 保留段落、表格和混排顺序，拒绝 DTD', {skip:process.platform!=='win32'},async()=>{
  const doc={name:'通知.docx',base64:'UEsDBBQAAAAIAFwGkV2ad77c0wAAAHwBAAARAAAAd29yZC9kb2N1bWVudC54bWyzKbdKyU8uzU3NK1GoyM3JK7Yqt1XKKCkpsNLXL07OSM1NLNbLL0jNq8jNScsvyk0sKdbLL0rXL88vSikoyk9OLS7OzEvPzdE3MjAw089NzMxTsrMpt0rKT6kE0QUgoghElNg92dHwuKHx2ZbdT7tWPJ3Q+3z5Bht9kDiILAKTYNXIWp5O6Hg6ZSOKMrjci4Urnu2ZgtWIkqQcMAVRmYzd1Cf7Nz7ZOeFl8wosRoBEwNowNb9c1PJ83XRDAwMDg6etzbj1giiIGNg1+rAw0UeEtx0AUEsBAhQAFAAAAAgAXAaRXZp3vtzTAAAAfAEAABEAAAAAAAAAAAAAAIABAAAAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAABAAEAPwAAAAIBAAAAAA=='}
  assert.equal(await readFiles([text('前页'),doc,text('后页')]),'前页\n\n一、活动名称\n合唱表演\n合唱俱乐部\t预算10000元\n\n后页')
  const unsafe={name:'通知.docx',base64:'UEsDBBQAAAAIAFwGkV0jeeVmMwAAADEAAAARAAAAd29yZC9kb2N1bWVudC54bWyzUXTxdw6JDHBVqFCItlF09QvxDIlUSFVQSkpMUbKLtbOpsLMpsVNLtbbRL7Gz0a+wAwBQSwECFAAUAAAACABcBpFdI3nlZjMAAAAxAAAAEQAAAAAAAAAAAAAAgAEAAAAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAEAAQA/AAAAYgAAAAAA'}
  await assert.rejects(readFiles([unsafe]),{status:400})
})
