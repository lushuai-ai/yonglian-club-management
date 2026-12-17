// Type remains on a local layer so names, dates and locations stay editable and legible.
export async function poster(ctx,{content,$,val,say},id){
  const {data,act,esc,role}=ctx
  const order=data.events.find(e=>e.id===id)||data.otherActivities?.find(e=>e.id===id)
  if(!order)throw Error('请先打开一张活动单')
  const club=data.clubs.find(c=>c.id===order.clubId)?.name||'永联文体俱乐部'
  const input=(name,label,text,max)=>`<label>${label}<input name="${name}" maxlength="${max}" value="${esc(text)}"></label>`
  content.innerHTML=`<div class="yx-poster"><canvas width="1080" height="1440" aria-label="宣传海报预览"></canvas>
  <div><p class="yx-tip" id="poster-status">本地排版预览 · 尚未调用模型</p>
  <label>海报主题<select name="theme"><option value="music">舞台 · 暖橙</option><option value="sport">运动 · 湖蓝</option></select></label>
  ${input('title','活动名称',order.name,52)}
  ${input('line','宣传语','一起出发，让热爱登场',32)}
  ${input('time','活动时间',[order.date,order.slot||order.startTime].filter(Boolean).join('  '),40)}
  ${input('place','活动地点',order.venueName||order.location||'地点待确认',45)}
  <div class="yx-actions"><button data-key="copy">AI 起草宣传语</button>${role!=='M001'?'<button data-key="art">生成 AI 背景</button>':''}</div>
  <div class="yx-actions"><button class="primary" data-key="download">下载 PNG 海报</button><button data-key="reset">恢复本地背景</button></div>
  <small>模型需由管理员配置。图片模型只接收所选主题，文字服务仅接收脱敏名称与目的。生成可能产生费用。仅保存到本机。</small></div></div>`
  const c=$('canvas'),g=c.getContext('2d')
  const font=(n,w=700)=>{g.font=w+' '+n+'px "Microsoft YaHei",sans-serif'}
  let bg=null
  function draw(){
    const sport=val('theme')==='sport',dark=sport?'#063c57':'#401167',accent=sport?'#4eedcd':'#ff6c28',sun=sport?'#b2ff71':'#ffde74'
    function circle(x,y,r,color){g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=color;g.fill()}
    function wave(start,color,width){
      g.beginPath();g.moveTo(-40,start);g.bezierCurveTo(420,start-600,550,start+340,1130,start-370);g.lineWidth=width;g.strokeStyle=color;g.stroke()
    }
    g.fillStyle=dark;g.fillRect(0,0,1080,1440)
    if(bg){
      const scale=Math.max(1080/bg.width,1440/bg.height)
      g.drawImage(bg,(1080-bg.width*scale)/2,(1440-bg.height*scale)/2,bg.width*scale,bg.height*scale)
      const shade=g.createLinearGradient(0,0,0,1100)
      shade.addColorStop(0,'#070d20ed');shade.addColorStop(.45,'#070d20ad');shade.addColorStop(1,'#070d2010')
      g.fillStyle=shade;g.fillRect(0,0,1080,1440)
    }else{
      const grad=g.createLinearGradient(0,0,1050,1150)
      grad.addColorStop(0,dark);grad.addColorStop(.8,sport?'#10869a':'#8745bf');grad.addColorStop(1,accent)
      g.fillStyle=grad;g.fillRect(0,0,1080,1440)
      circle(1015,856,344,accent);circle(1015,856,265,sun)
      for(let i=0;i<8;i++)wave(810+i*31,'#ffffff78',3)
      wave(1110,accent,182)
      for(let i=0;i<4;i++)wave(1066+i*35,'#ffffff8f',3)
      g.save()
      if(!sport){
        g.translate(625,838);g.rotate(.24)
        circle(0,0,194,'#201737')
        for(let i=0;i<9;i++){g.beginPath();g.arc(0,0,82+i*12,0,Math.PI*2);g.strokeStyle='#534473';g.lineWidth=3;g.stroke()}
        circle(0,0,74,accent);circle(0,0,15,sun)
        g.fillStyle=sun;g.fillRect(-212,-48,28,140);g.fillRect(184,-48,28,140)
        g.beginPath();g.arc(0,0,209,Math.PI,Math.PI*2);g.lineWidth=18;g.strokeStyle='#fff1d0';g.stroke()
      }else{
        g.lineCap='round';g.lineJoin='round'
        g.beginPath();g.moveTo(311,963);g.lineTo(480,893);g.lineTo(620,755);g.lineTo(744,814);g.lineTo(884,700);g.strokeStyle=dark;g.lineWidth=58;g.stroke()
        g.beginPath();g.moveTo(532,832);g.lineTo(719,922);g.lineTo(613,1072);g.moveTo(593,776);g.lineTo(469,687);g.lineTo(360,768);g.stroke()
        circle(708,658,62,dark)
      }
      g.restore()
      for(const [x,y,size] of [[224,707,36],[895,524,23],[106,1020,18],[320,585,15]]){
        g.save();g.translate(x,y);g.rotate(.25);g.fillStyle=sun
        for(let i=0;i<2;i++){g.fillRect(-3,-size,6,2*size);g.rotate(Math.PI/2)}
        g.restore()
      }
    }
    g.fillStyle='#fff';font(34);g.fillText('永联文体   /   '+club,66,96,802)
    g.strokeStyle='#ffffff77';g.lineWidth=2;g.beginPath();g.moveTo(66,136);g.lineTo(1014,136);g.stroke()
    g.fillStyle=sun;font(27);g.fillText('演示',940,92)
    const title=Array.from(val('title')||'活动名称')
    const size=title.length<=16?114:title.length<=27?94:title.length<=36?74:60
    const width=Math.floor(940/size),lines=[]
    while(title.length)lines.push(title.splice(0,width).join(''))
    const h=lines.length*size*1.14
    g.fillStyle='#fff';font(size,900)
    lines.forEach((l,i)=>g.fillText(l,64,186+(342-h)*.5+size+i*size*1.14,952))
    font(39);g.fillStyle=sun;g.fillText(val('line'),70,553,930)
    g.fillStyle='#fff9ec';g.fillRect(0,1150,1080,290)
    for(const [label,value,y] of [['时间',val('time'),1255],['地点',val('place'),1352]]){
      font(31);g.fillStyle=dark;g.fillText(label,65,y)
      font(42);g.fillText(value||'待确认',205,y,800)
    }
  }
  content.oninput=e=>{if(e.target.name==='theme'){bg=null;$('#poster-status').textContent='本地排版预览'}draw()}
  draw()
  return async key=>{
    if(key==='download'){
      const a=document.createElement('a')
      a.href=c.toDataURL('image/png');a.download=order.id+'-宣传海报.png';a.click();return
    }
    if(key==='reset'){bg=null;$('#poster-status').textContent='本地排版预览';draw();return}
    say('正在准备海报…')
    const response=await act('poster',{id,art:key==='art',theme:val('theme')})
    if(key==='art'){
      const image=new Image();image.src=response.image;await image.decode();bg=image
      $('#poster-status').textContent='模型生成背景 · 本机排版'
    }else{
      $('[name=line]').value=response.slogan
      $('#poster-status').textContent=response.label
    }
    say('');draw()
  }
}
