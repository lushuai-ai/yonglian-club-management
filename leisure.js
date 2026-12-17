'use strict'
const {C}=require('./store')

// 所有时段均为本地演示排期。活动与训练以原单为准，不另建预约。
const slots=['08:00–09:30','09:30–10:30','10:30–12:00','13:00–14:30',
  '14:30–16:00','16:00–17:30','18:00–19:30','19:30–21:00']

function check(ok,message,status=400) {
  if (!ok) throw Object.assign(new Error(message),{status})
}
function init(s) {
  s.db.exec(`
    CREATE TABLE IF NOT EXISTS leisure_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, author TEXT NOT NULL, at TEXT NOT NULL,
      clubId TEXT NOT NULL, text TEXT NOT NULL, image BLOB, sample INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS leisure_likes (
      post INTEGER NOT NULL REFERENCES leisure_posts(id) ON DELETE CASCADE,
      author TEXT NOT NULL, PRIMARY KEY(post,author)
    );
    CREATE TABLE IF NOT EXISTS leisure_views (
      post INTEGER NOT NULL REFERENCES leisure_posts(id) ON DELETE CASCADE,
      viewer TEXT NOT NULL, lastDay TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(post,viewer)
    );
    CREATE TABLE IF NOT EXISTS leisure_comments (
      id INTEGER PRIMARY KEY, post INTEGER NOT NULL REFERENCES leisure_posts(id) ON DELETE CASCADE,
      author TEXT NOT NULL, at TEXT NOT NULL, text TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS leisure_reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, venueId TEXT NOT NULL, date TEXT NOT NULL, slot TEXT NOT NULL,
      member TEXT NOT NULL, bookedBy TEXT NOT NULL, bookedAt TEXT NOT NULL, cancelledBy TEXT, cancelledAt TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS leisure_time ON leisure_reservations(venueId,date,slot)
      WHERE cancelledAt IS NULL;
  `)
  // AUTOINCREMENT 的序列在清空动态后仍保留。只在首次建库时写入示例，避免重启恢复已删除的内容。
  if (!s.one("SELECT 1 FROM sqlite_sequence WHERE name='leisure_posts'")) samples(s)
}
function samples(s) {
  s.db.exec(`INSERT OR IGNORE INTO leisure_posts(id,author,at,clubId,text,sample) VALUES
    (1,'M001','2026-12-15 17:20:00','C07','刚学会正手对拉。下次练习，有人一起吗？',1),
    (2,'M002','2026-12-16 19:30:00','C21','周四合唱排练，记得带上曲谱。想加练哪一段？欢迎留言。',1)`)
}
function reset(s) {
  s.db.exec('DELETE FROM leisure_reservations; DELETE FROM leisure_posts')
  samples(s)
}

function venues(s) {
  const locations=s.seed.club.filter(c=>c.active).flatMap(c=>(c.training_location||'').split('/'))
  const names=new Set([s.training().location,...locations.filter(name=>name && name!=='不定')])
  return [...names].map((name,i)=>({id:'V'+String(i+1).padStart(2,'0'),name}))
}

function schedule(s,reservations) {
  const rows=reservations.filter(r=>!r.cancelledAt).map(r=>({
    venueId:r.venueId,date:r.date,slot:r.slot,name:r.member==='M004'?'场馆自留':r.member==='M002'?'俱乐部预约':'历史预约',kind:'booking',id:r.id
  }))
  for (const o of s.orders()) {
    if (o.venueId && ['待审批','报名中'].includes(o.status)) {
      rows.push({venueId:o.venueId,date:o.date,slot:o.slot,name:o.name,kind:'event',id:o.id,clubId:o.clubId,status:o.status})
    }
  }
  function addTraining({id,clubId,venueId,date,slot,title,completed}) {
    rows.push({venueId,date,slot,name:title,kind:'training',id,clubId,status:completed?'已完成':'已排期'})
  }
  const t=s.training()
  if(!t.cancelledAt)addTraining({...t,id:1,clubId:C,venueId:venues(s)[0].id,slot:t.time})
  if (s.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='training_sessions'")) {
    for (const r of s.all('SELECT id,clubId,venueId,date,slot,title,completed FROM training_sessions WHERE id>1 AND cancelledAt IS NULL')) addTraining(r)
  }
  return rows
}

