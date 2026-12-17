import {eventStatus} from './leader-schedule.js'

// Applications come from the two approval workflows. Standalone sessions and
// sample sign-up events do not have an application or a decision to report.
export function leaderApprovals({data,role,roles,esc,money},icon){
  const {managedClubId,trainingHub:hub}=data
  const activities=data.events.filter(e=>e.clubId===managedClubId&&!e.isSample)
  const requests=hub.requests.filter(r=>r.clubId===managedClubId&&r.applicant===role)
  const time=value=>esc(value?.slice(0,16))
  const date=(from,to)=>esc(to&&to!==from?from+' 至 '+to:from)
  const section=(title,type,rows,render,empty)=>{
    const ordered=rows.sort((a,b)=>Number(b.status==='待审批')-Number(a.status==='待审批'))
    return `<section aria-labelledby="la-${type}">
      <div class="la-heading"><h2 id="la-${type}">${title}</h2><span class="yl-tag">${rows.length}</span></div>
      ${ordered.map(render).join('')||`<p class="yl-card yl-note">${empty}</p>`}
    </section>`
  }
  function card({title,state,details,submitted,applicant,reviewed,note,next,release,progress,action,label}){
    const pending=state==='待审批',passed=state==='已通过'
    const step=(text,tone,detail)=>`<li class="${tone}"><span>${text}</span><small>${detail}</small></li>`
    return `<article class="yl-card la-card">
      <div class="yl-row"><h3>${esc(title)}</h3><span class="yl-tag ${pending?'':passed?'green':'red'}">${esc(state)}</span></div>
      ${details}
      <ol class="la-steps" aria-label="审批流程">
        ${step('已提交','done',time(submitted))}
        ${step(pending?'管理员审批':passed?'管理员已通过':'管理员'+state,pending?'current':passed?'done':'returned',pending?'等待审核':time(reviewed))}
        ${passed?step(release,'done',esc(progress)):pending?step(next,'later','通过后自动办理'):step('待修改','later','修改后重新提交')}
      </ol>
      ${pending?`<p class="la-opinion">${esc(progress)}</p>`:note?`<p class="la-opinion ${passed?'accepted':'rejected'}">${passed?'审批意见':'退回原因'} · ${esc(note)}</p>`:''}
      <footer class="yl-row"><span class="yl-note">申请人 · ${esc(applicant)}</span>
        <button class="yl-link" ${action}>${label}${icon('next',15)}</button></footer>
    </article>`
  }
  function event(e){
    const submitted=e.logs.findLast(l=>l.action==='提交申请'||l.action==='重新提交')
    const decision=e.status==='待审批'?null:e.logs.findLast(l=>l.action==='审批通过并发布'||l.action==='驳回并释放预占')
    // The budget stays approved while the administrator settles the activity.
    const state=['待审批','已驳回'].includes(e.status)?e.status:'已通过'
    const slot=e.startTime&&e.endTime?e.startTime+'–'+e.endTime:e.time
    return card({title:e.name,state,submitted:submitted?.at,applicant:submitted?.actor||e.publisher,
      reviewed:decision?.at,note:decision?.note,next:'待发布',release:'已发布',
      progress:state==='待审批'?'预算已预占，方案与预算一起审批，通过后开放报名。':eventStatus(e),
      details:`<p class="la-info">${icon('events',15)}${date(e.date,e.endDate)} ${esc(slot)}</p>
        <p class="la-info">申请预算 <strong>¥${money(e.budget)}</strong> · ${e.lines.length} 项明细</p>`,
      action:`data-go="detail" data-id="${esc(e.id)}"`,label:state==='已驳回'?'查看并修改':'查看方案与预算'})
  }
  function training(r){
    const slots=r.slots??[r.slot]
    const count=r.days.length*slots.length
    const finished=hub.sessions.filter(s=>s.requestId===r.id&&s.completed).length
    const cancelled=hub.cancelled.filter(s=>s.requestId===r.id).length
    const progress=[finished&&`已结课 ${finished} 场`,cancelled&&`已取消 ${cancelled} 场`].filter(Boolean).join(' · ')
    return card({title:r.title,state:r.status,submitted:r.submittedAt,applicant:roles[r.applicant]?.name||r.applicant,
      reviewed:r.reviewedAt,note:r.note,next:'待排课',release:'已排课',
      progress:r.status==='待审批'?'审批通过后将锁定场地，并通知本队会员。':progress||`已发布 ${count} 场`,
      details:`<p class="la-info">${icon('events',15)}${date(r.date,r.endDate||r.days.at(-1))} ${esc(slots.join('、'))}</p>
        <p class="la-info">${esc(r.location)} · ${count} 场 · 每场 ${esc(r.hours)} 课时</p>`,
      action:`data-module="trainingApply" data-request="${esc(r.id)}"`,label:r.status==='已退回'?'查看并修改':'查看训练申请'})
  }
  return `<div class="la-grid">
    ${section('活动方案与预算','events',activities,event,'暂未提交活动方案和预算。')}
    ${section('训练申请','training',requests,training,'暂未提交训练申请。直接排期的场次可在「训练排期」查看。')}
  </div>`
}
