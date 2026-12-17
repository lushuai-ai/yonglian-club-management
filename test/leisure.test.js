'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openStore}=require('../store')
const {snapshot}=require('../state')
const {perform}=require('../actions')
const {createApp}=require('../server')
const {once}=require('node:events')

const member='M001',leader='M002',admin='M004'
function fixture(t) {
  const s=openStore(':memory:')
  t.after(()=>s.db.close())
  return {
    s,
    act:(role,action,args)=>perform(s,{role,action,...args}),
    data:role=>snapshot(s,role),reset:()=>s.transaction(s.reset)
  }
}
const place={date:'2026-12-23',venueId:'V01',slot:'10:30–12:00'}
const event={...place,name:'合唱交流会',lines:[{category:'保险费',amount:50_000}]}

test('只有负责人可预约，管理员可自留但不可代订，同一时段仅一个请求成功',async t=>{
  const server=createApp({dbPath:':memory:'})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const base='http://127.0.0.1:'+server.address().port+'/api/'
  const post=async(role,action,fields)=>{
    const r=await fetch(base+'act',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({role,action,...fields})})
    return {status:r.status,...await r.json()}
  }
  for(const role of [member,'M003',admin]){
    assert.equal((await post(role,'leisure.book',place)).status,403)
    assert.equal((await post(role,'leisure.book',{...place,member:leader})).status,403)
    assert.equal((await post(role,'submit',event)).status,403)
  }
  for(const role of [member,'M003',leader])assert.equal((await post(role,'leisure.hold',place)).status,403)
  for(const role of [member,'M003'])assert.equal((await post(role,'training.schedule',place)).status,403)
  assert.equal((await post(admin,'leisure.hold',{...place,member})).status,403)
  assert.equal((await post(admin,'leisure.book',{...place,member})).status,403)
  assert.equal((await post(leader,'leisure.book',{...place,member})).status,403)
  const race=await Promise.all([post(leader,'leisure.book',place),post(admin,'leisure.hold',place)])
  const winners=race.filter(r=>r.id)
  assert.equal(winners.length,1)
  assert.equal(race.find(r=>r.error).status,409)
  const {id}=winners[0]
  assert.equal((await post(member,'leisure.cancel',{id})).status,403)
  assert.equal((await post('M003','leisure.cancel',{id})).status,403)
  assert.equal((await post(admin,'leisure.cancel',{id})).status,'已取消')
  const held=await post(admin,'leisure.hold',place)
  assert.equal(held.status,'已自留')
  assert.equal((await post(leader,'leisure.cancel',{id:held.id})).status,403)
  assert.equal((await post(leader,'leisure.book',place)).status,409)
  assert.equal((await post(admin,'leisure.cancel',{id:held.id})).status,'已取消')
  const next=await post(leader,'leisure.book',{...place,member:leader})
  assert.ok(next.id>id)
  assert.equal((await post(admin,'leisure.cancel',{id})).status,409)
  const snapshot=async (role,person)=>(await (await fetch(base+'state?role='+role+(person?'&member='+person:''))).json()).leisure
  for(const person of [member,'M003']){
    const restricted=await snapshot(member,person)
    assert.deepEqual(restricted.reservations,[])
    assert.equal(restricted.occupied.find(o=>o.kind==='booking').id,undefined)
  }
  assert.ok((await snapshot(leader)).reservations.every(r=>r.member===leader))
  assert.equal((await post(leader,'leisure.cancel',{id:next.id})).status,'已取消')
  assert.equal((await post(leader,'leisure.book',{...place,date:'2026-02-30'})).status,400)
  const data=await (await fetch(base+'state?role=M004')).json()
  assert.equal(data.leisure.reservations.length,3)
  assert.equal(data.leisure.occupied.filter(o=>o.kind==='booking').length,0)
})

test('历史会员预约保留原占位，负责人不可接管，管理员可释放',t=>{
  const {s,act,data}=fixture(t)
  const {lastInsertRowid:id}=s.run('INSERT INTO leisure_reservations(venueId,date,slot,member,bookedBy,bookedAt) VALUES(?,?,?,?,?,?)',
    place.venueId,place.date,place.slot,member,member,'2026-12-01 00:00:00')
  assert.equal(data(admin).leisure.reservations[0].member,member)
  for(const role of [leader,member]){
    assert.deepEqual(data(role).leisure.reservations,[])
    assert.throws(()=>act(role,'leisure.cancel',{id}),{status:403})
  }
  assert.throws(()=>act(leader,'leisure.book',place),{status:409})
  act(admin,'leisure.cancel',{id})
  assert.equal(act(leader,'leisure.book',place).status,'已预约')
})