function reservations(s) {
  return s.all('SELECT * FROM leisure_reservations ORDER BY id DESC')
}

function assertAvailable(s,{venueId,date,slot,days=[date],slots:times=[slot]}) {
  const venue=venues(s).find(v=>v.id===venueId)
  check(venue,'请选择预约场馆')
  check(Array.isArray(days)&&days.length&&days.every(day=>typeof day==='string' && /^2026-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day)),'请选择 2026 年的有效日期')
  check(Array.isArray(times)&&times.length&&times.every(time=>slots.includes(time)),'请选择预约时段')
  // Read the shared calendar just once for the whole date and time selection.
  const busy=schedule(s,reservations(s)).find(r=>r.venueId===venueId && days.includes(r.date) && times.includes(r.slot))
  if (busy) check(false,'排期冲突，'+venue.name+' '+busy.date+' '+busy.slot+' 已有'+busy.name+'。请选择其他时段。',409)
  return venue
}

function booking(s,input,now) {
  const {role,id,action,venueId,date,slot}=input
  const admin=role==='M004'
  if (action==='leisure.cancel') {
    check(admin || role==='M002','仅负责人或场馆管理员可取消预约',403)
    check(Number.isSafeInteger(id),'请检查预约编号')
    const row=s.one('SELECT member,cancelledAt FROM leisure_reservations WHERE id=?',id)
    check(row,'预约记录不存在，请刷新',404)
    check(admin || row.member===role,'仅可取消本人预约',403)
    check(!row.cancelledAt,'该预约已取消，请刷新排期',409)
    s.run('UPDATE leisure_reservations SET cancelledBy=?, cancelledAt=? WHERE id=?',role,now,id)
    return {id,status:'已取消'}
  }
  const hold=action==='leisure.hold'
  check(hold?admin:role==='M002',hold?'仅场馆管理员可设置自留时段':'仅俱乐部负责人可预约场地',403)
  check(input.member===undefined || input.member===role,'不可代他人预约',403)
  assertAvailable(s,{venueId,date,slot})
  const result=s.run(`INSERT INTO leisure_reservations(venueId,date,slot,member,bookedBy,bookedAt)
    VALUES (?,?,?,?,?,?)`,venueId,date,slot,role,role,now)
  return {id:result.lastInsertRowid,status:hold?'已自留':'已预约'}
}

function feed(s) {
  const posts=s.all(`SELECT id,author,at,clubId,text,image IS NOT NULL AS hasImage,sample
    FROM leisure_posts ORDER BY id DESC`).map(p=>({...p,views:0,likedBy:[],comments:[]}))
  const byId=new Map(posts.map(p=>[p.id,p]))
  for (const row of s.all('SELECT post,SUM(total) AS views FROM leisure_views GROUP BY post')) byId.get(row.post).views=row.views
  for (const row of s.all('SELECT post,author FROM leisure_likes')) byId.get(row.post).likedBy.push(row.author)
  for (const row of s.all('SELECT * FROM leisure_comments ORDER BY id')) byId.get(row.post).comments.push(row)
  return posts
}

function info(s) {
  const rows=reservations(s)
  return {venues:venues(s),slots,reservations:rows,occupied:schedule(s,rows),posts:feed(s)}
}

const jpegPrefix='data:image/jpeg;base64,'
function jpeg(image) {
  if (image==null || image==='') return null
  check(typeof image==='string' && image.startsWith(jpegPrefix) && image.length<=850000,'图片过大或格式不支持，请重新选图')
  const bytes=Buffer.from(image.slice(jpegPrefix.length),'base64')
  const invalid='请使用有效的 JPEG 图片'
  check(bytes.length>100 && bytes.readUInt16BE(0)===0xffd8 &&
    bytes.readUInt16BE(bytes.length-2)===0xffd9 && bytes.toString('base64')===image.slice(jpegPrefix.length),invalid)
  // 支持浏览器画布导出的基线或渐进式 JPEG，拒绝无有效尺寸的伪图片。
  for (let pos=2;pos+9<bytes.length && bytes[pos]===0xff;) {
    const marker=bytes[pos+1],size=bytes.readUInt16BE(pos+2)
    check(size>=2 && pos+2+size<bytes.length,invalid)
    if (marker===0xc0 || marker===0xc2) {
      const height=bytes.readUInt16BE(pos+5),width=bytes.readUInt16BE(pos+7)
      check(size>=8 && height>0 && width>0 && Math.max(height,width)<=1280,invalid)
      return bytes
    }
    if (marker===0xda) break
    pos+=2+size
  }
  check(false,invalid)
}

