// A single-sheet XLSX is a ZIP of XML parts. Store them without compression
// so the download stays synchronous in the browser and needs no server upload.
function zip(files){
  const encoder=new TextEncoder(),parts=[],directory=[]
  let offset=0
  for(const [path,xml] of Object.entries(files)){
    const name=encoder.encode(path),data=encoder.encode(xml)
    let crc=-1
    for(const byte of data){
      crc^=byte
      for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
    }
    const local=new Uint8Array(30+name.length),central=new Uint8Array(46+name.length)
    const head=new DataView(local.buffer),index=new DataView(central.buffer)
    head.setUint32(0,0x04034b50,true)
    head.setUint16(4,20,true)
    head.setUint16(12,33,true) // ZIP epoch, 1980-01-01
    head.setUint32(14,~crc,true)
    head.setUint32(18,data.length,true)
    head.setUint32(22,data.length,true)
    head.setUint16(26,name.length,true)
    local.set(name,30)
    index.setUint32(0,0x02014b50,true)
    index.setUint16(4,20,true)
    central.set(local.subarray(4,30),6)
    index.setUint32(42,offset,true)
    central.set(name,46)
    parts.push(local,data)
    directory.push(central)
    offset+=local.length+data.length
  }
  const size=directory.reduce((sum,entry)=>sum+entry.length,0)
  const out=new Uint8Array(offset+size+22),end=new DataView(out.buffer,offset+size)
  let pos=0
  for(const part of [...parts,...directory]){out.set(part,pos);pos+=part.length}
  end.setUint32(0,0x06054b50,true)
  end.setUint16(8,directory.length,true)
  end.setUint16(10,directory.length,true)
  end.setUint32(12,size,true)
  end.setUint32(16,offset,true)
  return out
}

const ns='http://schemas.openxmlformats.org'
const main=ns+'/spreadsheetml/2006/main',rel=ns+'/officeDocument/2006/relationships'
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.'
const styles=`<styleSheet xmlns="${main}">
  <fonts count="3"><font><sz val="11"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="11"/><color rgb="FF933509"/></font></fonts>
  <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFC64614"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFEFE6"/></patternFill></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="7">
    <xf xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf xfId="0" numFmtId="4" applyNumberFormat="1"/>
    <xf xfId="0" numFmtId="10" applyNumberFormat="1"/>
    ${[0,4,10].map(id=>`<xf xfId="0" fontId="2" fillId="3" numFmtId="${id}" applyFont="1" applyFill="1" applyNumberFormat="1"/>`).join('')}
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

function column(n){
  let name=''
  for(;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name
  return name
}
const xml=s=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'')
  .replace(/_x([0-9a-f]{4})_/gi,'_x005F_x$1_')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

export function ledgerWorkbook(rows,{sheetName='活动台账',totalRow=false}={}){
  const [headers]=rows
  const widths=headers.map(()=>12)
  // Each pair contains the ordinary row and total row styles respectively.
  const formats=headers.map(h=>h==='执行率'?[3,6]:/金额|费用|预算|实付|（元）/.test(h)?[2,5]:[0,4])
  const contents=rows.map((row,i)=>{
    const total=totalRow&&i===rows.length-1
    const cells=row.map((value,j)=>{
      if(value==null)return ''
      const ref=column(j+1)+(i+1)
      const text=String(value)
      const width=text.replace(/[^\x00-\x7f]/gu,'XX').length+(i?2:6)
      widths[j]=Math.max(widths[j],Math.min(52,width))
      if(Number.isFinite(value)){
        const style=formats[j][total?1:0]
        return `<c r="${ref}" s="${style}"><v>${value}</v></c>`
      }
      // Even text starting with '=' is an explicit string, never a formula.
      return `<c r="${ref}" s="${total?4:i?0:1}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`
    }).join('')
    return `<row r="${i+1}"${i?'':' ht="24" customHeight="1"'}>${cells}</row>`
  }).join('')
  const cols=widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')
  const extent='A1:'+column(headers.length)
  return zip({
    '[Content_Types].xml':`<Types xmlns="${ns}/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${mime}sheet.main+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="${mime}styles+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}worksheet+xml"/>
    </Types>`,
    '_rels/.rels':`<Relationships xmlns="${ns}/package/2006/relationships">
      <Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`,
    'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${rel}">
      <sheets><sheet name="${xml(sheetName).replaceAll('"','&quot;')}" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`,
    'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${ns}/package/2006/relationships">
      <Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/>
    </Relationships>`,
    'xl/styles.xml':styles,
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${main}">
      <dimension ref="${extent}${rows.length}"/>
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>${cols}</cols><sheetData>${contents}</sheetData><autoFilter ref="${extent}${rows.length-(totalRow?1:0)}"/>
    </worksheet>`
  })
}
