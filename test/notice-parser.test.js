'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {parseNotice}=require('../notice-parser')

const proposal=`关于示例俱乐部参与社区运动会开幕式的建议方案
为保障全民健身活动顺利举办，示例文化中心拟组织多个团队参与。
、活动名称
社区运动会开幕式
、活动时间
2026年4月25日（周六）8：45
、活动地点
示例公园广场
四、参与团队
示例合唱团（30人）、示例舞团（12人）
五、参演节目
合唱：《晴空下的练习曲》
、费用预算
以上费用合计6500元。其中，各个俱乐部产生的费用共计6000元，
纳入2026年度相关经费（鼓乐俱乐部1800元、器乐俱乐部720元、
舞蹈俱乐部1080元、合唱俱乐
部2400元）；管理费500元。`

test('建议方案按当前俱乐部提取人数和分摊费用，整场总额单列',()=>{
  const {fields,lines,total,warnings}=parseNotice(proposal,'合唱俱乐部')
  assert.equal(fields.name,'社区运动会开幕式')
  assert.equal(fields.activityType,'参与')
  assert.equal(fields.location,'示例公园广场')
  assert.equal(fields.date,'2026-04-25')
  assert.equal(fields.startTime,'08:45')
  assert.equal(fields.plannedParticipants,30)
  assert.match(fields.attendees,/示例合唱团/)
  assert.match(fields.plan,/参演节目[\s\S]*晴空下的练习曲/)
  assert.match(fields.purpose,/全民健身/)
  for(const k of ['clubId','venueId','organizer','endTime','capacity'])assert.ok(!(k in fields))
  assert.equal(total,650000)
  assert.deepEqual(lines.map(l=>l.amount),[240000])
  assert.match(warnings.join(''),/整场合计/)
  const dance=parseNotice(proposal,'舞蹈俱乐部')
  assert.equal(dance.fields.plannedParticipants,12)
  assert.deepEqual(dance.lines.map(l=>l.amount),[108000])
  assert.deepEqual(parseNotice(proposal,'篮球俱乐部').lines,[])
})

test('普通通知兼容同行标签，区分报名名额、计划参与人数和报名截止日期',()=>{
  const {fields,lines,total}=parseNotice(`关于举办冬季交流会的通知
活动日期：2026-12-28
时间：下午2:30-4:30
地点：示例社区活动室
主办单位：示例体育局 开展单位：示例篮球中心 经办人：示例甲
报名名额：40人
预计人数：45名
报名截止：2026年12月26日上午10时
具体安排：
一、热身
二、训练
预算：保险费500元、场地费1200元。
合计：1700元`,'篮球俱乐部')
  assert.deepEqual(fields,{name:'冬季交流会',activityType:'组织',date:'2026-12-28',startTime:'14:30',
    endTime:'16:30',location:'示例社区活动室',organizer:'示例体育局',implementer:'示例篮球中心',handler:'示例甲',
    plannedParticipants:45,capacity:40,deadline:'2026-12-26T10:00',plan:'具体安排：\n一、热身\n二、训练'})
  assert.equal(total,170000)
  assert.deepEqual(lines,[{category:'保险费',amount:50000},{category:'场地费',amount:120000}])
})

test('跨日时间和多队表格使用本队的小计，遇到乘积不符提示核对',()=>{
  const {fields,lines,warnings}=parseNotice(`活动日期：2026年12月9日至11日 上午8点半至11时
六、费用预算
序号 俱乐部名称 费用名称 数量 单位 单价（元） 小计（元）
1 示例舞团 人员劳务费 12 人 80 1080
2 示例合唱团 人员劳务费 30 人 80 2400
合计（元）3480`,'合唱俱乐部')
  assert.deepEqual(fields,{date:'2026-12-09',endDate:'2026-12-11',startTime:'08:30',endTime:'11:00'})
  assert.deepEqual(lines,[{category:'人员劳务费',quantity:30,unit:'人',unitPrice:8000,amount:240000}])
  assert.match(warnings.join(''),/数量乘单价/)
})

test('日期后的一位小时、序号列表和小数金额',()=>{
  const {fields,lines}=parseNotice(`活动名称：街舞展演
活动时间:2026-04-25 8:45-10:30
费用预算：
1. 交通费 1,500.50元
2.保险费 500元
合计（元）2000.50`,'舞蹈俱乐部')
  assert.deepEqual(fields,{name:'街舞展演',date:'2026-04-25',startTime:'08:45',endTime:'10:30'})
  assert.deepEqual(lines,[{category:'交通费',amount:150050},{category:'保险费',amount:50000}])
})

test('多队总额、其他队出资和本队分摊冲突均不得带入预算',()=>{
  for(const text of ['参与团队：合唱俱乐部、游泳俱乐部\n费用预算：合计5000元',
    '关于游泳俱乐部表演的通知\n预算：5000元','参与团队：合唱俱乐部和舞蹈俱乐部\n经费预算：5000元',
    '经费预算：游泳俱乐部与合唱俱乐部出资5000元',
    '预算：游泳俱乐部出资5000元，合计5000元','预算：合唱俱乐部出资1000元、合唱俱乐部出资1200元']){
    const {lines,warnings}=parseNotice(text,'合唱俱乐部')
    assert.deepEqual(lines,[])
    assert.ok(warnings.length)
  }
})

test('允许使用台账中的团队别名，其他合唱团不属于当前队伍',()=>{
  const source='参与团队：合唱俱乐部（30人）及示例戏剧社（10人）\n费用预算：示例戏剧社2000元、合唱俱乐部800元'
  const {fields,lines}=parseNotice(source,'戏剧俱乐部',['示例戏剧社'])
  assert.equal(fields.plannedParticipants,10)
  assert.deepEqual(lines.map(l=>l.amount),[200000])
  assert.deepEqual(parseNotice('费用预算：儿童合唱团5000元','合唱俱乐部').lines,[])
})