function act(s,input,personId=input.role) {
  const {action,role,id,clubId}=input
  const now=require('./store').dateCN()
  if (['leisure.book','leisure.hold','leisure.cancel'].includes(action)) return booking(s,input,now)
  check(['M001','M002','M004'].includes(role),'请先选择演示身份',403)
  if (action==='leisure.deletePost') {
    check(role==='M004','仅后台管理员可删除文体圈动态',403)
    check(input.confirm===true,'请确认删除动态')
    check(Number.isSafeInteger(id) && id>0,'请检查动态编号')
    // 图片与动态同一行，浏览、点赞和评论通过外键在本次事务中级联删除。
    check(s.run('DELETE FROM leisure_posts WHERE id=?',id).changes===1,'动态不存在，请刷新',404)
    return {id,status:'已删除'}
  }
  if (action==='leisure.view') {
    check(role!=='M004','后台查看不计入浏览',403)
    const {ids}=input
    check(Array.isArray(ids)&&ids.length>0&&ids.length<=50&&ids.every(n=>Number.isSafeInteger(n)&&n>0),'请检查动态编号')
    // 同一人同一篇每天最多一次。只存最近日期和累计值，忽略自己及已删除的帖子。
    const day=now.slice(0,10)
    const record=s.db.prepare(`INSERT INTO leisure_views(post,viewer,lastDay)
      SELECT id,?,? FROM leisure_posts WHERE id=? AND author<>?
      ON CONFLICT(post,viewer) DO UPDATE SET total=total+1,lastDay=excluded.lastDay
      WHERE leisure_views.lastDay<excluded.lastDay`)
    let recorded=0
    for (const post of new Set(ids)) recorded+=record.run(personId,day,post,personId).changes
    return {recorded}
  }
  const text=typeof input.text==='string'?input.text.trim():''
  if (action==='leisure.post') {
    check(s.seed.club.some(c=>c.id===clubId && c.active),'请选择俱乐部标签')
    check(text.length<=500,'请将动态控制在 500 字以内')
    const image=jpeg(input.image)
    check(image || text,'请填写动态或添加图片')
    const result=s.run('INSERT INTO leisure_posts(author,at,clubId,text,image) VALUES(?,?,?,?,?)',personId,now,clubId,text,image)
    return {id:result.lastInsertRowid}
  }
  check(['leisure.image','leisure.like','leisure.comment'].includes(action),'未知的文体圈操作')
  check(Number.isSafeInteger(id) && s.one('SELECT id FROM leisure_posts WHERE id=?',id),'动态不存在，请刷新',404)
  if (action==='leisure.image') {
    const file=s.one('SELECT image FROM leisure_posts WHERE id=?',id)
    check(file.image,'该动态没有图片',404)
    return {image:jpegPrefix+Buffer.from(file.image).toString('base64')}
  }
  if (action==='leisure.like') {
    check(typeof input.liked==='boolean','请选择点赞或取消点赞')
    if (input.liked) s.run('INSERT OR IGNORE INTO leisure_likes(post,author) VALUES(?,?)',id,personId)
    else s.run('DELETE FROM leisure_likes WHERE post=? AND author=?',id,personId)
    return {id,liked:input.liked}
  }
  check(text && text.length<=200,'请填写 1 到 200 字评论')
  s.run('INSERT INTO leisure_comments(post,author,at,text) VALUES(?,?,?,?)',id,personId,now,text)
  return {id}
}
module.exports={init,reset,info,act,assertAvailable,venues,slots}
