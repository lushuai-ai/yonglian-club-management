'use strict'

const {year}=require('./store')

// Count the member's own interactions on the post's club tag. Likes have no
// timestamp, so only retain current likes on this year's posts, with no date.
const communitySql=`
  SELECT author,clubId,'post' AS kind,substr(at,1,10) AS date
    FROM leisure_posts WHERE at LIKE ?
  UNION ALL
  SELECT c.author,p.clubId,'comment',substr(c.at,1,10)
    FROM leisure_comments c JOIN leisure_posts p ON p.id=c.post WHERE c.at LIKE ?
  UNION ALL
  SELECT l.author,p.clubId,'like',NULL
    FROM leisure_likes l JOIN leisure_posts p ON p.id=l.post WHERE p.at LIKE ?`

function evidence(s,{people,memberships,coaches,certificates,sessions}){
  const ids=new Set(memberships.map(m=>m.person_id))
  const records=new Map()
  for(const {id} of people){
    if(ids.has(id))records.set(id,{roleLinks:[],certificates:[],teaching:[],community:[]})
  }

  // The certificate library resolves explicit account bindings. Keep issued
  // credentials across years without copying photos or holder details.
  for(const {personId,id,name,issuer,issued,clubIds} of certificates){
    records.get(personId)?.certificates.push({id,name,issuer,issued,clubIds})
  }

  function role(row,name,clubIds=[]){
    if(!row)return
    const link=row.roleLinks.find(r=>r.name===name)
    if(link)link.clubIds=[...new Set([...link.clubIds,...clubIds])]
    else row.roleLinks.push({name,clubIds:[...new Set(clubIds)]})
  }
  for(const a of s.seed.role_assignment){
    if(a.role==='俱乐部负责人')role(records.get(a.person_id),a.role,[a.club_id])
  }

  // Anonymous coach codes and member codes are separate namespaces. M003
  // is the sole fixed account, the same binding used by certificates.list.
  const linked=new Map()
  for(const coach of coaches){
    const person=coach.memberId||(coach.id==='M003'?'M003':null)
    const row=records.get(person)
    if(!row)continue
    const name=coach.kind==='内部培养'?'内部教练':coach.kind==='外聘'?'外聘教练':coach.candidate?'教练候选':''
    if(!name)continue
    role(row,name,coach.clubIds)
    linked.set(coach.id,{row,name})
  }
  // A candidacy on a membership record is direct evidence. A matching
  // anonymous profile or a certificate alone is not.
  for(const p of s.seed.person){
    if(!p.member_code||!p.coach_candidate)continue
    const row=records.get(p.id)
    if(row&&!row.roleLinks.some(r=>r.name.endsWith('教练')))role(row,'教练候选')
  }
  // Use the same evidence as training payroll. Assign neither an unscheduled
  // estimate nor a multi-person outreach total to an individual teacher.
  for(const t of sessions){
    if(!t.completed||t.cancelledAt||!t.date.startsWith(year+'-'))continue
    const sign=t.signs.find(x=>x.type==='teacher')
    const teacher=sign&&linked.get(sign.person)
    if(!teacher)continue
    const clubIds=[t.clubId]
    role(teacher.row,teacher.name,clubIds)
    teacher.row.teaching.push({id:t.id,title:t.title,date:t.date,hours:sign.hours,clubIds})
  }

  const prefix=year+'-%'
  for(const {author,kind,date,clubId} of s.all(communitySql,prefix,prefix,prefix)){
    records.get(author)?.community.push({kind,date,clubIds:[clubId]})
  }
  return records
}

module.exports={evidence}