test('活动不能占用场地，驳回和结束都不会影响其他预约',t=>{
  const {act,data,reset}=fixture(t)
  const book=()=>act(leader,'leisure.book',place)
  const reservation=book()
  assert.throws(()=>act(leader,'submit',event),{status:400})
  assert.equal(data().stats.choir.reserved,0)
  const proposal={...event,venueId:undefined,slot:undefined,location:'永卓文体生活馆'}
  const {id}=act(leader,'submit',proposal)
  assert.equal(data().events.find(o=>o.id===id).venueName,undefined)
  act(admin,'review',{id,approve:false,note:'调整方案'})
  act(leader,'submit',{...proposal,id})
  act(admin,'review',{id,approve:true})
  assert.throws(book,{status:409})
  act(leader,'end',{id})
  assert.throws(book,{status:409})
  act(leader,'leisure.cancel',reservation)
  assert.ok(book().id)
  reset()
  assert.equal(data().leisure.reservations.length,0)
  assert.equal(data().leisure.occupied.some(r=>r.kind==='event'),false)
})

test('周四训练与新排课锁定场地，连续排课任一撞期则整批撤回',t=>{
  const {act,data}=fixture(t)
  const original={...place,date:'2026-12-17'}
  assert.throws(()=>act(leader,'leisure.book',original),{status:409})
  assert.throws(()=>act(leader,'submit',{...event,...original}),{status:400})
  const weekly={...place,clubId:'C21',hours:2,title:'周排练',coachId:'M003',course:'合唱排练',weeks:2}
  const order=act(leader,'leisure.book',{...place,date:'2026-12-30'})
  assert.throws(()=>act(admin,'training.schedule',weekly),{status:409})
  assert.equal(data().leisure.occupied.some(r=>r.date===place.date),false)
  act(admin,'leisure.cancel',order)
  act(admin,'training.schedule',weekly)
  assert.throws(()=>act(leader,'leisure.book',place),{status:409})
  assert.throws(()=>act(leader,'submit',{...event,date:'2026-12-30'}),{status:400})
  assert.ok(act(leader,'leisure.book',{...place,venueId:'V02'}).id)
})

// 一像素白色 JPEG 样本，不使用真实照片。
const image='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKpAB//Z'

test('文体圈图文落库和按需取图，重复点赞、跨用户评论、重置清空',t=>{
  const {act,data,reset}=fixture(t)
  const before=data().leisure.posts
  const draft={clubId:'C21',text:'排练现场'}
  assert.throws(()=>act(member,'leisure.post',{...draft,image:'data:image/png;base64,AA=='}),{status:400})
  assert.throws(()=>act(member,'leisure.post',{clubId:'C21',text:'   '}),{status:400})
  assert.throws(()=>act(member,'leisure.post',{clubId:'无效',text:'动态'}),{status:400})
  const {id}=act(member,'leisure.post',{...draft,image})
  assert.equal(act(leader,'leisure.image',{id}).image,image)
  for(let i=0;i<2;i++) act(leader,'leisure.like',{id,liked:true})
  act(leader,'leisure.comment',{id,text:'周四见'})
  const post=data().leisure.posts[0]
  assert.equal(post.author,member)
  assert.equal(post.clubId,'C21')
  assert.equal(post.image,undefined)
  assert.equal(post.comments[0].text,'周四见')
  assert.deepEqual(post.likedBy,[leader])
  act(leader,'leisure.like',{id,liked:false})
  assert.deepEqual(data().leisure.posts[0].likedBy,[])
  reset()
  assert.deepEqual(data().leisure.posts,before)
  assert.throws(()=>act(member,'leisure.image',{id}),{status:404})
})

