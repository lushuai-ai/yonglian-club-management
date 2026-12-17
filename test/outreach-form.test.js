'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {perform}=require('../actions')
const {snapshot}=require('../state')
const {outreachFields}=require('../event-extra')
const {parseNotice}=require('../notice-parser')
const {ACTIVITY_TYPES,ACTIVITY_LEVELS,OUTREACH}=require('../public/activity-types.js')
const {baseFields,formFields,applicationExtras,eventInfo}=require('../public/event-extra.js')

const info={serviceUnit:'示例学校',lecturers:'甲、乙',teachingHours:1.5}
const noOutreach=row=>{
  for(const key of Object.keys(info))assert.ok(!Object.hasOwn(row,key),key)
}

test('活动申请增加一个并列类型，仅选中时展开三个选填项，编辑保留小数与零',()=>{
  const field=(name,label,value,attrs='')=>`<input name="${name}" value="${value??''}" ${attrs}>`
  const render=d=>applicationExtras(d,field,field).basics
  const blank=render(baseFields())
  assert.deepEqual(ACTIVITY_TYPES,['组织','参与','协办','对外授课或交流','其他'])
  for(const name of [...ACTIVITY_TYPES,...ACTIVITY_LEVELS])assert.ok(blank.includes(`data-option="${name}"`))
  assert.match(blank,/<fieldset[^>]*hidden disabled/)
  const edit=baseFields({activityType:OUTREACH,...info})
  const html=render(edit)
  assert.match(html,/data-option="对外授课或交流" aria-pressed="true"/)
  assert.doesNotMatch(html,/<fieldset[^>]*hidden|教练|coachId|teachingUnit|课时费/)
  for(const [key,value] of Object.entries(info))assert.ok(html.includes(`name="${key}" value="${value}"`))
  assert.match(html,/name="teachingHours"[^>]*step="any"/)
  assert.equal(formFields({...edit,teachingHours:'1.5'}).teachingHours,1.5)
  assert.equal(formFields({...edit,teachingHours:'0'}).teachingHours,0)
  assert.equal(formFields({activityType:OUTREACH}).teachingHours,null)
  for(const activityType of ['','组织','参与','协办','其他'])noOutreach(formFields({...edit,activityType}))
})

test('服务单位、人员、课时可独立留空，服务端忽略普通类型的额外值并校验对外活动',()=>{
  assert.deepEqual(outreachFields({},OUTREACH),{serviceUnit:'',lecturers:'',teachingHours:null})
  assert.deepEqual(outreachFields({serviceUnit:'  示例学校 ',lecturers:' 甲、乙 ',teachingHours:1.5},OUTREACH),info)
  assert.equal(outreachFields({teachingHours:0},OUTREACH).teachingHours,0)
  assert.deepEqual(outreachFields({...info,teachingHours:-1},'组织'),{})
  for(const invalid of [
    {serviceUnit:'校'.repeat(161)},{lecturers:'人'.repeat(1201)},{lecturers:['甲']},
    ...[-1,Infinity,NaN,'1.5',true,1000001].map(teachingHours=>({teachingHours}))
  ])assert.throws(()=>outreachFields(invalid,OUTREACH),{status:400})
})

test('提交、审批详情、退回修改和切回普通类型重提均按活动类型保存',t=>{
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  const input={role:'M002',action:'submit',name:'合唱分享',date:'2026-12-28',
    lines:[{category:'保险费',amount:1000}],activityType:OUTREACH}
  const {id}=perform(s,{...input,...info})
  for(const role of ['M002','M004']){
    const e=snapshot(s,role).events.find(item=>item.id===id)
    const html=eventInfo({role,esc:String},e,true)
    assert.match(html,/服务单位.*示例学校.*授课或交流人员.*甲、乙.*授课课时.*1\.5/s)
    assert.doesNotMatch(html,/安排教练|课时费/)
    assert.equal(baseFields(e).teachingHours,1.5)
  }
  perform(s,{role:'M004',action:'review',id,approve:false,note:'核实活动类型'})
  perform(s,{...input,id,...info,activityType:'协办'})
  noOutreach(s.getOrder(id))
  const blank=s.getOrder(perform(s,{...input,name:'交流分享'}).id)
  assert.equal(blank.teachingHours,null)
  assert.doesNotMatch(eventInfo({role:'M004',esc:String},blank,true),/授课课时|服务单位|授课或交流人员/)
})

test('通知识别明确对外活动和课时，普通交流会及明确参与的通知沿用原规则',()=>{
  const parse=text=>parseNotice(text,'合唱俱乐部').fields
  const details='服务单位：示例学校 授课或交流人员：甲、乙 授课课时：1.5课时'
  assert.deepEqual(parse('活动类型：对外授课或交流\n'+details),{activityType:OUTREACH,...info})
  assert.equal(parse('关于组织对外授课的通知').activityType,OUTREACH)
  assert.equal(parse('活动类型：对外交流').activityType,OUTREACH)
  assert.equal(parse('活动类型：对外授课\n授课课时：-1').teachingHours,undefined)
  assert.deepEqual(parse('关于举办冬季交流会的通知\n'+details),{name:'冬季交流会',activityType:'组织'})
  assert.deepEqual(parse('活动类型：参与\n活动名称：对外交流\n'+details),{name:'对外交流',activityType:'参与'})
})
