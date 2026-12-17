'use strict'

// The score is rebuilt from unique business records. An award snapshots the
// score at selection and never feeds back into the score itself.
const {year,dateCN}=require('./store')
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
    points INTEGER NOT NULL, PRIMARY KEY(year,person))`)
}
function reset(s){
  s.db.exec('DELETE FROM member_attendance;DELETE FROM member_excellence')
}
function board(s,onlyId,context={}){
  const {people,memberships}=context.people?context:require('./directory').roster(s)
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

function act(s,input){
  const {role,action,id,person,selected,expected}=input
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
  if(action==='merit.board')return board(s)
  check(action==='merit.recognize'&&typeof selected==='boolean'&&typeof person==='string','请核对评选操作')
  const row=board(s,person).rows.find(r=>r.id===person)
  check(row,'未找到本年度会员')
  check(row.points===expected,'会员积分刚刚更新，请重新核对',409)
  if(selected){
    check(row.points>0,'请核对至少一条有效的积分记录')
    s.run('INSERT OR IGNORE INTO member_excellence VALUES(?,?,?,?,?)',year,person,dateCN(),role,row.points)
  }else s.run('DELETE FROM member_excellence WHERE year=? AND person=?',year,person)
  return board(s)
}
module.exports={init,reset,board,act}
