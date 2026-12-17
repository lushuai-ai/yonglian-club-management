// 会员挑的小教练，记在这台手机上。首页引导和教练页共用。
export const styles=[
  {id:'tennis',name:'网球装',bg:'#ffe9a8'},
  {id:'badminton',name:'羽毛球装',bg:'#bfe0ff'},
  {id:'pingpong',name:'乒乓球装',bg:'#ffc9c2'},
  {id:'basketball',name:'篮球装',bg:'#ffc79a'}
]
const key='yl-coach-'
export const saved=who=>{try{const id=localStorage.getItem(key+who);return styles.some(x=>x.id===id)?id:null}catch{return null}}
export const keep=(who,id)=>{try{localStorage.setItem(key+who,id)}catch{}}
// 网球装是最早的一套，文件名不带款式。没画的表情用相近的代替。
export const picture=(id,pose)=>id==='tennis'?'/coach-'+pose+'.webp':'/coach-'+id+'-'+({happy:'hello',look:'think',sorry:'think'}[pose]||pose)+'.webp'
// 每身衣服配一个声音，样音是提前录好的同一句话，试听不花钱。
export const voice=id=>'/coach-voice-'+id+'.mp3'
