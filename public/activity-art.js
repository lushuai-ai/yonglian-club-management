// Self-contained campaign illustrations for activity tiles and the detail banner.
// All mark-up is drawn from fixed geometry. User text only selects the illustration.
let serial = 0
const repeat = (n, draw) => Array.from({length:n}, (_,i)=>draw(i)).join('')
const group = (transform, art) => `<g transform="${transform}">${art}</g>`
const path = (d, fill, opacity=1) => `<path d="${d}" fill="${fill}" opacity="${opacity}"/>`
const stroke = (d, color, width, opacity=1) => `<path d="${d}" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`
const disc = (x,y,r,fill,opacity=1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${opacity}"/>`
const oval = (x,y,w,h,fill,opacity=1) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${fill}" opacity="${opacity}"/>`
const box = (x,y,w,h,r,fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
const ring = (x,y,r,c,width,opacity=1) => `<circle cx="${x}" cy="${y}" r="${r}" stroke="${c}" opacity="${opacity}" stroke-width="${width}"/>`
const ink='#182350', cream='#fff6df', white='#fff', sun='#ffdc55'
const glint=(x,y,s)=>group(`translate(${x} ${y}) scale(${s})`,path('M0-11Q1-1 9 0Q1 1 0 11Q-1 1-9 0Q-1-1 0-11',cream))
const trail=(x,y,angle)=>group(`translate(${x} ${y}) rotate(${angle})`,
  stroke('M0 0H41M21 8H55M-15 8H7M-14 15H24',white,2,.8))

// Each palette runs from the lit side to the shaded side.
function paint(id,colors,body){
  const ids=colors.map((_,i)=>id+'-'+i)
  const defs=colors.map(([a,b],i)=>`<linearGradient id="${ids[i]}" x1="0" y1="0" x2="0.7" y2="1">
    <stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')
  return '<defs>'+defs+'</defs>'+body(...ids.map(n=>'url(#'+n+')'))
}

function music(id){
  return paint(id,[['#fff4aa','#ff8135'],['#d8f5ff','#58cfe7']],(gold,aqua)=>{
    const record = disc(0,0,59,'#310f58')+disc(0,-4,59,ink)+
      repeat(8,i=>ring(0,-4,24+i*4,'#8967d4',1.3,.42))+
      path('M0-4L-53-28A58 58 0 0 1-35-50ZM0-4L48 28A58 58 0 0 1 25 48Z',white,.12)+
      disc(0,-4,22,gold)+ring(0,-4,17,white,1.4,.8)+disc(0,-4,5,ink)
    const mic = box(-7,-14,14,69,6,'#115a89')+
      stroke('M0-10V46',aqua,10)+stroke('M-2 4V40',cream,1.5,.66)+stroke('M0 51V57',ink,6)+
      oval(0,-18,17,19,ink)+oval(0,-20,17,18,gold)+
      repeat(3,i=>stroke(`M-13 ${-25+i*6}Q0 ${-21+i*6} 13 ${-25+i*6}`,'#ce541e',1.6,.65))+
      stroke('M-16-18Q1-13 16-18',cream,3)
    return trail(50,120,-22)+group('translate(163 92) rotate(-16)',record)+
      stroke('M91 95C87 31 139 10 179 24C213 36 227 60 228 78',ink,9)+
      stroke('M90 91C89 30 138 8 179 21C214 33 230 59 230 80',gold,8)+
      group('translate(89 85) rotate(-15)',box(-6,-8,19,44,8,'#75313c')+box(-9,-10,18,43,8,gold)+stroke('M-4-3V17',cream,3))+
      group('translate(226 82) rotate(16)',box(-12,-8,19,42,8,'#75313c')+box(-9,-10,19,41,8,gold)+stroke('M5-2V14',cream,3))+
      stroke('M166 152Q173 178 232 151T310 146','#74e3ef',4)+
      group('translate(189 102) rotate(28)',mic)+
      group('translate(253 35) rotate(12)',stroke('M-3 19V-3L14-11V10',cream,3.6)+oval(-8,19,7,5,cream)+oval(9,11,7,5,cream))+
      glint(108,45,.88)+glint(229,137,1.1)
  })
}

function racket(id,tennis){
  return paint(id,tennis?[['#faff98','#a3da19'],['#5351c9','#221654']]:[['#ffffe5','#f5bd31'],['#ffc755','#ec4634']],(ball,frame)=>{
    const meshId=id+'-string'
    const head = `<defs><clipPath id="${meshId}"><ellipse rx="40" ry="51"/></clipPath></defs>`+
      oval(-2,3,46,57,ink)+oval(0,0,46,57,frame)+oval(0,0,40,51,'#326478')+
      `<g clip-path="url(#${meshId})">`+
      repeat(13,i=>stroke(`M${(i-6)*7} -55V55`,cream,1.1,.79))+
      repeat(15,i=>stroke(`M-43 ${(i-7)*7}H43`,cream,1.1,.79))+'</g>'+
      stroke('M-42 3C-44-40-8-69 21-46',cream,3,.9)+
      stroke('M36 29Q32 39 23 43',sun,3)
    const handle = (tennis?stroke('M-36 32L-3 90H3L36 32',ink,9)+stroke('M-34 33L-3 88H3L34 33',frame,6):stroke('M0 50V114',ink,7)+stroke('M1 50V114',white,3))+
      box(-8,tennis?84:101,16,68,6,ink)+box(-7,tennis?83:100,12,65,5,cream)+
      repeat(8,i=>stroke(`M-7 ${106+i*6}l12 4`,'#437c89',2.5))+box(-10,151,19,8,3,ink)
    const shuttle = path('M-11 3L-31-48Q-26-56-18-52Q-14-61-7-55Q-1-62 6-55Q17-60 19-52Q28-56 31-48L11 3Z',cream)+
      path('M5 0L20-52L29-50L10 3Z','#a4e2ee')+
      repeat(7,i=>stroke(`M${(i-3)*3} 0L${(i-3)*9} -49`,'#6aaeba',1.55))+
      stroke('M-19-18Q0-12 19-18M-22-25Q0-19 22-25',white,3)+
      path('M-13-4H13V5C13 22-13 22-13 5Z',ball)+box(-14,-6,28,7,2,ink)
    const green = disc(1,4,25,'#30505b',.4)+disc(0,0,25,ball)+
      stroke('M-23-8Q-5-6-8-23M23 8Q4 4 8 23',white,3.8)+
      stroke('M-20-12Q-15-20-5-22',white,2,.65)
    return trail(39,126,-19)+
      (tennis?group('translate(177 83) rotate(-38)',handle+group('scale(1.06 1)',head)):
        group('translate(184 75) rotate(41)',handle+group('scale(.9 .94)',head)))+
      (tennis?group('translate(114 111) rotate(-5)',green):
        group('translate(121 107) rotate(-27)',shuttle))+
      glint(225,48,1)+glint(182,147,.82)+glint(251,105,.56)
  })
}

function basketball(id){
  return paint(id,[['#ffbd3d','#f34a1e'],['#ffc672','#f97125']],(orange,lit)=>{
    const hoop = path('M0 0L19 50Q36 55 54 50L71 0Z',white,.19)+
      repeat(5,i=>stroke(`M${i*13} 1L${19+i*8} 50M${70-i*13} 1L${53-i*8} 50`,cream,2.2,.89))+
      stroke('M-4 0H74',ink,9)+stroke('M-4-2H74','#ff6834',6)
    const seams = 'M-59 0C-27-7 20 6 59 0M0-59Q-22-4 0 59M-29-51C-1-20-18 24-57 16M22 55C-1 18 13-16 57-17'
    return group('translate(194 66) rotate(-10)',hoop)+trail(37,138,-27)+
      group('translate(153 94) rotate(-28)',disc(-2,6,60,'#ab1d18',.4)+disc(0,0,60,orange)+
        path('M-57-8Q-29-72 28-45Q-17-66-46-36Q-55-23-57-8',lit)+
        path('M-52 29C-10 65 56 29 56-18A59 59 0 0 1-52 29','#ce3524',.69)+
        stroke(seams,ink,4.5)+ring(0,0,59,ink,2.4)+
        stroke('M-51-17A54 54 0 0 1-21-49',cream,3.8,.77)+stroke('M-8-53L-6-53',cream,4,.77))+
      glint(235,126,1.1)+glint(92,71,.65)
  })
}

function tableTennis(id){
  return paint(id,[['#ff9164','#f42449'],['#fff0a2','#e8a64a']],(red,wood)=>{
    const paddle=path('M-7 26L-12 112Q-2 118 11 112L7 26Z',ink)+path('M-6 26L-10 108Q-3 113 9 108L6 26Z',wood)+
      stroke('M1 50V105','#ce593f',4)+
      path('M-12 54C-30 45-47 25-48-3C-51-72 52-72 49-4C49 23 32 45 12 54Z',ink)+
      path('M-11 50C-29 40-46 23-46-6C-48-71 50-71 47-7C47 20 30 40 13 50Z',wood)+
      path('M-12 40C-29 35-44 17-44-7C-46-68 48-68 45-7C45 15 29 35 12 40Z',red)+
      stroke('M-36-21Q-31-39-10-42','#ffd4ad',4)+
      stroke('M-12 41H13',cream,5)
    return group('translate(154 75) rotate(33)',paddle)+
      group('translate(210 113) rotate(-37)',trail(-76,-8,0)+disc(0,0,22,'#ba2741',.34)+disc(1,-4,22,wood)+disc(-5,-10,12,cream,.76)+disc(-9,-14,4,white))+
      glint(108,57,.71)+glint(229,72,1.1)+glint(177,137,.76)
  })
}

function swimming(id){
  return paint(id,[['#52def1','#2255b5'],['#fff289','#ffb328']],(glass,band)=>{
    const lane=repeat(25,i=>box(i*13,0,11,16,4,Math.floor(i/4)%2?cream:'#ff6d3a'))
    const lens = oval(0,5,41,28,ink)+oval(0,2,41,29,band)+oval(0,0,34,23,ink)+oval(0,-1,31,20,glass)+
      path('M-29-4Q-24-20 1-20L-17 14Q-31 7-29-4M12-19L21-16L1 18H-9Z',white,.56)+
      stroke('M-21-10Q-15-16-4-16',white,3)
    const droplets=repeat(11,i=>ring(83+(i*37)%177,43+(i*59)%88,1+i%4,cream,1.6,.72))
    return group('translate(-7 165) rotate(-18)',lane)+droplets+
      group('translate(160 100) rotate(19) scale(.94)',
        stroke('M-86 0C-125-75 114-96 86 0',ink,14)+stroke('M-86-1C-125-77 114-97 86-1',band,8)+
        stroke('M-14-3Q0-17 14-3',ink,12)+stroke('M-14-4Q0-18 14-4',band,7)+
        group('translate(-45 0) rotate(6)',lens)+group('translate(45 0) rotate(-6)',lens))+
      stroke('M50 112Q63 127 89 127M53 125Q75 141 109 137M189 153Q236 161 267 133',white,3,.88)+
      glint(131,67,1)+glint(236,101,.86)
  })
}

function running(id){
  return paint(id,[['#ffce68','#ff6337'],['#ffffff','#b0d9ea']],(orange,sole)=>{
    const shoe=path('M-72-46L-63-34Q-45-21-30-34L-24-40L-18-39Q4-19 27-12L67-6Q88-3 87 12L77 23H-78Q-91 9-82-13L-79-36Z',ink)+
      path('M-72-46L-62-34Q-43-17-26-34L-19-36Q5-16 29-10L66-4Q84-1 85 12Q43 19-5 8Q-46 2-82 9L-82-13L-76-35Z',orange)+
      path('M-53-27Q-31-11-18-31L18-8L1 9L-56 4Z','#ff6635')+
      path('M-83-12L-64-31L-35-12L-54-9L-30 5L-82 10Z','#ec4425')+
      path('M-67-17L-23-8L14-13L-19 0Z',sun)+
      path('M-79-30L-85-45L-78-45L-75-36M-24-32L-31-47L-23-46L-12-33Z',cream)+
      stroke('M-22-24L-14-34M-12-18L-4-27M0-13L7-21M11-9L18-16',cream,4.5)+
      path('M-82 6Q-40-4-12 5Q22 13 84 7L89 11L85 22Q58 35 12 29Q-12 24-28 24H-82Q-88 17-82 6Z',sole)+
      path('M-84 20H-32L-11 27H-80ZM5 23Q45 32 86 17L84 23Q44 39 7 30Z',ink)+
      stroke('M-71 12H-47M18 19Q41 23 57 17','#6d9ebf',3)
    return group('translate(162 104) rotate(-21) scale(.965)',shoe)+trail(29,120,-19)+trail(74,151,-18)+
      path('M192 24L170 55L184 52L171 76L209 40L191 45L207 24Z',sun)+glint(128,59,.7)+glint(242,51,1)
  })
}

function gateball(id){
  return paint(id,[['#ff8c42','#cb2338'],['#fff2ac','#eaa048']],(red,mallet)=>{
    const hoop=stroke('M-35 49V-14Q-35-31-18-31H18Q35-31 35-14V49',ink,11)+
      stroke('M-35 47V-14Q-35-34-18-34H18Q35-34 35-14V47',cream,8)+
      stroke('M-35-13V0M35-13V0M-10-34H10',red,8)
    return group('translate(199 71)',hoop)+oval(178,142,83,9,'#063630',.32)+
      disc(199,118,26,red)+disc(196,114,12,cream)+disc(196,114,6,'#be242c')+
      stroke('M179 110Q182 99 193 96',white,3,.8)+
      group('translate(128 117) rotate(-9)',
        stroke('M0 0L22-101',ink,10)+stroke('M-2 0L20-102','#faf7e6',4)+
        stroke('M17-78L22-101',ink,12)+stroke('M14-79L19-101','#49688f',4)+
        box(-33,-13,67,29,7,ink)+box(-25,-13,50,29,4,mallet)+
        stroke('M-20-8H21',white,3,.78)+oval(30,2,8,14,ink)+oval(31,2,5,11,'#658095'))+
      glint(233,45,.88)+glint(99,79,.82)+glint(219,137,.65)
  })
}

function celebration(id){
  return paint(id,[['#ff8b49','#ef243d'],['#fff998','#ffac32']],(silk,gold)=>{
    const lantern=stroke('M0-105V-46',sun,2)+box(-17,-49,34,10,3,gold)+box(-17,38,34,10,3,gold)+
      repeat(5,i=>stroke(`M${(i-2)*2} 51l${(i-2)*2} ${28-i%2*5}`,sun,2.5))+
      disc(0,52,6,'#f74137')+oval(0,0,55,43,silk)+
      repeat(5,i=>stroke(`M${(i-2)*9}-40Q${(i-2)*34} 0 ${(i-2)*9} 40`,'#ffd160',1.8,.88))+
      path('M0-26L24 0L0 26L-24 0Z',gold)+path('M0-16L9 0L0 16L-9 0Z','#e73643')+
      stroke('M-45-16Q-38-31-19-34',white,3,.6)
    const firework=repeat(13,i=>group('rotate('+(i*360/13)+')',stroke('M0 6V18M0 23V25',i%2?cream:sun,2)))
    return group('translate(243 54) scale(.85)',firework)+group('translate(93 89)',firework)+
      group('translate(171 79) rotate(9)',lantern)+
      stroke('M16 159Q68 130 115 153T275 118',sun,4,.85)+
      glint(106,126,.83)+glint(221,104,1.2)
  })
}

function rope(){
  const braid=repeat(30,i=>group('translate('+(i*13)+' 0)',
    path('M-10 9Q-5-7-1-11Q4-17 10-12L13-8L3 11Q-1 18-8 13Z','#bb562c')+
    path('M-10 4L-2-10Q4-17 11-11Q4-6 2 4Q-4 11-10 4Z',sun)+
    stroke('M-5 4Q-2-8 4-10',cream,2)))
  const bow=path('M-9 8Q-36 39-66 26L-55 42L-66 50Q-32 62 1 13Z','#bb2539')+
    path('M-4 8Q-9 48 35 76L33 58L58 60Q27 46 8 7Z','#f84941')+
    path('M3 21Q13 42 36 56Q13 36 14 20Z','#ff8453')+
    box(-12,-19,24,39,7,'#ff553b')+box(-7,-21,10,38,4,'#e3293d')+
    stroke('M3-13V9','#ffaf5e',3)
  const chevrons=repeat(3,i=>stroke('M'+(i*17)+'-11l-10 11l10 11',cream,5))
  return group('translate(158 88) rotate(-13)',
      group('translate(-47 -46)',chevrons)+group('translate(47 -46) scale(-1 1)',chevrons)+
      group('translate(-180 0)',braid)+bow)+
    glint(109,76,.8)+glint(214,120,1.05)+glint(225,44,.72)
}

function trophy(id){
  return paint(id,[['#fff9a1','#ff9e30'],['#fff9db','#ffce45']],(gold,edge)=>{
    const cup=stroke('M-36 0L-60 2Q-62 43-21 43M36 0H60Q62 43 21 43',gold,9)+
      box(-8,47,16,46,6,gold)+box(-24,84,48,12,4,edge)+
      box(-34,92,68,17,4,ink)+box(-15,96,30,9,2,sun)+
      path('M-42-8C-39 88 39 88 42-8Z',gold)+
      stroke('M-32 0Q-30 28-17 37',cream,5)+box(-47,-13,94,12,6,edge)+
      path('M0 4L6 14L18 16L9 25L11 36L0 31L-11 36L-9 25L-18 16L-6 14Z','#fb6a3c')
    return group('translate(162 45) rotate(8)',cup)+glint(217,111,1.3)+glint(100,92,.88)+glint(196,23,.64)
  })
}

// Match the title first. An unspecified theme can fall back to the organizing club.
function brush(){
  return group('translate(155 89) rotate(35)',box(-45,-60,94,125,6,'#185761')+
    box(-50,-62,94,125,6,cream)+box(-46,-55,86,110,4,'#fffbe2')+
    stroke('M-32 27Q-10-22 21-29Q-26-28-27-1Q-22 15 18 7Q19 24-6 39',ink,7)+
    box(21,33,11,11,2,'#df4821'))+
    group('translate(192 88) rotate(32)',box(-7,-83,14,100,6,ink)+box(-4,-79,7,88,4,'#ef9841')+
    box(-10,8,20,12,2,sun)+path('M-8 20Q-23 40 3 63Q2 51 11 43Q20 31 8 20Z',ink)+path('M-8 20Q-16 28-8 40L-1 32 11 40Q16 28 8 20Z',cream))
}
function dance(){
  return stroke('M74 124C-5 59 166-20 228 39C301 113 101 104 207 135Q249 150 279 127','#e33664',9)+
    stroke('M74 122C-5 57 166-22 228 37C301 111 101 102 207 133Q249 148 279 125','#ffca69',5)+
    disc(164,35,10,ink)+disc(158,51,13,cream)+
    stroke('M101 49Q133 76 161 72Q192 65 205 36M161 69L156 99L119 147M159 98Q193 107 211 90',cream,9)+
    path('M146 70L172 68L168 88Q181 98 209 100Q187 130 162 118Q136 108 106 117Q128 105 149 86Z',ink)+
    path('M151 86L168 88Q185 109 210 98Q182 136 159 115Q137 101 106 117Q134 93 151 86Z','#fc517d')+
    glint(98,78,1.3)+glint(227,68,.75)
}
const themes=[
  [/舞蹈|街舞|健美操/,'#922767','#fe849c','#ffe69a',dance],
  [/书画|绘画|书法|国画/,'#116465','#62c8b3','#dafcaa',brush],
  [/羽毛球|羽球/,'#007d79','#25c5a9','#e4fd78',id=>racket(id,false)],
  [/乒乓|乒赛/,'#177387','#43d6bc','#d3ff95',tableTennis],
  [/篮球|三人篮/,'#ee5130','#ffb047','#ffdf8a',basketball],
  [/游泳|泳池|泳姿|自由泳|蛙泳|泳道/,'#1852d3','#28cde4','#aafafa',swimming],
  [/网球/,'#3358c1','#85aafa','#a9fdca',id=>racket(id,true)],
  [/门球/,'#006f70','#83d65f','#f5ef85',gateball],
  [/拔河/,'#4533a5','#9679ea','#ffc974',rope],
  [/跑步|慢跑|长跑|夜跑|乐跑|健跑|悦跑|跑团|跑吧|马拉松|晨跑|越野|徒步|健步/,'#2140ae','#4289f8','#9bdcff',running],
  [/新春|团拜|春晚|元宵|迎新|春节/,'#9f1048','#fa5356','#ffda73',celebration],
  [/合唱|唱歌|管弦乐|器乐|声乐|乐团|音乐|歌唱|歌咏|歌会|歌手|演出|展演|舞台|汇演/,'#5033b2','#9982fc','#ffbdef',music]
]
const fallback=[null,'#2d4b9a','#58b5ea','#b7edff',trophy]

export function activityArt(event,clubName){
  const match=label=>themes.find(([pattern])=>pattern.test(label||''))
  const [,dark,light,tint,draw]=match(event?.name)||match(clubName||event?.clubName)||fallback
  const id='club-illustration-'+(++serial)
  const bg=id+'-bg',dots=id+'-dots'
  return `<svg xmlns="http://www.w3.org/2000/svg" class="yl-activity-art" viewBox="0 0 320 180"
    width="100%" height="100%" preserveAspectRatio="xMidYMid slice"
    fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${bg}" x1="0" y1="0.45" x2="1" y2="0.6">
        <stop stop-color="${dark}"/><stop offset="1" stop-color="${light}"/>
      </linearGradient>
      <pattern id="${dots}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(16)">
        <circle cx="2" cy="2" r="1.3" fill="#fff"/>
      </pattern>
    </defs>
    <path d="M0 0H320V180H0Z" fill="url(#${bg})"/>
    <path d="M46 180L180 0H290L162 180Z" fill="${tint}" opacity=".1"/>
    <path d="M0 174Q127 155 242 0H320V180H0Z" fill="${tint}" opacity=".18"/>
    <path d="M0 65L122 85L0 180ZM241 180L320 60V180Z" fill="url(#${dots})" opacity=".28"/>
    <circle cx="175" cy="91" r="73" fill="${tint}" opacity=".24"/>
    ${repeat(4,i=>stroke(`M-16 ${145+i*13}Q204 ${126+i*11} 329 ${-36+i*18}`,cream,1.4,.52))}
    ${stroke('M50 162L99 150M269 74L298 50M262 68L276 55',cream,4,.66)}
    ${disc(60,103,4,tint)+disc(264,130,5,tint)+glint(289,99,.76)}
    ${draw(id)}
  </svg>`
}