test('文体圈按全库俱乐部开放，会员和负责人可跨队浏览、发动态、点赞及评论',async t=>{
  const {circle}=await import('../public/circle.js')
  const {s,act,data}=fixture(t)
  const managed=data(leader).managedClubId
  // 在内存中验证将来补齐名单后，筛选及发布范围会自动扩展。
  const clubIds=s.seed.club.filter(c=>c.active).map(c=>c.id)
  while(clubIds.length<33){
    const id='TEST-'+(clubIds.length+1)
    s.seed.club.push({id,name:id,active:true})
    clubIds.push(id)
  }
  const {id}=act(member,'leisure.post',{demoMember:'M026',clubId:'C03',text:'篮球训练花絮',image})
  const own=act(leader,'leisure.post',{clubId:managed,text:'合唱邀请'})
  const other=act(leader,'leisure.post',{clubId:clubIds.at(-1),text:'跨队交流'})
  assert.equal(act(leader,'leisure.image',{id}).image,image)
  act(leader,'leisure.like',{id,liked:true})
  act(leader,'leisure.comment',{id,text:'为你们加油'})
  for(const view of [data(leader),snapshot(s,member,'M026')]){
    const html=circle({data:view,personId:view.personId,esc:String})
    assert.deepEqual([...html.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]),clubIds)
    for(const post of [id,own.id,other.id])assert.ok(html.includes(`data-post="${post}"`))
    const basketball=view.leisure.posts.find(p=>p.id===id)
    assert.deepEqual(basketball.likedBy,[leader])
    assert.equal(basketball.comments[0].author,leader)
    assert.equal(basketball.comments[0].text,'为你们加油')
  }
  assert.equal(data(leader).managedClubId,managed)
  assert.throws(()=>act(leader,'leisure.deletePost',{id,confirm:true}),{status:403})
})

test('仅管理员可确认删除指定动态，图像、点赞、评论同步清除，旧编号不再生效',t=>{
  const {s,act,data}=fixture(t)
  const before=data(admin).leisure.posts
  const {id}=act(member,'leisure.post',{clubId:'C21',text:'排练照片',image})
  act(leader,'leisure.like',{id,liked:true})
  act(member,'leisure.comment',{id,text:'继续加油',demoMember:'M003'})
  const revision=s.revision()
  const remove=(role,fields)=>act(role,'leisure.deletePost',{id,confirm:true,...fields})
  for(const role of [member,leader,'M003'])assert.throws(()=>remove(role),{status:403})
  assert.throws(()=>remove(member,{demoMember:admin}),{status:403})
  for(const confirm of [undefined,false,'true'])assert.throws(()=>remove(admin,{confirm}),{status:400})
  for(const invalid of [undefined,0,-1,String(id),[id]])assert.throws(()=>remove(admin,{id:invalid}),{status:400})
  assert.equal(s.revision(),revision)
  assert.equal(act(admin,'leisure.image',{id}).image,image)
  assert.equal(data(admin).leisure.posts[0].comments.length,1)
  assert.deepEqual(data(admin).leisure.posts[0].likedBy,[leader])
  assert.deepEqual(remove(admin),{id,status:'已删除'})
  assert.notEqual(s.revision(),revision)
  assert.deepEqual(data(member).leisure.posts,before)
  assert.deepEqual(data(admin).leisure.posts,before)
  assert.equal(s.one('SELECT 1 FROM leisure_likes WHERE post=?',id),undefined)
  assert.equal(s.one('SELECT 1 FROM leisure_comments WHERE post=?',id),undefined)
  const next=act(member,'leisure.post',{clubId:'C21',text:'下一次排练'})
  assert.ok(next.id>id)
  assert.throws(()=>remove(admin),{status:404})
  for(const action of ['leisure.image','leisure.comment','leisure.like']){
    assert.throws(()=>act(member,action,{id,text:'旧评论',liked:true}),{status:404})
  }
  assert.equal(data(member).leisure.posts[0].id,next.id)
})

test('管理员删除全部示例后重启保持空列表，显式重置才恢复',t=>{
  const file=require('node:path').join(require('node:os').tmpdir(),require('node:crypto').randomUUID()+'.sqlite')
  let s=openStore(file)
  t.after(()=>{s.db.close();require('node:fs').unlinkSync(file)})
  const posts=()=>snapshot(s,member).leisure.posts
  const original=posts()
  assert.ok(original.length>0)
  for(const {id} of original)perform(s,{role:admin,action:'leisure.deletePost',id,confirm:true})
  s.db.close()
  s=openStore(file)
  assert.deepEqual(posts(),[])
  s.transaction(s.reset)
  assert.deepEqual(posts(),original)
})
