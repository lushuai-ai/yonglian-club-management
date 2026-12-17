// 图片预加载不算浏览。卡片在前台停留至少 800 毫秒才上报，最终去重由服务端负责。
const seen=new Set()
let day=''
export function observeViews(root,ctx){
  const viewer=ctx.personId??ctx.role
  if(viewer==='M004'||!('IntersectionObserver' in window))return
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  if(day!==today){seen.clear();day=today}
  const eligible=new Set(ctx.data.leisure.posts.filter(p=>p.author!==viewer).map(p=>p.id))
  const cards=[...root.querySelectorAll('article[data-post]')].filter(el=>
    eligible.has(Number(el.dataset.post))&&!seen.has(viewer+':'+el.dataset.post))
  if(!cards.length)return
  const pending=new Map()
  const observer=new IntersectionObserver(entries=>{
    for(const {target,intersectionRatio} of entries){
      if(intersectionRatio>=0.2)pending.set(target,performance.now())
      else pending.delete(target)
    }
    schedule()
  },{threshold:0.2,rootMargin:root.closest('dialog')?'0px':'-60px 0px -48px'})
  let timer
  function schedule(){
    clearTimeout(timer)
    if(!pending.size||document.hidden)return
    const first=pending.values().next().value
    timer=setTimeout(report,Math.max(0,Math.ceil(first+800-performance.now())))
  }
  function report(){
    if(document.hidden||!root.isConnected)return
    const ids=[]
    const modal=document.querySelector('dialog[open]')
    if(modal&&!modal.contains(root))return
    for(const [card,since] of pending){
      if(performance.now()-since<800)continue
      pending.delete(card)
      observer.unobserve(card)
      ids.push(Number(card.dataset.post))
      if(ids.length===50)break
    }
    if(ids.length)ctx.act('leisure.view',{ids}).then(()=>{
      if(day===today)ids.forEach(id=>seen.add(viewer+':'+id))
    }).catch(()=>{}) // 网络中断时不打断阅读，下次进入可重试。
    schedule()
  }
  function reset(){
    clearTimeout(timer)
    observer.disconnect()
    pending.clear()
    if(!document.hidden&&root.isConnected){
      for(const card of cards)if(!seen.has(viewer+':'+card.dataset.post))observer.observe(card)
    }
  }
  document.addEventListener('visibilitychange',reset)
  document.addEventListener('close',reset,true)
  reset()
  return ()=>{
    clearTimeout(timer)
    observer.disconnect()
    document.removeEventListener('visibilitychange',reset)
    document.removeEventListener('close',reset,true)
  }
}
