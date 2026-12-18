'use strict'
const {ACTIVITY_LEVELS,OUTREACH}=require('./public/activity-types.js')
// Only these labels may populate the form. The club and booking status never come from the document.
const headings={
  name:'活动名称|活动主题|赛事名称|比赛名称|项目名称|主题',
  when:'活动日期|活动时间|比赛时间|举行时间|时间安排|开始日期|日期|时间',
  start:'活动开始时间|开始时间',end:'活动结束时间|结束时间|结束日期',
  location:'活动地点|比赛地点|活动地址|集合地点|活动场地|活动场所|地点',
  deadline:'报名截止时间|报名截止日期|报名截止|截止报名时间',
  activityType:'活动类型|参与方式',level:'活动级别|比赛级别|活动等级',
  serviceUnit:'服务单位',lecturers:'授课或交流人员|授课人员|交流人员',teachingHours:'授课课时',
  organizer:'主办单位|主办组织|主办方|主办',implementer:'承办单位|实施单位|开展单位|承办方|承办',
  handler:'经办人|联系人|活动负责人',purpose:'活动目的|举办目的|活动宗旨|活动意义',
  attendees:'参加人员|参与人员|参与团队|参加团队|参演团队|参与团体|参与队伍|参赛队伍|参赛人员|活动对象|参加对象|参与对象',
  plannedParticipants:'计划参与人数|计划参加人数|参与人数|参加人数|预计人数|计划人数|活动人数',
  plannedPerformers:'计划演员人数|演员人数|参演人数',capacity:'报名名额|招募人数|报名人数上限|招募名额|名额限制',
  plan:'活动方案|比赛方案|活动内容|活动安排|活动流程|参演节目|演出节目|比赛项目|比赛内容|活动议程|活动形式|具体安排',
  works:'报送项目及条件|参赛项目及要求|参评要求|作品要求|参赛要求|节目要求',
  eligibility:'报送资格|申报资格|参赛资格|参赛条件|参评资格',
  phases:'程序安排|阶段安排|工作安排|实施步骤',
  materials:'报送材料|申报材料|提交材料|报名材料',
  delivery:'报送时间、地点|报送时间及地点|报送时间和地点|报送时间|报送截止时间|报送截止日期|申报时间|报送期限',
  budget:'费用预算|经费预算|活动预算|预算明细|预算费用|费用明细|经费安排|经费来源|活动经费|预算|经费',
  other:'注意事项|有关要求|工作要求|报名方式|报名办法|组织机构|组织单位|其他事项|报送要求|报送数量|附件'
}
const subsections=new Set(['budget','plan','works','eligibility','phases','materials','delivery'])
const byLabel=new Map(Object.entries(headings).flatMap(([name,s])=>s.split('|').map(v=>[v,name])))
const labels=[...byLabel.keys()].sort((a,b)=>b.length-a.length).join('|')
// OCR may miss a horizontal chapter number while retaining the list separator.
const numbered=/^(?:、|第?[一二三四五六七八九十\d]{1,3}(?:[、)]|\.(?!\d))|\([一二三四五六七八九十\d]{1,3}\))\s*/
const labelLine=new RegExp('^('+labels+')(?:[:、 ]+|$|(?=\\d))')
const inline=new RegExp('(?:[,;] *| )(?=(?:'+labels+'):)', 'g')
const clean=s=>s.replace(/[\s|]/g,'').replace(/[。；;]$/,'')
function sections(text){
  const rows={intro:[]}
  let key='intro'
  const normalized=text.normalize('NFKC').replace(/\r\n?/g,'\n').replace(/\u200b|\ufeff/g,'')
    .replace(/[^\S\n]+/g,' ').replace(/ ?: ?/g,':').replace(inline,'\n').replace(/(“[^“”]{1,80})(?:"|'')/g,'$1”')
  for(let raw of normalized.split('\n')){
    raw=raw.trim()
    if(!raw)continue
    const plain=raw.replace(numbered,'').trim()
    const table=plain.replace(/ *\|+ */g,' ')
    const heading=table.match(labelLine)
    if(heading){
      key=byLabel.get(heading[1])
      rows[key]??=[]
      if(key==='plan')rows[key].push(heading[1]+'：')
      raw=table.slice(heading[0].length)
    }else if(/^(?:总预算|预算总额|预算合计|经费合计|费用合计|合计金额|总经费)/.test(plain)||
        /名称.{0,8}数量.{0,8}单位.{0,8}单价.{0,10}小计/.test(table)){
      key='budget'
      rows[key]??=[]
    }else if(raw!==plain&&!subsections.has(key)){
      key='other'
      rows[key]??=[]
    }
    if(raw)rows[key].push(raw)
  }
  return Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,v.join('\n')]))
}
const two=n=>String(n).padStart(2,'0')
function dates(s,year){
  const result=[]
  for(const m of s.matchAll(/(?:(\d{4})[年./-])?(\d{1,2})[月./-](\d{1,2})[日号]?/g)){
    const date=(m[1]||year)+'-'+two(m[2])+'-'+two(m[3])
    if(Number.isFinite(Date.parse(date))&&new Date(date).toISOString().startsWith(date))result.push(date)
  }
  return result
}
function times(s){
  const result=[]
  let period=''
  for(const m of s.matchAll(/(上午|中午|下午|晚上|早上|晚)?(\d{1,2})(?::(\d{1,2})|[点时](?:(\d{1,2})分?|半)?)/g)){
    period=m[1]||period
    let hour=Number(m[2])
    const minute=m[3]||m[4]||(m[0].endsWith('半')?30:0)
    if(/下午|晚上|晚|中午/.test(period)&&hour<12)hour+=12
    if(hour<24&&minute<60)result.push(two(hour)+':'+two(minute))
  }
  return result
}
// Keep the boundary between a numeric date and a one-digit hour, e.g. 2026-04-25 8:45.
const timingText=s=>s.replace(/(?<=\d)\s+(?=\d{1,2}[:点时])/g,'T').replace(/\s+/g,'')
function timing(parts,fields,warnings){
  const s=[parts.when,parts.start,parts.end].filter(Boolean).map(timingText).join(' ')
  const year=s.match(/(\d{4})[年./-]/)?.[1]||parts.intro.match(/(20\d\d)年/)?.[1]||'2026'
  const [date,last]=dates(s.replace(/(\d+月)(\d+日?)([至到~—-])(?=\d{1,2}日)/,'$1$2$3$1'),year)
  const [startTime,endTime]=times([parts.when,parts.start].filter(Boolean).map(timingText).join(' '))
  if(date)fields.date=date
  if(last&&date!==last)fields.endDate=last
  if(startTime)fields.startTime=startTime
  const end=times(timingText(parts.end||''))[0]||endTime
  if(end)fields.endTime=end
  if(parts.deadline){
    const deadline=timingText(parts.deadline)
    const d=dates(deadline,year)[0],t=times(deadline)[0]
    if(d&&t)fields.deadline=d+'T'+t
    else warnings.push('报名截止时间不完整，请手动核实。')
  }
  if(date&&!date.startsWith('2026-'))warnings.push('通知中的日期不在本年度，请核对。')
}
function teamNames(clubName,aliases){
  const name=clean(clubName).replace(/俱乐部$/,'')
  const extra={合唱:['示例合唱团'],舞蹈:['示例舞团'],书画:['示例书画社'],管弦乐:['管弦乐团']}
  return [...new Set([clubName,...aliases,...(extra[name]||[])].map(clean).filter(Boolean))].sort((a,b)=>b.length-a.length)
}
function participation(parts,teams,fields,warnings){
  const list=clean(parts.attendees||'')
  const groups=list.split(/[、,;。]|(?<=[人名)])(?:和|及|与)/)
  const own=groups.filter(g=>teams.some(name=>g.includes(name))||
    (teams.includes('合唱俱乐部')&&/^合唱团[(\d]/.test(g)))
  if(list)fields.attendees=own.length?own.join('、'):list
  const count=own.length===1&&own[0].match(/(\d{1,6})[人名]/)
  if(count)fields.plannedParticipants=Number(count[1])
  for(const key of ['plannedParticipants','plannedPerformers','capacity']){
    const m=clean(parts[key]||'').match(/^(\d{1,7})(?:[人名]|$)/)
    if(m&&Number(m[1])<=(key==='capacity'?10000:1000000)&&Number(m[1])>0){
      if(!fields[key])fields[key]=Number(m[1])
      else if(fields[key]!==Number(m[1]))warnings.push('本队人数与文件人数不一致，已优先采用本队人数。')
    }
  }
}

