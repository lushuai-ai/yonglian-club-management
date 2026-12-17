'use strict'

// The score is rebuilt from unique business records. An award snapshots the
// score at selection and never feeds back into the score itself.
const {year,dateCN}=require('./store')
const directory=require('./directory')
const {profiles,participation}=require('./member-profiles')
const rules=Object.freeze({activity:10,training:2,daily:1})
const ended=new Set(['待结算','结算待审','结算退回','已结算'])
const inYear=date=>date?.startsWith(year+'-')
const check=(ok,error,status=400)=>{if(!ok)throw Object.assign(new Error(error),{status})}

function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS member_attendance(
    oid TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, person TEXT NOT NULL,
    at TEXT NOT NULL, actor TEXT NOT NULL, PRIMARY KEY(oid,person));
    CREATE TABLE IF NOT EXISTS member_excellence(
    year INTEGER NOT NULL, person TEXT NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL,
    points INTEGER NOT NULL, PRIMARY KEY(year,person));
    CREATE TABLE IF NOT EXISTS member_nominations(
    id INTEGER PRIMARY KEY AUTOINCREMENT, year INTEGER NOT NULL, person TEXT NOT NULL,
    clubId TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
    submittedBy TEXT NOT NULL, submittedAt TEXT NOT NULL, reviewedBy TEXT, reviewedAt TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS active_nomination ON member_nominations(year,person)
      WHERE status IN ('待审核','已通过')`)
}
function reset(s){
  s.db.exec('DELETE FROM member_attendance;DELETE FROM member_excellence;DELETE FROM member_nominations')
}
function board(s,onlyId,context={}){
  const {people,memberships}=context.people?context:directory.roster(s)
  const index=new Map()
  const names=new Map(people.map(p=>[p.id,p.name]))
  for(const {person_id:id,club_id} of memberships){
    if((onlyId&&onlyId!==id)||!names.has(id))continue
    if(!index.has(id))index.set(id,{id,name:names.get(id),clubIds:[],points:0,activity:0,training:0,daily:0,details:[],honors:[],award:null})
    const clubs=index.get(id).clubIds
    if(!clubs.includes(club_id))clubs.push(club_id)
  }
  function add(person,kind,date,title,id){
    const row=index.get(person)
    if(!row||!inYear(date))return
    row[kind]++
    row.points+=rules[kind]
    row.details.push({kind,date,title,id,points:rules[kind]})
  }
  for(const r of s.all('SELECT person,date FROM daily WHERE date LIKE ?',year+'-%')){
    add(r.person,'daily',r.date,'每日签到',r.date)
  }
  const sessions=context.trainingHub?.sessions||[s.training(),...s.all('SELECT id,date,title,cancelledAt FROM training_sessions')]
  const sessionMap=new Map(sessions.filter(t=>!t.cancelledAt).map(t=>[t.id??1,t]))
  // Leading a session is recorded for attendance, not member award points.
  for(const r of s.all("SELECT person,sessionId FROM training_sign WHERE type='member' AND byRole<>'M002'")){
    const t=sessionMap.get(r.sessionId)
    if(t)add(r.person,'training',t.date,t.title,r.sessionId)
  }
  const orders=new Map((context.orders||s.orders()).map(o=>[o.id,o]))
  for(const {person,oid} of s.all(`SELECT a.person,a.oid FROM member_attendance a
    JOIN registrations r ON a.oid=r.oid AND a.person=r.person WHERE r.status='已报名'`)){
    const e=orders.get(oid)
    if(e&&ended.has(e.status))add(person,'activity',e.date,e.name,e.id)
  }
  const honors=context.honors||[...require('./achievements').list(s).honors,...s.seed.honor]
  for(const h of honors){
    if(!inYear(h.date))continue
    for(const id of new Set(h.recipient_ids||[])){
      index.get(id)?.honors.push({name:h.name,date:h.date,level:h.level,issuer:h.issuer,activityId:h.activity_id})
    }
  }
  for(const r of s.all('SELECT * FROM member_excellence WHERE year=?',year)){
    const row=index.get(r.person)
    if(row)row.award={at:r.at,by:s.names[r.actor],points:r.points}
  }
  const rows=[...index.values()]
  for(const row of rows){
    row.details.sort((a,b)=>b.date.localeCompare(a.date))
    row.honors.sort((a,b)=>b.date.localeCompare(a.date))
  }
  rows.sort((a,b)=>b.points-a.points||b.activity-a.activity||a.id.localeCompare(b.id))
  return {year,rules,rows}
}

// A return frees the seat. A new submission gets a fresh ID, so an old
// review window cannot accidentally approve a revised recommendation.
function latest(s,clubId){
  const rows=s.all(`SELECT id,person,clubId,status,reason,note,submittedAt,reviewedAt
    FROM member_nominations WHERE year=? ORDER BY id`,year)
  return new Map(rows.filter(r=>!clubId||r.clubId===clubId).map(r=>[r.person,r]))
}
function quota(s,clubId,memberships){
  const ids=new Set(memberships.filter(m=>m.club_id===clubId).map(m=>m.person_id))
  const limit=ids.size?Math.max(1,Math.floor(ids.size/10)):0
  const {used}=s.one(`SELECT COUNT(*) AS used FROM member_nominations
    WHERE year=? AND clubId=? AND status IN ('待审核','已通过')`,year,clubId)
  return {ids,limit,used}
}
function unavailable(s){
  return new Set(s.all(`SELECT person FROM member_nominations WHERE year=? AND status IN ('待审核','已通过')
    UNION SELECT person FROM member_excellence WHERE year=?`,year,year).map(r=>r.person))
}
function nominations(s,clubId,context){
  const {ids,limit,used}=quota(s,clubId,context.memberships)
  const records=latest(s,clubId)
  const blocked=unavailable(s)
  const data=participation(s,{...context,clubId})
  const rows=context.people.filter(p=>ids.has(p.id)).map(({id,name})=>
    ({id,name,...data[id],nomination:records.get(id)||null,
      blocked:blocked.has(id)&&!['待审核','已通过'].includes(records.get(id)?.status)}))
  return {year,clubId,limit,used,rows}
}
function comment(value){
  check(value==null||typeof value==='string'&&value.trim().length<=300,'请填写不超过 300 个字的说明')
  return value?.trim()||''
}
function nominate(s,{role,clubId,people,reason}){
  check(role==='M002','仅负责人可提报优秀会员',403)
  const club=directory.requireClub(s,role,clubId)
  const {ids,limit,used}=quota(s,club.id,directory.roster(s).memberships)
  check(Array.isArray(people)&&people.length>0&&new Set(people).size===people.length,'请选择会员，不能重复提报')
  check(people.every(id=>ids.has(id)),'仅可提报本俱乐部会员',403)
  const text=comment(reason)
  const blocked=unavailable(s)
  check(!people.some(person=>blocked.has(person)),'该会员本年度已提报或已评优，请刷新名单',409)
  check(used+people.length<=limit,`本年度可提报 ${limit} 名，剩余 ${Math.max(0,limit-used)} 个名额`,409)
  const at=dateCN()
  for(const person of people)s.run(`INSERT INTO member_nominations(year,person,clubId,status,reason,submittedBy,submittedAt)
    VALUES(?,?,?,'待审核',?,?,?)`,year,person,club.id,text,role,at)
  return {ok:true}
}
function adminBoard(s){
  const context={...directory.roster(s),orders:s.orders(),trainingHub:require('./training').info(s).trainingHub,
    honors:[...require('./achievements').list(s).honors,...require('./achievements').importedHonors(s.seed)]}
  const result=board(s,null,context)
  const records=latest(s)
  const data=profiles(s,{...context,...context.trainingHub,scores:result,proposals:records})
  for(const row of result.rows){
    row.profile=data[row.id]
    row.nomination=records.get(row.id)||null
  }
  return result
}
function review(s,{role,id,approve,note}){
  check(Number.isSafeInteger(id)&&typeof approve==='boolean','请核对提报编号和审核结果')
  const entry=s.one("SELECT * FROM member_nominations WHERE id=? AND year=? AND status='待审核'",id,year)
  check(entry,'该提报已处理或不存在，请刷新名单',409)
  const at=dateCN()
  if(approve){
    const row=board(s,entry.person).rows[0]
    check(row?.clubIds.includes(entry.clubId),'该会员已不在提报俱乐部，请退回',409)
    check(!row.award,'该会员本年度已评优',409)
    s.run('INSERT INTO member_excellence VALUES(?,?,?,?,?)',year,entry.person,at,role,row.points)
  }
  s.run('UPDATE member_nominations SET status=?,note=?,reviewedBy=?,reviewedAt=? WHERE id=?',
    approve?'已通过':'已退回',comment(note),role,at,id)
  return adminBoard(s)
}

function act(s,input){
  const {role,action,id,person,selected,expected}=input
  if(action==='merit.nominate')return nominate(s,input)
  if(action==='merit.attendance'){
    check(role==='M002','请由负责人确认实际到场名单',403)
    const order=s.getOrder(id)
    check(order&&!order.isSample&&ended.has(order.status),'请先结束负责人发布的活动',409)
    check(typeof selected==='boolean'&&s.signups(id).some(r=>r.id===person&&r.status==='已报名'),'只能确认正式报名的会员')
    if(selected)s.run('INSERT OR IGNORE INTO member_attendance VALUES(?,?,?,?)',id,person,dateCN(),role)
    else s.run('DELETE FROM member_attendance WHERE oid=? AND person=?',id,person)
    return {ok:true}
  }
  check(role==='M004','仅管理员可查看或评选优秀会员',403)
  if(action==='merit.board')return adminBoard(s)
  if(action==='merit.review')return review(s,input)
  check(action==='merit.recognize'&&typeof selected==='boolean'&&typeof person==='string','请核对评选操作')
  const row=board(s,person).rows.find(r=>r.id===person)
  check(row,'未找到本年度会员')
  check(row.points===expected,'会员积分刚刚更新，请重新核对',409)
  if(selected){
    check(!latest(s).has(person),'请在年度优秀会员中审核俱乐部提报',409)
    check(row.points>0,'请核对至少一条有效的积分记录')
    s.run('INSERT OR IGNORE INTO member_excellence VALUES(?,?,?,?,?)',year,person,dateCN(),role,row.points)
  }else{
    s.run('DELETE FROM member_excellence WHERE year=? AND person=?',year,person)
    s.run("UPDATE member_nominations SET status='已撤销',reviewedBy=?,reviewedAt=? WHERE year=? AND person=? AND status='已通过'",
      role,dateCN(),year,person)
  }
  return adminBoard(s)
}
module.exports={init,reset,board,nominations,latest,act}
