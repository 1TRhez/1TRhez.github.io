const el = (tag,text='',className='') => Object.assign(document.createElement(tag),{textContent:text,className})
const stamp = ms => new Date(ms+28800000).toISOString().slice(0,16).replace('T',' ')
const preview = item => Object.assign(el('img'),{src:item.url,alt:item.name || '图片预览',loading:'lazy'})

export async function showLibrary({api,run,toast,compress,list,setDirty=()=>{}}) {
  let trash = false, query = '', offset = 0
  const button = (text,action,cls) => Object.assign(el('button',text,cls),{type:'button',onclick:()=>run(action)})
  const copy = url => button('复制链接',async()=>{
    try { await navigator.clipboard.writeText(url);toast('已复制图片链接') }
    catch { window.prompt('请手动复制图片链接',url) }
  })
  function edit(item) {
    const panel = el('form','','paper space-editor'), actions = el('div','','row')
    const field = (label,control) => {
      const wrap = el('label',label);wrap.append(control);panel.append(wrap);return control
    }
    panel.append(el('strong',item?'编辑图片信息':'上传图片'))
    if (item) {
      const box = el('div','','library-grid');box.append(preview(item));panel.append(box)
    }
    const name = field('图片名称',Object.assign(el('input'),{maxLength:100,value:item?.name || ''}))
    const note = field('私人备注',Object.assign(el('textarea'),{rows:3,maxLength:500,value:item?.note || ''}))
    const file = field(item?'换图另存为新图片（可选）':'选择图片',Object.assign(el('input'),{
      type:'file',accept:'image/jpeg,image/webp,image/png',required:!item
    }))
    panel.append(el('small','名称和备注仅后台可见。图片上传后链接公开，换图将生成新链接，原图与已有文章不会改变。'))
    const save = el('button',item?'保存信息':'上传并保存','primary');save.type='submit'
    let changed = false, uploaded
    panel.oninput = () => { changed=true;setDirty(true) }
    file.onchange = () => { save.textContent = file.files.length ? '上传并保存' : '保存信息' }
    actions.append(save,button('取消',async()=>{
      if (changed && !confirm('放弃未保存的图片信息？')) return
      await load(offset)
    }))
    panel.append(actions)
    panel.onsubmit = e => {
      e.preventDefault()
      run(async()=>{
        if (file.files.length && !uploaded) {
          if (!confirm('图片将重编码后公开上传。持有链接即可访问，确认继续？')) return
          const {url} = await api('images','POST',await compress(file.files[0]))
          uploaded = {id:new URL(url).pathname.split('/').pop(),version:0,url}
          file.disabled=true;save.textContent='保存信息'
          panel.insertBefore(el('small','图片已上传，若保存失败只需重试保存信息。'),actions)
        }
        const {id,version} = uploaded || item
        await api('library','PUT',{id,version,name:name.value,note:note.value,removed:false})
        changed=false;setDirty(false);save.disabled=true
        toast(uploaded?'已上传新图片，原链接不变':'已保存图片信息')
        if (uploaded) { query='';offset=0 }
        await load(offset)
      })
    }
    list.replaceChildren(panel);list.scrollIntoView?.({block:'start'})
  }
  async function toggle(item) {
    if (!trash && !confirm('从图片库移除？可在「已移除」中恢复。公开链接继续有效，不会释放容量。')) return
    const {id,version,name,note} = item
    await api('library','PUT',{id,version,name,note,removed:!trash})
    toast(trash?'已恢复到图片库':'已移除，原链接仍可访问')
    await load(offset)
  }
  async function load(start,removed=trash,q=query) {
    const params = new URLSearchParams({removed:+removed,q,offset:start})
    const {items,count,removedCount,bytes,next,previous} = await api('library?'+params)
    if (!items.length && start) return load(0,removed,q)
    offset=start;trash=removed;query=q;setDirty(false)
    const tabs = el('div','','row space-tabs')
    for (const [flag,title] of [[false,`图片库 · ${count}`],[true,`已移除 · ${removedCount}`]]) {
      const tab=button(title,()=>load(0,flag,''));tab.setAttribute('aria-pressed',flag===trash);tabs.append(tab)
    }
    if (!trash) tabs.append(button('上传图片',()=>edit(),'primary'))
    const search=el('form','','row'), input=Object.assign(el('input'),{type:'search',maxLength:120,value:q,placeholder:'名称、备注或文件名'})
    input.setAttribute('aria-label','搜索图片');search.append(input,el('button','搜索'))
    search.onsubmit=e=>{ e.preventDefault();run(()=>load(0,trash,input.value.trim())) }
    const grid=el('div','','library-grid')
    for (const item of items) {
      const card=el('article','','paper'), actions=el('div','','row')
      const link=Object.assign(el('a'),{href:item.url,target:'_blank',rel:'noopener noreferrer'})
      link.append(preview(item))
      card.append(link,el('strong',item.name||item.id),el('p',`${stamp(item.created)} · ${Math.ceil(item.size/1024)} KiB`))
      if (item.note) card.append(el('p',item.note))
      actions.append(copy(item.url))
      if (!trash) actions.append(button('编辑',()=>edit(item)))
      actions.append(button(trash?'恢复':'从库移除',()=>toggle(item)))
      card.append(actions);grid.append(card)
    }
    if (!items.length) grid.append(el('p',q?'没有匹配的图片。':trash?'没有已移除的图片。':'图片库还是空的。'))
    const pages=el('div','','row')
    async function turn(page) {
      await load(page)
      list.scrollIntoView?.({block:'start'})
    }
    if (start) pages.append(button('上一页',()=>turn(previous)))
    if (next!=null) pages.append(button('下一页',()=>turn(next)))
    list.replaceChildren(tabs,el('small',`D1 已用 ${(bytes/1048576).toFixed(2)} / 100 MiB（含已移除图片）。移除不释放容量，公开链接持续有效。`),search,grid,pages)
  }
  await load(0)
}
