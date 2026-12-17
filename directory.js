'use strict'
function init(s){
  s.db.exec(`CREATE TABLE IF NOT EXISTS roster_import(
    code TEXT, name TEXT NOT NULL, club TEXT, joined TEXT, left_on TEXT, PRIMARY KEY(code,club,joined));
    CREATE TABLE IF NOT EXISTS member_phones(person TEXT PRIMARY KEY, phone TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS contracts(
    code TEXT, year INTEGER, supplier TEXT, quota INTEGER, item TEXT, detail TEXT, unit TEXT, price INTEGER,
    PRIMARY KEY(code,year,item,detail));
    CREATE TABLE IF NOT EXISTS suppliers(
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, nameKey TEXT NOT NULL UNIQUE,
    service TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1)`)
  const columns=new Set(s.all('PRAGMA table_info(suppliers)').map(c=>c.name))
  for(const [key,type] of [['estimate','INTEGER'],['unit','TEXT'],['guidance','INTEGER']]){
    if(!columns.has(key))s.db.exec(`ALTER TABLE suppliers ADD COLUMN ${key} ${type}`)
  }
  importSuppliers(s)
  if(s.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='training_staff'")){
    for(const {name} of s.all('SELECT name FROM training_staff'))ensureSupplier(s,name)
  }
}
function reset(s){
  s.db.exec('DELETE FROM roster_import;DELETE FROM member_phones;DELETE FROM contracts;DELETE FROM suppliers')
  importSuppliers(s)
}
function valid(ok,error){
  if(!ok)throw Object.assign(new Error(error),{status:400})
}
function clean(text){return (typeof text==='string'?text.trim():'')}
// Contact numbers are private to the member and to staff handling their registrations.
// Keep them out of the shared people directory and AI profile.
function savePhone(s,input,personId){
  if(input.role!=='M001'||['person','personId','member','memberId'].some(k=>Object.hasOwn(input,k))){
    throw Object.assign(Error('只能修改本人的报名联系电话'),{status:403})
  }
  valid(typeof input.phone==='string'&&input.phone.length<=32,'请检查联系电话')
  const text=input.phone.trim()
  const phone=text.replace(/[ ()（）-]/g,'')
  valid(!text||/^\+?\d{7,15}$/.test(phone),'请填写有效的手机或固定电话号码')
  if(phone)s.run('INSERT INTO member_phones(person,phone) VALUES(?,?) ON CONFLICT(person) DO UPDATE SET phone=excluded.phone',personId,phone)
  else s.run('DELETE FROM member_phones WHERE person=?',personId)
  return {phone}
}
function registrationPhones(s){
  return new Map(s.all('SELECT person,phone FROM member_phones').map(r=>[r.person,r.phone]))
}
function short(text,max=60){const t=clean(text);valid(t&&t.length<=max,'请填写完整字段并检查长度');return t}
function day(t){
  return /^\d{4}-\d\d-\d\d$/.test(t)&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString().startsWith(t)
}
// Approved applications contribute to the roster, never to the Excel import count.
function approved(s){
  return s.all(`SELECT personId AS code,clubId AS club,substr(reviewedAt,1,10) AS joined
    FROM club_join_requests WHERE status='已通过'`)
}
function roster(s){
  const rows=s.all("SELECT * FROM roster_import WHERE joined<='2026-12-31' AND (left_on IS NULL OR left_on>='2026-01-01')")
  const people=s.people.slice(), memberships=s.memberships.slice()
  const added=new Set(people.map(p=>p.id))
  for(const r of rows){
    if(!added.has(r.code)){
      people.push({id:r.code,name:r.name,source:'本地导入'})
      added.add(r.code)
    }
    memberships.push({person_id:r.code,club_id:r.club,join_date:r.joined,leave_date:r.left_on,source:'本地导入'})
  }
  for(const r of approved(s)){
    memberships.push({person_id:r.code,club_id:r.club,join_date:r.joined,leave_date:null,source:'入会审批'})
  }
  return {people,memberships,imported:rows.length}
}
// Selecting a member profile never changes the permissions of the signed-in role.
function demoPerson(s,role,requested,rosterData){
  if(requested==null)return role
  if(role==='M001' && typeof requested==='string' && (requested===role||!Object.hasOwn(s.roles,requested)) &&
    (rosterData||roster(s)).memberships.some(m=>m.person_id===requested))return requested
  throw Object.assign(new Error('请选择有效的演示会员'),{status:403})
}
function processRows(s,input){
  const {rows,commit}=input
  valid(Array.isArray(rows)&&rows.length>0&&rows.length<=500,'请选择包含 1–500 条记录的名单')
  const names=new Map(s.people.map(p=>[p.id,p.name]))
  const aliases=new Map(s.seed.club.flatMap(c=>[c.name,c.id,...c.aliases].map(a=>[a,c])))
  const known=s.seed.membership.map(m=>({code:m.person_id,club:m.club_id,joined:m.join_date,left_on:m.leave_date}))
  const saved=s.all('SELECT * FROM roster_import')
  for(const r of saved)names.set(r.code,r.name)
  const all=known.concat(saved,approved(s))
  const results=rows.map((line,i)=>{
    const [code,name,clubName,joined,left]=Array.isArray(line?.values)?line.values.map(clean):[]
    const r={row:Number.isInteger(line?.row)?line.row:i+2,code,name,clubName,joined,left}
    const club=aliases.get(clubName)
    const error=msg=>({...r,error:msg})
    if(!code||!/^[A-Za-z0-9_-]{1,30}$/.test(code)||/\d{11}/.test(code))return error('编号须为不含手机号或证件号的短编码')
    if(!name||name.length>32||/\d{7}/.test(name))return error('请核对姓名，不可填写号码')
    if(!club)return error('未核实的俱乐部，请核对名称')
    if(!day(joined)||left&&(!day(left)||left<joined))return error('入会或退会日期有误')
    if(joined>'2026-12-31'||(left&&left<'2026-01-01'))return error('会籍与本演示年度无交集')
    if(names.has(code)&&names.get(code)!==name)return error('同一编号姓名不一致')
    if(!names.has(code)&&s.seed.person.some(p=>p.id===code))return error('与匿名人员编号冲突')
    if(all.some(a=>a.code===code&&a.club===club.id&&a.joined<=(left||'9999-12-31')&&(!a.left_on||a.left_on>=joined)))return error('重复会籍或日期重叠')
    names.set(code,name)
    all.push({code,club:club.id,joined,left_on:left||null})
    return {...r,club:club.id,clubName:club.name}
  })
  const additions=results.filter(r=>!r.error)
  if(commit===true){
    valid(additions.length>0,'没有可新增的会籍')
    for(const r of additions){
      require('./member-activities').separateSampleSeat(s,r.code,r.club)
      s.run('INSERT INTO roster_import VALUES(?,?,?,?,?)',r.code,r.name,r.club,r.joined,r.left||null)
    }
  }
  return {results,count:additions.length,committed:commit===true}
}
const supplierKey=name=>name.normalize('NFKC').replace(/\s+/g,'').toLowerCase()
function ensureSupplier(s,name){
  s.run('INSERT INTO suppliers(name,nameKey) VALUES(?,?) ON CONFLICT(nameKey) DO NOTHING',name,supplierKey(name))
}
function importSuppliers(s){
  // Existing ledgers may have several contracts or quotes for the same supplier.
  const names=new Set([...s.seed.price,...s.all('SELECT DISTINCT supplier FROM contracts')].map(p=>clean(p.supplier)))
  names.add(s.names.M003)
  for(const name of names)if(name)ensureSupplier(s,name)
}
function saveSupplier(s,r){
  const current=r.id==null?null:Number.isSafeInteger(r.id)&&s.one('SELECT * FROM suppliers WHERE id=?',r.id)
  valid(r.id==null||current,'供应商不存在，请刷新后重试')
  const name=short(r.name,80),key=supplierKey(name),service=clean(r.service??current?.service)
  valid(key&&service.length<=200&&(r.service==null||typeof r.service==='string'),'请核对供应商名称和服务范围（最多 200 字）')
  valid(r.active===undefined||typeof r.active==='boolean','请核对供应商状态')
  valid(r.guidance===undefined||typeof r.guidance==='boolean','请核对指导标签')
  const guidance=r.guidance===undefined?current?.guidance??null:Number(r.guidance)
  const estimate=r.estimate===undefined?current?.estimate??null:r.estimate
  valid(estimate===null||Number.isSafeInteger(estimate)&&estimate>=0&&estimate<=9999999999,'请核对预估报价')
  const unit=clean(r.unit??current?.unit)
  valid(unit.length<=12&&(r.unit==null||typeof r.unit==='string'),'请核对计价单位')
  const existing=s.one('SELECT id FROM suppliers WHERE nameKey=?',key)
  valid(!existing||existing.id===r.id,'供应商已存在，请在库中编辑原档案')
  const values=[name,key,service,Number(r.active??current?.active??true),estimate,unit,guidance]
  if(r.id==null){
    const result=s.run('INSERT INTO suppliers(name,nameKey,service,active,estimate,unit,guidance) VALUES(?,?,?,?,?,?,?)',...values)
    return {id:result.lastInsertRowid}
  }
  const linked=catalogue(s).suppliers.find(row=>row.id===r.id)
  valid(!linked.count||current.name===name,'已有报价的供应商不能修改名称')
  valid(!linked.coachId||estimate===current.estimate&&guidance!==0,'请在教练资料中修改预估报价')
  s.run('UPDATE suppliers SET name=?,nameKey=?,service=?,active=?,estimate=?,unit=?,guidance=? WHERE id=?',...values,r.id)
  return {id:r.id}
}
function catalogue(s,proposal=false,coaches=require('./training').library(s).coaches){
  const suppliers=s.all('SELECT * FROM suppliers ORDER BY id DESC').map(({id,name,service,active,estimate,unit,guidance})=>
    ({id,name,service,active:!!active,estimate,unit,guidance:guidance==null?null:!!guidance,count:0,projects:[]}))
  const byName=new Map(suppliers.map(row=>[supplierKey(row.name),row]))
  const entries=s.all('SELECT rowid AS entryId,* FROM contracts ORDER BY year DESC,rowid DESC')
  const history=s.seed.price.map(p=>({id:p.id,supplier:p.supplier,project:p.project,detail:p.detail,unit:p.unit,
    price:p.price==null?null:Math.round(p.price*100),tag:p.price_status,year:null,limit:null,contract:null,source:p.数据来源}))
  for(const r of entries)history.push({id:'LOCAL-QUOTE-'+r.entryId,supplier:r.supplier,year:r.year,contract:r.code,
    limit:r.quota,project:r.item,detail:r.detail,unit:r.unit,price:r.price,tag:r.price==null?'待询价':'合同价',source:'本地录入'})
  // Classify individual services. A studio can offer both guidance and unrelated recording work.
  const hasGuidance=new Set()
  for(const p of history){
    const row=byName.get(supplierKey(p.supplier||''))
    if(row&&row.guidance!==false&&/指导|教练|课时费|授课费|讲课费/.test([p.project,p.detail].join(' '))){
      p.guidance=true
      hasGuidance.add(row.id)
    }
  }
  const list=[]
  for(const c of coaches.filter(c=>c.active)){
    const row=byName.get(supplierKey(c.name))
    if(!row)continue
    row.coachId=c.id
    row.guidance=true
    list.push({id:'COACH-'+c.id,coachId:c.id,supplier:row.name,project:'教练指导',detail:c.courses.join('、'),
      unit:'课时',price:c.rate,guidance:true,tag:'预估报价'})
  }
  for(const row of suppliers){
    row.guidance??=hasGuidance.has(row.id)||/指导|教练/.test(row.service)
    if(row.coachId||hasGuidance.has(row.id)||row.estimate==null&&!row.guidance)continue
    list.push({id:'EST-'+row.id,supplier:row.name,project:row.guidance?'教练指导':row.service||row.name,
      detail:row.guidance?row.service:'',unit:row.unit||(row.guidance?'课时':'项'),price:row.estimate,
      guidance:row.guidance,tag:row.estimate==null?'待询价':'预估报价'})
  }
  for(const p of history){
    const row=byName.get(supplierKey(p.supplier||''))
    if(p.guidance&&row.coachId)continue
    if(p.guidance){
      // Keep the original project and quote ID when an administrator fills in the rate.
      p.unit=row.unit||p.unit||'课时'
      if(row.estimate!=null)Object.assign(p,{price:row.estimate,tag:'预估报价'})
    }
    list.push(p)
  }
  if(proposal)list.push(...referencePrices())
  const prices=list.filter(p=>{
    const row=byName.get(supplierKey(p.supplier||''))
    if(!row)return true
    if(proposal&&!row.active)return false
    p.supplierId=row.id
    p.supplier=row.name
    if(p.tag!=='样表参考'){
      row.count++
      if(p.project&&!row.projects.includes(p.project))row.projects.push(p.project)
    }
    return true
  })
  return {prices,suppliers:proposal?suppliers.filter(row=>row.active):suppliers,byName}
}
// The supplied tug-of-war budget is a planning reference only. These are not
// supplier contracts and must never be included in the contract ledger.
function referencePrices(){
  const examples=[
    ['shirt','拔河服','奥其','件',760,'样表指定供应商'],
    ['shoes','拔河鞋','奥其','双',799,'样表指定供应商'],
    ['uniform','队服','盈动体育','套',900,'样表中总领队及其他队员的队服'],
    ['rail','往返高铁','永联旅行社','人',600,'张家港往返连云港，含高铁用餐，按实际费用结算']
  ]
  return examples.map(([key,project,supplier,unit,price,detail])=>({
    id:'SAMPLE-REF-'+key,project,supplier,unit,price:price*100,detail,tag:'样表参考',source:'拔河预算样表'
  }))
}
function contract(s,r){
  const code=short(r.code,48),supplier=short(r.supplier,80),item=short(r.item),detail=clean(r.detail),unit=short(r.unit,12)
  const amount=n=>n===null||Number.isSafeInteger(n)&&n>=0&&n<1e12
  valid(detail.length<=100 && Number.isInteger(r.year)&&r.year>=2000&&r.year<=2026,'检查年度和服务描述')
  valid(amount(r.quota)&&amount(r.price)&&r.price!==0,'请检查合同额度和单价，待询价请留空')
  ensureSupplier(s,supplier)
  const vendor=s.one('SELECT name,active FROM suppliers WHERE nameKey=?',supplierKey(supplier))
  valid(vendor.active,'供应商已停用，请在供应商库启用后再录入合同')
  const existing=s.one('SELECT supplier,quota FROM contracts WHERE code=? AND year=?',code,r.year)
  valid(!existing||supplierKey(existing.supplier)===supplierKey(supplier)&&existing.quota===r.quota,'同年同编号的供应商和合同额度须一致')
  const result=s.run('INSERT INTO contracts VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',code,r.year,vendor.name,r.quota,item,detail,unit,r.price)
  valid(result.changes,'合同中已存在此项目，请勿重复录入')
  return {ok:true}
}
function histories(s,orders){
  const imported=s.seed.activity.filter(a=>a.status==='已归档').map(a=>({
    id:a.id,name:a.name,date:a.start_date||a.date_raw||'日期未填',clubId:a.club_ids[0],source:a.数据来源,
    budget:a.budget==null?null:Math.round(a.budget*100),actual:a.actual_cost==null?null:Math.round(a.actual_cost*100),
    review:a.review_note||'',plan:a.id==='ACT-DEMO-001'?'组织合唱团员参加交流展演，分声部排练、合排，现场演出后组织复盘。'+a.review_note:'',
    lines:s.seed.budget_line.filter(b=>b.activity_id===a.id).map(b=>({category:b.category,amount:b.estimated==null?null:Math.round(b.estimated*100)}))
  }))
  const past=orders.filter(o=>o.status==='已结算').map(o=>({id:o.id,name:o.name,date:o.date,clubId:o.clubId||'C21',source:'演示数据',
    review:o.recap||'',budget:o.budget,actual:o.actual,plan:o.plan,lines:o.lines.map(({category,amount})=>({category,amount}))}))
  return [...imported,...past]
}
// Membership is not authorization to spend a club's budget.
function managedClub(s,role){
  const assignment=s.seed.role_assignment.find(r=>r.person_id===role&&r.role==='俱乐部负责人')
  const club=s.seed.club.find(c=>c.id===assignment?.club_id&&c.active)
  if(!club)throw Object.assign(Error('当前身份没有负责的俱乐部'),{status:403})
  return club
}
function requireClub(s,role,clubId){
  const club=managedClub(s,role)
  if(clubId!=null&&clubId!==club.id)throw Object.assign(Error('仅可办理本人负责的俱乐部业务'),{status:403})
  return club
}
module.exports={init,reset,processRows,roster,demoPerson,savePhone,registrationPhones,contract,catalogue,saveSupplier,ensureSupplier,supplierKey,histories,managedClub,requireClub}
