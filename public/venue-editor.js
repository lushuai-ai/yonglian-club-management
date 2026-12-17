const states=['可约','已满','未开放','不可约']
const sequence=(n,fn)=>Array.from({length:n},(_,i)=>fn(i+1))
const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const templates={
  '羽毛球':[['南区','北区'].flatMap(side=>sequence(4,n=>side+n+'号')),360,1200,60],
  '篮球':[['南','北'].flatMap(side=>sequence(6,n=>side+(n===1?'半场':'-'+n))),480,1200,60],
  '桌球':[sequence(6,n=>'桌球'+n),480,1200,60],
  '乒乓球':[sequence(5,n=>'乒乓球'+n),360,1200,60],
  '射击':[sequence(10,n=>'射击'+n),540,1230,30],
  '健身房':[['健身房'],360,1200,60]
}

// Templates contain coordinates only. A previous reading is not a fresh observation.
export async function editVenue(ctx,data,sport){
  if(ctx.role!=='M004')return ctx.toast('仅场馆管理员可核对和更新场次')
  const {esc,act}=ctx
  const {date,now}=data
  const cells=new Map()
  const key=r=>JSON.stringify([r.court,r.start,r.end])
  const previous=data.records.filter(r=>r.sport===sport)
  const [courts,first,last,step]=templates[sport]||[[]]
  for(let i=first;i<=last;i+=step){
    for(const court of courts){
      const r={court,start:clock(i),end:clock(i+step)}
      cells.set(key(r),r)
    }
  }
  for(const {court,start,end,status,remaining,price} of previous){
    const row={court,start,end}
    cells.set(key(row),{...row,old:{status,remaining,price}})
  }
  const dialog=document.createElement('dialog')
  dialog.className='ve-editor'
  dialog.setAttribute('aria-label','小程序场次核对')
  const $=sel=>dialog.querySelector(sel)
  let mode='',result=null,saving=false,list=[],pendingEdit=false
  const input=(name,label,props='')=>'<label>'+label+'<input name="'+name+'" '+props+'></label>'
  dialog.innerHTML=`<header><div><h2>${esc(sport)} · 场次核对</h2><small>永联文体馆　${esc(date)}　北京时间</small></div>
    <button data-close aria-label="关闭">×</button></header>
    <section class="ve-tools">
      <div class="ve-line">
        ${[...states,'撤销核对','详情'].map((s,i)=>`<button data-mode="${s}" data-status="${i}" aria-pressed="${mode===s}">${s}</button>`).join('')}
        ${previous.length?'<button data-review>复核全部旧记录</button>':''}
      </div>
      <p>对照小程序选择状态后点格子，点击时间或场地可批量标记。灰色为未核对，点「详情」可填余量和价格。</p>
      <details ${!cells.size?'open':''}><summary>增补或修改单场</summary>
        <form class="ve-line">
          ${input('court',sport==='课程'?'课程 / 场地':'场地','maxlength="80" required list="ve-courts"')}
          <datalist id="ve-courts"></datalist>
          ${input('start','开始','type="time" required')}${input('end','结束','type="time" required')}
          <label>状态<select name="status" required><option value="">请选择</option>${states.map(s=>'<option>'+s+'</option>').join('')}</select></label>
          ${input('remaining','余量','type="number" min="0" step="1" placeholder="未知留空"')}
          ${input('price','价格','maxlength="40" placeholder="按原文填写"')}
          <button class="ve-save">记入表格</button><button type="reset" data-clear>清空输入</button>
        </form>
      </details>
    </section>
    <div class="ve-grid"></div>
    <footer>
      <div class="ve-line">${input('checkedAt','核对时间（北京）','type="datetime-local" required step="1" value="'+esc(now.replace(' ','T'))+'"')}
      <div class="ve-count"></div></div>
      <div class="ve-warning" role="alert"></div>
      <div class="ve-line">
        <label class="ve-confirm"><input type="checkbox" name="verified"> 我已对照小程序核实所选场次，确认整批替换当日此项目记录</label>
        <button data-save class="ve-save" disabled>保存核对结果</button>
      </div>
    </footer>`
  const grid=$('.ve-grid'),form=$('form'),verified=$('[name=verified]'),save=$('[data-save]')
  const field=name=>form.elements.namedItem(name)
  const warn=msg=>$('.ve-warning').textContent=msg
  function count(){
    const selected=list.filter(c=>c.mark).length
    const lost=list.filter(c=>c.old&&!c.mark).length
    $('.ve-count').textContent='已核对 '+selected+' / '+list.length+' 场'+(lost?' · 保存后移除 '+lost+' 条未复核旧记录':'')
    save.disabled=saving||pendingEdit||!selected||!verified.checked||!$('[name=checkedAt]').value
  }
  function change(){
    verified.checked=false
    warn('')
    count()
  }
  function paint(){
    list=Array.from(cells.values())
    const places=[...new Set(list.map(r=>r.court))]
    const times=[...new Set(list.map(r=>r.start+'–'+r.end))].sort()
    const positions=new Map(list.map((r,i)=>[key(r),i]))
    $('#ve-courts').innerHTML=places.map(v=>'<option value="'+esc(v)+'"></option>').join('')
    if(!list.length){grid.innerHTML='<p>请按小程序显示的实际场次录入。尚未核对任何场次。</p>';change();return}
    const head=places.map((place,i)=>`<th><button data-col="${i}">${esc(place)}</button></th>`).join('')
    const rows=times.map((range,j)=>{
      const [start,end]=range.split('–')
      const buttons=places.map(court=>{
        const i=positions.get(key({court,start,end}))
        if(i==null)return '<td></td>'
        const cell=list[i],v=cell.mark||cell.old
        const status=cell.mark?states.indexOf(v.status):-1
        const title=esc(court)+' '+range
        const label=v?(cell.mark?'':'原 ')+v.status:'—'
        const info=v?[v.remaining==null?'':'余 '+v.remaining,v.price].filter(Boolean).join(' · '):''
        return `<td><button data-cell="${i}" data-status="${status}" aria-label="${title} ${label}" title="${title} ${esc(info)}">${label}${info?'<small>'+esc(info)+'</small>':''}</button></td>`
      }).join('')
      return `<tr><th><button data-row="${j}">${range}</button></th>${buttons}</tr>`
    }).join('')
    grid.innerHTML=`<table><thead><tr><th><button data-all>全表</button></th>${head}</tr></thead><tbody>${rows}</tbody></table>`
    change()
  }
  function edit(c){
    const values={...c,...(c.mark||c.old)}
    for(const k of ['court','start','end','status','remaining','price'])field(k).value=values[k]??''
    $('details').open=true
    field('remaining').focus()
  }
  function mark(items){
    if(pendingEdit)return warn('请先将单场信息记入表格，或清空输入')
    if(!mode)return warn('请先在上方选择核对状态或「详情」')
    if(mode==='详情'){
      if(items.length!==1)return warn('请选择一个具体场次编辑详情')
      return edit(items[0])
    }
    for(const c of items){
      if(mode==='撤销核对')delete c.mark
      else if(c.mark?.status!==mode)c.mark={status:mode,price:'',remaining:null}
    }
    paint()
  }
  form.oninput=()=>{
    pendingEdit=true
    change()
    warn('单场修改尚未记入表格')
  }
  form.onreset=()=>{pendingEdit=false;change()}
  form.onsubmit=e=>{
    e.preventDefault()
    if(saving)return
    const {court,start,end,status,price,remaining}=Object.fromEntries(new FormData(form))
    const n=remaining===''?null:Number(remaining)
    if(!court.trim()||start>=end)return warn('请填写场地名称，结束时间应晚于开始时间')
    if(status==='可约'&&n===0||status==='已满'&&n>0)return warn('请检查余量和状态是否一致')
    const row={court:court.trim(),start,end}
    const id=key(row)
    cells.set(id,{...cells.get(id),...row,mark:{status,price:price.trim(),remaining:n}})
    paint()
    const button=$('[data-cell="'+list.indexOf(cells.get(id))+'"]')
    button.scrollIntoView({block:'nearest',inline:'nearest'})
    form.reset()
  }
  verified.onchange=count
  $('[name=checkedAt]').oninput=change
  dialog.onclick=async e=>{
    const b=e.target.closest('button')
    if(!b||saving)return
    const d=b.dataset
    if('close'in d)return dialog.close()
    if(d.mode){
      mode=d.mode
      dialog.querySelectorAll('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',el===b))
      warn('')
    }
    if('review'in d){
      if(pendingEdit)return warn('请先将单场信息记入表格，或清空输入')
      for(const c of list)if(c.old&&!c.mark)c.mark={...c.old}
      paint()
    }
    if('cell'in d)return mark([list[d.cell]])
    if('all'in d)return mark(list)
    if('row'in d||'col'in d){
      const selection='row'in d?b.closest('tr').querySelectorAll('[data-cell]'):
        grid.querySelectorAll('tbody tr td:nth-child('+(Number(d.col)+2)+') [data-cell]')
      return mark(Array.from(selection,el=>list[el.dataset.cell]))
    }
    if('save'in d&&verified.checked&&!save.disabled){
      const rows=list.filter(c=>c.mark).map(({court,start,end,mark})=>({court,start,end,...mark}))
      saving=true
      save.disabled=true
      dialog.inert=true
      try{
        result=await act('venue.update',{date,sport,rows,checkedAt:$('[name=checkedAt]').value.replace('T',' ')})
        dialog.close()
      }catch(err){warn(err.message)}
      finally{dialog.inert=false;saving=false;count()}
    }
  }
  dialog.oncancel=e=>{if(saving)e.preventDefault()}
  paint()
  document.body.append(dialog)
  dialog.showModal()
  return new Promise(resolve=>dialog.onclose=()=>{dialog.remove();resolve(result)})
}