test('模糊表格只用于核对科目，金额必须来自明确的本队分摊',()=>{
  const source='参与团队：合唱团（30人）\n费用预算\n俱乐部名称 费用名称 数量 单位 单价 小计\n4 示例合唱团 人员劳务费 30 人 8D 24D〔'
  const result=parseNotice(source+'\n以上费用合计6500元，合唱俱乐部2400元。','合唱俱乐部')
  assert.equal(result.fields.plannedParticipants,30)
  assert.deepEqual(result.lines,[{category:'人员劳务费',amount:240000}])
  assert.deepEqual(parseNotice(source,'合唱俱乐部').lines,[])
})

test('不从空文件、无效日期或不相关字段生成申请内容',()=>{
  const {fields,lines,total}=parseNotice('出资俱乐部：篮球俱乐部\n活动日期：2026-02-30\n预约场次：1','合唱俱乐部')
  assert.deepEqual(fields,{})
  assert.deepEqual(lines,[])
  assert.equal(total,null)
  assert.deepEqual(parseNotice('','合唱俱乐部'),{fields:{},lines:[],total:null,warnings:[]})
})

test('多页活动通知分别提取本队限制、报送期限和阶段安排，不以限制作为实际人数',()=>{
  const text=`张家港市示例部门
示文〔2026〕01号
关于举办2026年张家港市群众艺术
展演活动（舞台类）的通知
各单位：
为展示群众创作成果，丰富群众文化生活，经研究，决定举办本次展演。
、组织机构
主办单位：张家港市示例文化中心
张家港市示例教育中心
承办单位：张家港市示例艺术馆
各镇文体中心
二、报送项目及条件
1.参评作品应是近两年以来原创作品。
2.音乐作品时间长度不超过5分钟，演出人数不超过20人。
合唱作品时间长度不超过7分钟，演出人数不少于10人，原则上不超过35人（含指挥）。
舞蹈作品时间长度不超过6分钟，演出人数不超过15人。
三、报送资格
1.表演者须是本市群众文艺爱好者。
四、程序安排
（一）推荐阶段（2·4月份）
（二）终评、展演阶段（6月份）
五、报送要求
（一）报送材料
1.合唱、舞蹈类节目报送盖章推荐表、视频。
2.创新案例报送图片。
（二）报送时间、地点
1.推荐材料报送时间：2026年5月12日前。
2.报送地点和联系人：示例部门示例联系人。
附件：作品推荐表
2026年2月3日印发`
  const {fields,warnings,total,lines}=parseNotice(text,'合唱俱乐部')
  assert.equal(fields.name,'2026年张家港市群众艺术展演活动（舞台类）')
  assert.equal(fields.organizer,'张家港市示例文化中心、张家港市示例教育中心')
  assert.equal(fields.implementer,'张家港市示例艺术馆、各镇文体中心')
  assert.equal(fields.activityType,'参与')
  assert.equal(fields.level,'张家港市级')
  assert.equal(fields.purpose,'为展示群众创作成果，丰富群众文化生活。')
  assert.equal(fields.attendees,'本市群众文艺爱好者')
  assert.match(fields.plan,/文件依据：示文〔2026〕01号/)
  assert.match(fields.plan,/7分钟.*10人.*35人/)
  assert.match(fields.plan,/2至4月推荐.*6月终评、展演/)
  assert.match(fields.plan,/盖章推荐表、视频/)
  assert.match(fields.plan,/2026年5月12日前/)
  assert.doesNotMatch(fields.plan,/音乐作品|舞蹈作品|报送图片|示例联系人|印发/)
  assert.match(parseNotice(text,'舞蹈俱乐部').fields.plan,/舞蹈作品.*6分钟.*15人/)
  assert.match(warnings.join(''),/推断.*报送.*活动时间.*预算/)
  for(const k of ['date','deadline','handler','location','plannedParticipants','plannedPerformers','capacity'])assert.equal(fields[k],undefined)
  assert.equal(total,null)
  assert.deepEqual(lines,[])
})

test('六列预算表保留分项、数量与计价、外部承担和指定供应商',()=>{
  const {lines,total,warnings}=parseNotice(`物资名称 数量 单位 单价（元） 小计（元） 备注
拔河服 14 件 180 2520 指定供应商：示例装备商
食宿 2人*4天 人/天 300 2400 领队 2 人
用车 1.5 天 120.5 180.75
往返高铁 7 人 450 3150 由示例旅行社代购（实报实销）
体检 25 人 / / 由主办单位承担
不可预估费用 / / 1000 1000
合计（元）9250.75`,'拔河俱乐部')
  assert.equal(total,925075)
  assert.deepEqual(warnings,[])
  assert.equal(lines.length,6)
  assert.deepEqual(lines[0],{category:'拔河服',quantity:14,unit:'件',unitPrice:18000,amount:252000,
    supplier:'示例装备商',remark:'指定供应商：示例装备商'})
  assert.deepEqual(lines[1],{category:'食宿',quantity:8,quantityExpression:'2×4',unit:'人/天',unitPrice:30000,amount:240000,remark:'领队 2 人'})
  assert.equal(lines[2].quantity,1.5)
  assert.equal(lines[3].supplier,'示例旅行社')
  assert.deepEqual(lines[4],{category:'体检',quantity:25,unit:'人',unitPrice:0,amount:0,covered:true,remark:'由主办单位承担'})
  assert.equal(lines[5].amount,100000)
})