const price='(?:\\d{1,3}(?:,\\d{3})+|\\d{1,8})(?:\\.\\d{1,2})?万?'
function cents(s){
  if(!s)return null
  const value=Math.round(Number(s.replace(/[,万]/g,''))*(s.endsWith('万')?1000000:100))
  return Number.isSafeInteger(value)&&value>0&&value<=9999999999?value:null
}
const sum=rows=>rows.reduce((total,r)=>total+r.amount,0)
const money=n=>(n/100).toLocaleString('zh-CN')+' 元'
const grand=new RegExp('(?:预算总(?:额|计)|费用合计|总经费|总预算|总金额|总计|合计(?:金额)?)(?:\\(元\\))?[:为共约¥￥]*('+price+')(?![\\d.])','g')
const share=new RegExp('^(?:承担|负担|出资|分摊|列支|小计|预算|费用|为|[:(¥￥])*('+price+')元')
const single=new RegExp('^([\\u4e00-\\u9fff]{2,25}?)[:¥￥]*('+price+')元?$')
const count=String.raw`\d{1,7}(?:\.\d{1,3})?`
const quantityCell=String.raw`(?:${count}(?:[人名件辆]? *[×*xX] *${count}(?:天|日|次|场|晚)?)?|/)`
const priceCell=String.raw`(?:[¥￥]?${price}元?|/)`
const rowPattern=new RegExp(String.raw`^(.{1,60}?)\s+(${quantityCell})\s*([\u4e00-\u9fff/·]{1,12})\s+(${priceCell})\s+(${priceCell})(?:\s+(.+))?$`)
function tableRow(row,warnings){
  const category=clean(row[1]).replace(/^.*(?:俱乐部|合唱团|舞团|乐团|其他)/,'')
  if(!category)return
  const remark=chinese((row[6]||'').trim()).slice(0,500)
  const unit=row[3]
  const factors=row[2].match(/[\d.]+/g)||[]
  const product=factors.reduce((n,x)=>n*Math.round(Number(x)*1000),1)
  const quantity=product/(1000**factors.length)
  const countValid=factors.length&&quantity>0&&quantity<=1000000&&Math.round(quantity*1000)/1000===quantity
  const moneyCell=s=>cents(s.replace(/[¥￥元]/g,''))
  const unitPrice=moneyCell(row[4]),amount=moneyCell(row[5])
  const detail={category}
  if(remark)detail.remark=remark
  if(countValid){
    detail.quantity=quantity
    if(factors.length>1)detail.quantityExpression=factors.join('×')
  }
  if(unit!=='/')detail.unit=unit
  if(!amount){
    if(!unitPrice&&/(?:由.{1,40}(?:承担|负担|支付)|外部承担)/.test(remark))
      return {...detail,covered:true,amount:0,unitPrice:0}
    warnings.push('部分费用缺少小计或承担方，未自动计价，请核对。')
    return
  }
  // Preserve the stated subtotal for review, never recalculate a dubious scan.
  if(!countValid||!unitPrice||unit==='/')return {category,amount}
  if(Math.round(Math.round(quantity*1000)*unitPrice/1000)!==amount){
    warnings.push('预算表存在数量乘单价与小计不符的项目，已保留小计，请核对原件。')
    return {category,amount}
  }
  const supplier=remark.match(/(?:指定)?供应商[：.、 ]+([^，。；（）]{1,80})/)?.[1]||
    remark.match(/由([^，。；（）]{2,80}?)代购/)?.[1]
  if(supplier)detail.supplier=supplier.trim()
  return {...detail,unitPrice,amount}
}
const clubs=/俱乐部|合唱团|舞团|乐团|书画社|戏剧社|队伍/
function budget(parts,teams,warnings){
  const text=parts.budget||''
  const content=clean(text)
  const totals=[...new Set([...content.matchAll(grand)].map(m=>cents(m[1])).filter(Boolean))]
  const direct=content.match(new RegExp('^[¥￥]?('+price+')元?$'))
  const total=totals.length===1?totals[0]:cents(direct?.[1])
  if(totals.length>1)warnings.push('检测到多个合计金额，请核对文件中的费用合计。')
  const isOwn=s=>teams.some(name=>s.includes(name))
  if(!text)return {total:null,lines:[]}
  // Adjacent names in a summary (e.g. 合唱俱乐部和舞蹈俱乐部) must not be treated as one payer.
  const others=s=>clubs.test(teams.reduce((rest,team)=>rest.replaceAll(team,''),clean(s)).replace(/(?:本|所属|出资)俱乐部/g,''))
  const multi=[parts.intro,parts.name,parts.attendees,parts.plan,parts.organizer,parts.implementer,text].filter(Boolean).some(others)||
    /管理费支出|分摊|分担/.test(content)
  const shares=new Set()
  for(const team of teams){
    for(let pos=content.indexOf(team);pos>=0;pos=content.indexOf(team,pos+team.length)){
      // “A 俱乐部和 B 俱乐部出资” is a shared sum, even though B directly precedes it.
      if(/(?:俱乐部|合唱团|舞团|乐团|书画社|戏剧社)(?:和|及|与|、|,)$/.test(content.slice(Math.max(0,pos-6),pos)))continue
      const value=cents(content.slice(pos+team.length,pos+team.length+50).match(share)?.[1])
      if(value)shares.add(value)
    }
  }
  const rows=[],details=[],unclear=[]
  let owner=''
  for(const raw of text.split('\n')){
    const line=raw.replace(/[|｜]/g,' ').trim().replace(/^\d{1,2}[、.\s]+/,'')
    if(others(line)||/^其他/.test(line))owner='other'
    else if(isOwn(line))owner='own'
    const row=line.match(rowPattern)
    if(row){
      const detail=tableRow(row,warnings)
      if(detail)rows.push({owner,...detail})
      continue
    }
    // Small table cells are often blurred. A matching quantity and unit price
    // may identify a category, but must never generate an amount on their own.
    if(owner==='own'&&isOwn(line)){
      const cells=line.split(/\s+/)
      const i=cells.findIndex(c=>teams.includes(c))
      if(i>=0&&/^[\u4e00-\u9fff]{2,25}$/.test(cells[i+1])&&/^\d{1,6}$/.test(cells[i+2])&&
          /^[\dDO]{1,8}$/.test(cells[i+4])){
        unclear.push({category:cells[i+1],cost:Number(cells[i+2])*Number(cells[i+4].replace(/[DO]/g,'0'))*100})
      }
    }
    for(const item of clean(line).split(/[、;。]|,(?!\d)/)){
      const match=item.match(single)
      if(!match||/共计|总计|小计|合计|预算|俱乐部|合唱团|舞团|乐团|总额/.test(match[1]))continue
      const amount=cents(match[2])
      if(amount)details.push({owner,category:match[1],amount})
    }
  }
  const own=(rows.length?rows:details).filter(r=>r.owner==='own'||!multi&&!r.owner)
    .map(({owner,...detail})=>detail)
  if(rows.length&&total&&sum(rows)!==total)warnings.push('识别的表格明细与总额不符，可能有缺项，请核对原件。')
  if(!rows.length&&/单位?价.{0,12}小计/.test(content))warnings.push('未能完整识别预算表明细，请核对原件和费用说明。')
  if(shares.size>1){
    warnings.push('本俱乐部有多处金额且不一致，未自动填写预算。')
    return {total,lines:[]}
  }
  const shareAmount=[...shares][0]
  let lines=own
  if(shareAmount){
    if(total&&(shareAmount>total||multi&&shareAmount===total)){
      warnings.push('无法区分本队份额和文件合计，请核实后填写。')
      return {total,lines:[]}
    }
    if(shareAmount!==sum(own)){
      if(own.length)warnings.push('本队表格小计与分摊说明不一致，请核对。')
      const matched=!own.length&&unclear.length===1&&unclear[0].cost===shareAmount
      lines=[{category:matched?unclear[0].category:'本队活动经费',amount:shareAmount}]
    }
  }else if(!multi&&total&&(!own.length||sum(own)!==total)){
    if(own.length)warnings.push('已识别的费用项目与合计不符，请核对。')
    else if(!/单位?价.{0,12}小计/.test(content))lines=[{category:'活动经费',amount:total}]
  }
  if(multi&&total&&sum(lines)>=total)lines=[]
  if(multi){
    const label=total?'整场合计 '+money(total)+'，':''
    warnings.push(label+(lines.length?'仅带入本俱乐部 '+money(sum(lines))+'，请核对。':'无法确认本俱乐部份额，未自动填写预算。'))
  }
  if(lines.length>30){
    warnings.push('明细超过 30 项，请合并后手动填写。')
    lines=[]
  }
  return {total,lines}
}

