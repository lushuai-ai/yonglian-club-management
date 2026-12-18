'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { randomUUID } = require('node:crypto')
const { samples, seedParticipants } = require('./member-activities')
const {currentEvent}=require('./public/leader-schedule.js')
// 仓库外有队内数据时用它；没有时用仓库自带的全虚构样例，保证克隆后能直接启动。
const outsideSeed = path.resolve(__dirname, '..', '准备材料', 'seed')
const seedPath = fs.existsSync(path.join(outsideSeed, 'club.json')) ? outsideSeed : path.join(__dirname, 'demo-seed')
const tables = ['club','person','membership','role_assignment','annual_budget','activity','budget_line','price','coach','training_month','honor','publicity','certificate','teaching','organization']
const dateCN = () => new Date(Date.now()+8*3600000).toISOString().slice(0,19).replace('T',' ')
const C = 'C21'
const year = 2026
const cents = n => n==null ? null : Math.round(n*100)
const nameOf = p => p.name.replace('（演示）','')
function openStore(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS sample (kind TEXT, id TEXT, data TEXT NOT NULL, PRIMARY KEY(kind,id));
    CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY, oid TEXT REFERENCES orders(id), at TEXT, actor TEXT, action TEXT, note TEXT);
    CREATE TABLE IF NOT EXISTS registrations (seq INTEGER PRIMARY KEY, oid TEXT, person TEXT, status TEXT, UNIQUE(oid,person));
    CREATE TABLE IF NOT EXISTS training (id INTEGER PRIMARY KEY CHECK(id=1), notified INTEGER DEFAULT 0, member INTEGER DEFAULT 0, teacher INTEGER DEFAULT 0, completed INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS certificates (id INTEGER PRIMARY KEY, person TEXT, name TEXT, image BLOB);
    CREATE TABLE IF NOT EXISTS daily (person TEXT, date TEXT, PRIMARY KEY(person,date));`)
  const all = (q,...args) => db.prepare(q).all(...args)
  const one = (q,...args) => db.prepare(q).get(...args)
  const run = (q,...args) => db.prepare(q).run(...args)
  // Keep the original registration queue and record which places are cross-club trials.
  if(!all('PRAGMA table_info(registrations)').some(c=>c.name==='trial')){
    db.exec('ALTER TABLE registrations ADD COLUMN trial INTEGER NOT NULL DEFAULT 0')
  }
  if(!all('PRAGMA table_info(registrations)').some(c=>c.name==='registeredAt')){
    db.exec('ALTER TABLE registrations ADD COLUMN registeredAt TEXT')
  }
  const changes=db.prepare('SELECT total_changes() AS n')
  const instance=randomUUID()
  let commit=0
  // A new Beijing day changes the seven-day home feed even without a write.
  const revision=()=>instance+'-'+commit+'-'+dateCN().slice(0,10)
  const markChanged=()=>{commit++}
  function transaction(fn) {
    const before=changes.get().n
    db.exec('BEGIN IMMEDIATE')
    try {
      const result=fn()
      const changed=changes.get().n!==before
      db.exec('COMMIT')
      if(changed)markChanged()
      return result
    }
    catch(err){ db.exec('ROLLBACK'); throw err }
  }
  const modules=[require('./directory'),require('./club-join'),require('./club-profile'),require('./event-extra'),require('./activity-archive'),require('./coach-proof'),require('./coach-profile'),require('./training'),require('./certificates'),require('./session-roster'),require('./leisure'),require('./merit'),require('./attendance'),require('./coach')]
  let data
  function reset() {
    if(data){
      for(const mod of modules)mod.reset?.(data)
      // Archived and trial activities have no order to cascade from.
      run('DELETE FROM achievements')
    }
    db.exec('DELETE FROM certificates')
    // Reset writes only to this database. The imported snapshot remains immutable.
    db.exec('DELETE FROM registrations; DELETE FROM log; DELETE FROM orders; DELETE FROM training; DELETE FROM daily; INSERT INTO training(id) VALUES(1);')
    run("DELETE FROM sample WHERE kind='demo_cohort'")
    seedParticipants(run,all)
  }
  transaction(() => {
    const put = db.prepare('INSERT INTO sample(kind,id,data) VALUES(?,?,?)')
    for (const kind of tables) {
      if(one('SELECT 1 FROM sample WHERE kind=?',kind))continue
      const rows=JSON.parse(fs.readFileSync(path.join(seedPath,kind+'.json'),'utf8').replace(/^\uFEFF/,''))
      for(const item of rows) put.run(kind,item.id,JSON.stringify(item))
    }
    if(!one('SELECT id FROM training'))reset()
    else seedParticipants(run,all)
  })
  const seed=Object.fromEntries(tables.map(kind=>[kind,all('SELECT data FROM sample WHERE kind=? ORDER BY rowid',kind).map(row=>JSON.parse(row.data))]))
  const people=seed.person.filter(p=>p.member_code).map(p=>({id:p.id,name:nameOf(p)}))
  const memberships=seed.membership.filter(m=>m.join_date<='2026-12-31' && (!m.leave_date||m.leave_date>='2026-01-01')).map(({person_id,club_id,join_date,leave_date})=>({person_id,club_id,join_date,leave_date}))
  const roles=Object.fromEntries(['M001','M002','M004'].map(id=>[id,{name:people.find(p=>p.id===id).name,label:seed.role_assignment.find(r=>r.person_id===id)?.role||'会员'}]))
  const names=Object.fromEntries(people.map(p=>[p.id,p.name]))
  const showcase=samples.map(e=>({...e,clubName:seed.club.find(c=>c.id===e.clubId).name}))
  const sample=showcase.find(e=>e.id==='TRY-12')
  const orders=()=>all('SELECT data FROM orders ORDER BY rowid DESC').map(r=>currentEvent({clubId:C,...JSON.parse(r.data)}))
  const getOrder=id=>{
    const item=showcase.find(e=>e.id===id)
    if(!item)return orders().find(o=>o.id===id)
    return currentEvent(require('./activity-archive').sampleState(item,one('SELECT * FROM activity_close WHERE id=?',id)))
  }
  const signups=id=>all('SELECT person AS id,status,trial FROM registrations WHERE oid=? ORDER BY seq',id)
    .map(({id,status,trial})=>({id,status,...(trial?{trial:true}:{}),name:Object.hasOwn(names,id)?names[id]:one('SELECT name FROM roster_import WHERE code=?',id)?.name||id}))
  function save(order,actor,action,note=''){
    run('INSERT INTO orders(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',order.id,JSON.stringify(order))
    run('INSERT INTO log(oid,at,actor,action,note) VALUES(?,?,?,?,?)', order.id,dateCN(),names[actor],action,note)
  }
  function training() {
    const t=one('SELECT * FROM training WHERE id=1')
    return {date:'2026-12-17',title:'周四合唱排练',time:'10:30–12:00',location:seed.club.find(c=>c.id===C).training_location,hours:2,
      notified:!!t.notified,member:!!t.member,teacher:!!t.teacher,completed:!!t.completed,
      ...(t.cancelledAt?{cancelledAt:t.cancelledAt}:{})}
  }
  data = {db,all,one,run,transaction,revision,markChanged,reset,seed,people,memberships,roles,names,orders,getOrder,signups,save,training,sample,showcase}
  require('./achievements').init(data)
  // Verified read-only venue observations are independent of the resettable booking demo.
  require('./venue-snapshot').init(data)
  require('./venue-gateway').init(data)
  for(const mod of modules)mod.init?.(data)
  return data
}
module.exports={openStore,dateCN,year,C,cents}
