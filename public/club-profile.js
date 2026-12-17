import {activityArt} from './activity-art.js'

const symbols={
  trainingTime:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  location:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  contact:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-1a6 5 0 0 1 6-5h4a6 5 0 0 1 6 5v1',
  requirements:'M8 5H5v16h14V5h-3M9 3h6v4H9zM9 14l2 2 4-5'
}
const labels={trainingTime:'常规训练',location:'训练地点',contact:'联系信息',requirements:'入会说明'}
const icon=key=>`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${symbols[key]}"/></svg>`

// Member teams, application form and the editor preview share the same public fields.
export function clubCard({esc},club,{joined=true}={}){
  const {id,name,members,profile={}}=club
  const {organization,founded,intro}=profile
  const meta=[organization,Number.isInteger(members)?`${members} 名会员`:'',
    founded?'成立于 '+founded.replace(/^(\d{4})-0?(\d+)-0?(\d+)$/,'$1年$2月$3日'):''].filter(Boolean)
  const info=Object.keys(labels).filter(k=>profile[k]).map(k=>{
    const value=esc(profile[k])
    const content=k==='trainingTime'?value.replace(/\d{1,2}[:：]\d{2}\s*[-–至~～]\s*\d{1,2}[:：]\d{2}/g,'<span class="cp-time">$&</span>'):value
    return `<div><dt>${icon(k)}${labels[k]}</dt><dd>${content}</dd></div>`
  }).join('')
  const text=intro?.trim()||''
  const long=text.length>110||text.split('\n').length>4
  const preview=long?[...text.replace(/\s+/g,' ')].slice(0,88).join(''):''
  const description=long?`<details class="cp-long"><summary><span>${esc(preview)}…</span><b>展开简介</b><b>收起简介</b></summary><div>${esc(text)}</div></details>`:esc(text)
  return `<div class="cp-card" data-club-card="${esc(id)}" role="group" aria-label="${esc(name)}">
    <div class="cp-heading">
      <span class="cp-art" aria-hidden="true">${activityArt({name,clubId:id},name)}</span>
      <div class="cp-caption"><h3>${esc(name)}</h3>${meta.length?`<div>${esc(meta.join(' · '))}</div>`:''}</div>
      ${joined?'<span class="cp-joined">已加入</span>':''}
    </div>
    ${text?`<div class="cp-intro">${description}</div>`:''}
    ${info?`<dl class="cp-facts">${info}</dl>`:''}
    ${!info&&!text?'<div class="cp-blank">简介与训练安排待俱乐部补充</div>':''}
  </div>`
}