// Scans contain both hard line breaks and true lists of organizations.
const chinese=s=>s.replace(/[(),:;]/g,c=>({'(':'（',')':'）',',':'，',':':'：',';':'；'})[c])
const organization=s=>chinese(clean(s.replace(/(?<=[局院校馆所委部会团社处司台心厅])\n+(?=[\u4e00-\u9fff])/g,'、')))
function noticePlan(parts,clubName,fields,warnings){
  const compact=key=>clean(parts[key]||'')
  const eligibility=compact('eligibility')
  const qualification=eligibility.match(/(?:表演者|参赛者|参赛人员|参赛选手|申报人)(?:须|应|必须)(?:是|为)([^。]{2,320})/)
  if(!fields.attendees&&qualification)fields.attendees=chinese(qualification[1])
  const notes=[]
  const reference=parts.intro.replace(/[ \t]/g,'').match(/^[\u4e00-\u9fff]{2,16}〔\d{4}〕\d{1,6}号/m)
  if(reference)notes.push('文件依据：'+reference[0])
  const name=clubName.replace(/俱乐部$/,'')
  const categories=[name,...({管弦乐:['器乐'],歌唱:['声乐'],街舞:['舞蹈']}[name]||[])]
  const relevant=s=>categories.some(category=>category&&s.includes(category))
  const rules=compact('works').split(/[。;]/).map(x=>x.replace(/^\d+[.·,、]/,''))
  const common=rules.find(x=>/作品.*(?:须为|应是|应为|必须是).{0,20}原创作品/.test(x))
  const own=rules.find(x=>relevant(x)&&/时长|时间长度|演出人数|参赛人数/.test(x))
  const excluded=eligibility.match(/(?:已入选|已获奖|已参加)[^。]{2,180}(?:不再参评|不得参赛|不予参评|不能参加)/)
  if(common||excluded)notes.push('作品要求：'+[common,excluded?.[0]].filter(Boolean).map(chinese).join('。')+'。')
  if(own){
    notes.push('本队要求：'+chinese(own)+'。')
    if(!fields.plannedPerformers&&/人数/.test(own))warnings.push('文件中的人数限制已写入方案，请按本队实际情况填写演员人数、参与人数及报名名额。')
  }
  // Month ranges are guidance, not dates. OCR routinely reads a short dash as a middle dot.
  const phases=compact('phases').replace(/(?<=\d)[·—~\-](?=\d{1,2}月)/g,'至')
  const stages=[...phases.matchAll(/\([一二三四五六七八九十\d]{1,3}\)([^。0-9]{1,24}?)\((\d{1,2}(?:至\d{1,2})?月)份?\)/g)]
  if(stages.length)notes.push('程序安排：'+stages.map(m=>m[2]+chinese(m[1])).join('，')+'。')
  const materials=compact('materials').split(/(?:^|(?<=。))\d{1,2}[.·,、]/).filter(Boolean)
  const relevantMaterials=materials.find(relevant)||(materials.length===1?materials[0]:null)
  if(relevantMaterials)notes.push('报送材料：'+chinese(relevantMaterials.replace(/艺术门类十作品名称/g,'艺术门类＋作品名称')).replace(/。?$/,'。'))
  const due=compact('delivery').match(/(?:20\d{2}年)?\d{1,2}月\d{1,2}日(?:前|之前)?/)
  if(due){
    notes.push('材料报送时间：'+due[0]+'。')
    warnings.push('材料报送时间为'+due[0]+'，不作为本队报名截止或活动日期。')
  }
  if(notes.length)fields.plan=[fields.plan,...notes].filter(Boolean).join('\n')
  if(!fields.date||!fields.location)warnings.push('请补充本队实际活动时间和地点，报送地址不作为活动地点。')
  if(!parts.budget)warnings.push('通知没有列出本队预算，请按实际需要填写费用明细。')
}

