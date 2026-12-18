/* 路演讲解卡 · 文体俱乐部。改讲稿只改 steps：title 标题，points 三句话，end 小教练说的结论，
   pic 小教练的图，click 提示点哪里，aim 要圈出来的地方，note 如实说明。 */
window.PITCH = {
  name: '小教练陪你看',
  // 按钮放在这些元素后面，从上往下找，用第一个看得见的
  slots: ['.yl-header .role-switch', '.yd-head .role-switch'],
  button: 'flex:none;border:0;border-radius:24px;padding:8px 15px;background:#d9501e;color:#fff;font-size:14px;font-weight:700;white-space:nowrap;cursor:pointer',
  steps: [
    {
      url: '/?role=M001', tab: '会员', pic: '/coach-basketball-hello.webp', aim: '.mc-grid .mc-event',
      title: '这周有什么活动？',
      points: [
        ['1', '自己俱乐部的活动排在前面。'],
        ['2', '别家的活动，也能报名去体验。'],
        ['3', '报名、候补、签到，手机上都能办。'],
      ],
      end: '几点、在哪、还剩几个名额，打开就看到。',
      click: '点一场活动，再点报名',
      note: '会员和活动都是演示数据。',
    },
    {
      url: '/ai.html?role=M001', tab: '小教练', pic: '/coach-talk0.webp',
      title: '正手老下网？张嘴问我',
      points: [
        ['1', '说话就行，不用打字。'],
        ['2', '网球、羽毛球、乒乓球、篮球，我都能讲。'],
        ['3', '想参加活动，也可以让我帮你找。'],
      ],
      end: '要不要报名，你自己点头才算。',
      click: '挑一个小教练，说「正手老下网怎么办」',
      note: '动作要点还要请教练审一遍。',
    },
    {
      url: '/?role=M002', tab: '负责人', pic: '/coach-pingpong-hello.webp', aim: '.ph-fab',
      title: '小活动，拍一张就报上去',
      points: [
        ['1', '负责人现场拍一张照片。'],
        ['2', 'AI 数人数、写记录，先填好。'],
        ['3', '负责人看一眼，改好再确认。'],
      ],
      end: '确认完，总部那边马上多一场。',
      click: '点右下角「拍一张报备」',
      note: '只数人数，不认人。目前只用示意照片试过。',
    },
    {
      url: '/?role=M004', tab: '总部', pic: '/coach-badminton-hello.webp', aim: '.yd-metrics',
      title: '每家俱乐部，一页看全',
      points: [
        ['1', '办了几场、来了多少人，先看上面一排。'],
        ['2', '每家花了多少、还剩多少，都有账。'],
        ['3', '点开数字，能查到是哪一张单子。'],
      ],
      end: '以前看不见的小活动，现在也算上了。',
      click: '点左下角「全部活动」，打开一张单子',
      note: '人数和金额是演示数据。',
    },
    {
      url: '/?role=M004', tab: '年底', pic: '/coach-happy.webp', aim: '[data-open=summary]',
      title: '年底评优，翻得出依据',
      points: [
        ['1', 'AI 先写好一份年度总结。'],
        ['2', '总结里的数字，点一下就能看出处。'],
        ['3', '积分看签到和到场，最后由管理员评。'],
      ],
      end: '谁真的来了、办了几场，有记录可查。',
      click: '点「AI 年度总结」',
    },
  ],
  css: `
    :host{--top:72px;--hot:#d9501e;font-family:"PingFang SC","Microsoft YaHei",sans-serif;color:#33261d}
    .pill{border-radius:14px 0 0 14px;background:var(--hot);box-shadow:0 6px 18px #7a2d0c40}
    .card{background:#fffaf1;border-radius:28px;box-shadow:0 20px 54px #5a2a0e3d,0 0 0 1px #f0dcc5;font-size:16px;line-height:1.5}
    .bar{height:52px;padding:0 10px 0 22px;gap:8px;font-size:14px;color:#8a5a3c;position:sticky;top:0;z-index:1;background:#fffaf1}
    .bar b{font-size:14px;font-weight:700;color:var(--hot);background:#ffe9d8;border-radius:12px;padding:2px 11px}
    .bar button:hover{background:#ffe9d8;border-radius:50%}
    .body{padding:2px 22px 4px}
    h2{font-family:"Yuanti SC","PingFang SC","Microsoft YaHei",sans-serif;font-size:clamp(22px,1.72vw,25px);line-height:1.3;font-weight:700;color:#2c1d13;text-wrap:balance}
    ol{margin:14px 0 8px;display:grid;gap:11px}
    li{display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:center}
    li i{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:800;font-size:15px;color:#33450a;
      background:radial-gradient(circle at -32% 50%,transparent 15px,#fff 15.5px 17px,transparent 17.5px),radial-gradient(circle at 132% 50%,transparent 15px,#fff 15.5px 17px,transparent 17.5px),#cfe84a}
    .end{display:grid;grid-template-columns:92px 1fr;align-items:center;margin:0 -8px 0 -14px}
    .end img{width:104px;height:102px;object-fit:contain;animation:hi 3s ease-in-out infinite;transform-origin:50% 90%}
    .end p{position:relative;margin-left:8px;padding:12px 15px;border-radius:18px 18px 18px 4px;background:var(--hot);color:#fff;font-weight:700;font-size:17px;line-height:1.45;text-wrap:pretty}
    .click{margin-top:8px;font-size:15px;font-weight:600;color:#a33c12;border:2px dashed #f2b48d;border-radius:14px;padding:7px 13px}
    .note{margin-top:8px;font-size:13px;color:#7d6656}
    .foot{padding:0 12px 10px}
    .foot button{border-radius:50%;color:var(--hot)}
    .foot button:not(:disabled):hover{background:#ffe9d8}
    .dots{display:flex;align-items:center;gap:7px}
    .dots i{width:9px;height:9px;border-radius:50%;background:#f0dcc5}.dots i.past{background:#f2b48d}.dots i.on{background:var(--hot);width:24px;border-radius:5px}
    .dots em{font-style:normal;font-size:14px;margin-left:6px;color:#7d6656;font-variant-numeric:tabular-nums}
    @media(min-width:1700px){.card{font-size:20px}h2{font-size:31px}.end p{font-size:22px}.click{font-size:19px}.note{font-size:16px}.dots em,.bar span{font-size:17px}.bar b{font-size:18px}}
    button:focus-visible{outline:3px solid #f2a071;outline-offset:1px}
    .ring{border:4px solid var(--hot);border-radius:20px;box-shadow:0 0 0 4px #fff9,0 0 0 9px #d9501e33;animation:aim 1.8s ease-in-out infinite}
    @keyframes aim{50%{box-shadow:0 0 0 4px #fff9,0 0 0 15px #d9501e1a}}
    @keyframes hi{0%,100%{transform:rotate(-2deg)}50%{transform:translateY(-3px) rotate(3deg)}}
  `,
}