const limits={name:100,organizer:160,implementer:160,handler:40,purpose:600,location:160,attendees:1200,plan:6000,
  serviceUnit:160,lecturers:1200}
function parseNotice(text,clubName,aliases=[]){
  const parts=sections(text)
  const intro=clean(parts.intro)
  const title=intro.match(/关于(.{2,150}?)的(?:建议方案|活动方案|通知|请示|函)/)
  const subject=title?.[1]||''
  const fields={},warnings=[]
  const teams=teamNames(clubName,aliases)
  for(const key of ['name','location','handler','purpose']){
    if(parts[key])fields[key]=clean(parts[key])
  }
  for(const key of ['organizer','implementer']){
    if(parts[key])fields[key]=organization(parts[key])
  }
  if(!fields.name&&subject)fields.name=chinese(subject.replace(/^(?:举办|开展|组织|关于)/,''))
  const preamble=title?intro.slice(title.index+title[0].length):intro
  const purpose=preamble.slice(0,1200).match(/为(?:了|保障|纪念|推动|丰富|促进|进一步|深入|不断|加强|提高|贯彻|增强|展示|展现|活跃|激发|弘扬|传承).{2,550}?(?=,(?:经研究,)?[^,。]{0,30}(?:拟|决定|将)(?:于|组织|开展|举办)|。|$)/)
  if(!fields.purpose&&purpose)fields.purpose=chinese(purpose[0])+'。'
  const activity=clean(parts.activityType||'')||subject
  if(/对外(?:授课|交流)/.test(activity||fields.name||'')){
    fields.activityType=OUTREACH
    if(parts.serviceUnit)fields.serviceUnit=organization(parts.serviceUnit)
    if(parts.lecturers)fields.lecturers=chinese(parts.lecturers.replace(/\n+/g,'、'))
    if(parts.teachingHours){
      const hours=clean(parts.teachingHours).match(/^(\d+(?:\.\d+)?)(?:个?课时)?$/)
      if(hours&&Number(hours[1])<=1000000)fields.teachingHours=Number(hours[1])
      else warnings.push('授课课时未能识别，请手动核实。')
    }
  }else if(/参与|参加/.test(activity))fields.activityType='参与'
  else if(/协办/.test(activity))fields.activityType='协办'
  else if(/组织|举办|开展|主办/.test(activity))fields.activityType='组织'
  else if(parts.activityType==='其他')fields.activityType='其他'
  const level=clean(parts.level||'')
  const matchedLevel=ACTIVITY_LEVELS.find(item=>level.startsWith(item))
  if(matchedLevel)fields.level=matchedLevel
  if(parts.plan)fields.plan=parts.plan.trim()
  timing(parts,fields,warnings)
  participation(parts,teams,fields,warnings)
  if(parts.works||parts.eligibility||parts.phases||parts.delivery||parts.materials){
    const inferred=[]
    // The issuer is organizing an event but the club is an applicant.
    if(!parts.activityType&&fields.organizer&&!teams.some(t=>fields.organizer.includes(t))&&
        (parts.delivery||parts.eligibility)&&!['参与','协办',OUTREACH].includes(fields.activityType)){
      fields.activityType='参与'
      inferred.push('参与')
    }
    if(!fields.level&&fields.name&&fields.organizer){
      const city=['张家港市','苏州市'].find(x=>fields.name.includes(x)&&fields.organizer.includes(x))
      if(city&&!/全国|全省|国家级|省级/.test(fields.name)){
        fields.level=city+'级'
        inferred.push(fields.level)
      }
    }
    if(inferred.length)warnings.push('根据标题和主办方推断为“'+inferred.join('、')+'”，请确认。')
    noticePlan(parts,clubName,fields,warnings)
  }
  const {total,lines}=budget(parts,teams,warnings)
  for(const [key,limit] of Object.entries(limits)){
    if(fields[key]?.length>limit){
      fields[key]=fields[key].slice(0,limit)
      warnings.push('部分文字超出表单长度，已截取前段，请核对。')
    }
  }
  return {fields,lines,total,warnings:[...new Set(warnings)]}
}

module.exports={parseNotice}