/* ---------- 下面是翻页、圈重点、跳页的代码，改讲稿不用动 ---------- */
;(() => {
  const KEY = 'pitch'
  const { name, steps, css, slots, button } = window.PITCH
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {} } catch { return {} } })()
  let at = Math.min(saved.at || 0, steps.length - 1)
  let open = saved.open === true

  const here = (step) => {
    const want = new URL(step.url, location.origin)
    return location.pathname === want.pathname &&
      [...want.searchParams].every(([k, v]) => new URLSearchParams(location.search).get(k) === v)
  }
  // 手动点到别的页面时，讲解跟着换到那一页的第一条。
  if (!here(steps[at])) at = Math.max(0, steps.findIndex(here))
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ at, open })) } catch {} }

  const host = document.createElement('div')
  host.id = 'pitch'
  // 路演只在电脑上用，手机访问时不出现。
  host.style.cssText = 'position:fixed;inset:0;z-index:100000;pointer-events:none'
  const root = host.attachShadow({ mode: 'open' })
  const arrow = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
  root.innerHTML = `<style>
    :host{display:block}
    *{box-sizing:border-box;margin:0}
    button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}
    .pill,.card{position:fixed;pointer-events:auto}
    .card{width:clamp(272px,24.5vw,480px);max-height:calc(100vh - var(--top) - 16px);overflow:auto;top:var(--top);right:16px}
    .bar{display:flex;align-items:center;cursor:grab;user-select:none;touch-action:none}
    .bar:active{cursor:grabbing}
    .bar button{margin-left:auto;display:grid;place-items:center;width:36px;height:36px}
    ol{list-style:none;padding:0}
    li span{text-wrap:pretty}
    .dots em{white-space:nowrap}
    .pill{right:0;top:46%;width:30px;padding:14px 0;writing-mode:vertical-rl;display:grid;place-items:center;letter-spacing:3px;font-size:14px;font-weight:700;color:#fff}
    .foot{display:flex;align-items:center;justify-content:space-between}
    .foot button{display:grid;place-items:center;width:44px;height:44px}
    .foot button:disabled{opacity:.28;cursor:default}
    .ring{position:fixed;pointer-events:none;transition:left .25s,top .25s,width .25s,height .25s}
    [hidden]{display:none!important}
    @media(max-width:479px){:host{display:none}}
    @media print{:host{display:none}}
    @media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    ${css}</style>
    <div class="ring" hidden><i></i><i></i><i></i><i></i></div>
    <button class="pill" type="button" aria-label="打开路演版本">路演版本</button>
    <section class="card" aria-label="${name}" hidden></section>`
  const ring = root.querySelector('.ring'), pill = root.querySelector('.pill'), card = root.querySelector('.card')

  function draw() {
    const s = steps[at]
    card.hidden = !open
    place()
    card.className = 'card ' + (s.tone || '')
    card.innerHTML = `
      <div class="bar"><span>${name}</span><b>${s.tab}</b><button type="button" data-to="close" aria-label="收起讲解">${arrow('M6 6l12 12M18 6L6 18')}</button></div>
      <div class="body" aria-live="polite">
        <h2>${s.title}</h2>
        <ol>${s.points.map(([mark, text, tone]) => `<li class="${tone || ''}"><i>${mark}</i><span>${text}</span></li>`).join('')}</ol>
        <div class="end">${s.pic ? `<img src="${s.pic}" alt="">` : ''}<p>${s.end}</p></div>
        ${s.click ? `<p class="click">${s.click}</p>` : ''}
        ${s.note ? `<p class="note">${s.note}</p>` : ''}
      </div>
      <div class="foot">
        <button type="button" data-to="-1" aria-label="上一条" ${at ? '' : 'disabled'}>${arrow('M15 5l-7 7 7 7')}</button>
        <span class="dots">${steps.map((_, i) => `<i class="${i === at ? 'on' : i < at ? 'past' : ''}"></i>`).join('')}<em>${at + 1} / ${steps.length}</em></span>
        <button type="button" data-to="1" aria-label="下一条" ${at < steps.length - 1 ? '' : 'disabled'}>${arrow('M9 5l7 7-7 7')}</button>
      </div>`
    save()
    track()
  }
  // 页头上的「路演版本」按钮。页面自己会重画，丢了就补上；没有页头的页面，用右侧边上的标签代替。
  const top = document.createElement('button')
  top.type = 'button'
  top.textContent = '路演版本'
  top.onclick = () => show(!open)
  function place() {
    const slot = innerWidth < 480 ? null : slots.map((q) => document.querySelector(q)).find((el) => el?.getClientRects().length)
    if (!slot) top.remove()
    else if (slot.nextElementSibling !== top) slot.after(top)
    top.style.cssText = button + (open ? ';filter:brightness(.88)' : '')
    top.setAttribute('aria-expanded', open)
    pill.hidden = open || !!slot
  }
  function go(by) {
    const next = at + by
    if (next < 0 || next >= steps.length) return
    at = next
    save()
    if (!here(steps[at])) location.href = steps[at].url
    else draw()
  }
  function show(on) { open = on; draw(); (on ? card.querySelector('.foot button:not(:disabled)') : top.isConnected ? top : pill).focus({ preventScroll: true }) }

  // 圈出正在讲的地方。页面自己会重画，所以隔一会儿重新找一次位置。
  function track() {
    const list = open ? [].concat(steps[at].aim || []) : []
    const box = list.map((q) => [...document.querySelectorAll(q)].find((el) => el.getClientRects().length)).find(Boolean)?.getBoundingClientRect()
    const seen = box && box.bottom > 0 && box.top < innerHeight
    ring.hidden = !seen
    if (!seen) return
    const gap = 6
    ring.style.left = box.left - gap + 'px'
    ring.style.top = box.top - gap + 'px'
    ring.style.width = box.width + gap * 2 + 'px'
    ring.style.height = box.height + gap * 2 + 'px'
  }

  pill.onclick = () => show(true)
  card.onclick = (e) => {
    const to = e.target.closest('[data-to]')?.dataset.to
    if (to === 'close') show(false)
    else if (to) { go(Number(to)); card.querySelector(`[data-to="${to}"]:not(:disabled)`)?.focus({ preventScroll: true }) }
  }
  // 挡住东西时，按住标题栏拖开。
  card.onpointerdown = (e) => {
    if (!e.target.closest('.bar') || e.target.closest('button')) return
    const box = card.getBoundingClientRect(), dx = e.clientX - box.left, dy = e.clientY - box.top
    const move = (m) => {
      card.style.right = 'auto'
      card.style.left = Math.min(innerWidth - 80, Math.max(80 - box.width, m.clientX - dx)) + 'px'
      card.style.top = Math.min(innerHeight - 48, Math.max(0, m.clientY - dy)) + 'px'
    }
    const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop) }
    addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop)
  }
  // 翻页笔发的就是 PageUp 和 PageDown。正在打字或拖滑块时不抢按键。
  addEventListener('keydown', (e) => {
    if (!open || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.target.closest?.('input,textarea,select,[contenteditable],[role="slider"]')) return
    const by = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key]
    // 翻页笔多按了一下后退，不离开当前页面，免得登录和正在演的事件没了。
    if (by) { e.preventDefault(); if (by > 0 || (at && here(steps[at - 1]))) go(by) }
    else if (e.key === 'Escape' && !document.querySelector('dialog[open],.mask,[aria-modal="true"]')) show(false)
  })
  const start = () => { document.body.append(host); draw(); setInterval(() => { place(); track() }, 200); addEventListener('scroll', track, { passive: true, capture: true }) }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start)
})()
