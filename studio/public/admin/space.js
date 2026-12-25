const groups = {
  moment: ['片刻','body mood weather tags link'], now: ['近况','title body study work game music'],
  photo: ['相册','title taken location tags camera body'], images: ['图片库',''],
  friend: ['友链','title link avatar body'], project: ['项目','title link cover tags body'],
  change: ['日志','title body link'], site: ['外观','title subtitle avatar background intro notice accent menu social effects holidays']
}
const labels = {title:'名称',body:'正文 / 故事',mood:'心情',weather:'天气',tags:'话题（逗号分隔）',link:'链接',taken:'拍摄日期',location:'地点（可选，避免透露住址）',camera:'相机 · 焦距 · 光圈 · 快门 · ISO',study:'在学',work:'在做',game:'在玩',music:'在听',avatar:'头像链接',cover:'封面链接',background:'首页背景链接',subtitle:'副标题',intro:'个人简介',notice:'公告',accent:'强调色（如 #3266a8）',menu:'导航顺序（中文名用逗号分隔）',social:'社交链接（每行：名称 空格 HTTPS 地址）',effects:'背景动效',holidays:'节日装饰'}
const presets = ['在线摸鱼','正在写代码','沉迷学习','游戏中','暂时潜水','已经睡啦','出门旅行']
const node = (tag,text='',cls='') => Object.assign(document.createElement(tag),{textContent:text,className:cls})
const stamp = ms => new Date(ms+28800000).toISOString().slice(0,16)
export function setupSpace({api,run,toast,compress}) {
  const root = document.getElementById('items')
  let kind = 'moment', dirty = false
  const leave = () => !dirty || confirm('尚未保存空间内容，确定离开？')
  window.addEventListener('beforeunload', e => { if (dirty && root.querySelector('.space-editor')?.getClientRects().length) { e.preventDefault(); e.returnValue = true } })
  function button(title,action,cls) {
    const b = node('button',title,cls)
    b.type = 'button'; b.onclick = () => run(action)
    return b
  }
  function form(item={},application) {
    const panel = node('form','','paper space-editor'), fields = {}
    const single = ['now','site'].includes(kind)
    const values = {...item,images:[...(item.images || [])]}
    const field = (key,title,type='text',options) => {
      const label = node('label',title), input = node(options?'select':type==='textarea'?'textarea':'input')
      if (options) for (const [value,name] of options) input.add(new Option(name,value))
      else if (type==='textarea') input.rows=4
      else input.type=type
      input.value = item[key] ?? ''
      input.maxLength = ['body','social'].includes(key)?2000:type==='url'?1024:200
      label.append(input); panel.append(label); fields[key]=input
      return input
    }
    panel.append(node('strong',(item.version?'编辑':'新建')+' · '+groups[kind][0]))
    for (const key of groups[kind][1].split(' ')) {
      const type = ['body','social','notice','intro'].includes(key)?'textarea':key==='taken'?'date':['link','avatar','cover','background'].includes(key)?'url':'text'
      const control = field(key, key==='title'&&kind==='now'?'当前状态':labels[key],type,['effects','holidays'].includes(key)?[['','默认开启'],['off','关闭']]:null)
      if (key==='title' && kind==='now') {
        const list = node('datalist'); list.id='status-presets'
        for (const name of presets) list.append(new Option(name,name))
        control.setAttribute('list',list.id); panel.append(list)
      }
      if (key==='menu') control.placeholder='首页，文章，生活，项目，友链，关于'
      if (type==='url') control.placeholder='https://…'
    }
    if (['moment','photo'].includes(kind)) {
      const photos=node('div','','space-grid'), picker=node('input')
      picker.type='file';picker.accept='image/jpeg,image/webp,image/png';picker.multiple=kind==='moment'
      function render() {
        photos.replaceChildren(...values.images.map((src,i)=>{
          const img=node('img');img.src=src;img.alt='移除第 '+(i+1)+' 张'
          const b=button('',()=>{ values.images.splice(i,1);delete values.thumb;dirty=true;render() })
          b.append(img,'移除');return b
        }))
      }
      picker.onchange=()=>run(async()=>{
        const files=[...picker.files];picker.value=''
        if (values.images.length+files.length>(kind==='moment'?9:1)) return toast('片刻最多 9 张，相册每条 1 张')
        if (!files.length || !confirm('图片将重编码并移除原始元数据。即使内容仅自己可见，持有图片链接仍能访问。确认上传？')) return
        for (const file of files) {
          const image=await api('images','POST',await compress(file))
          values.images.push(image.url);dirty=true;render()
          if (kind==='photo') values.thumb=(await api('images','POST',await compress(file,480))).url
        }
      })
      panel.append(node('small','上传后链接公开，不上传私密图片。照片参数请自愿填写。'),picker,photos);render()
    }
    const visibility=field('visibility','可见范围','text',[['private','仅自己可见'],['public','公开（可定时）']])
    visibility.value=item.visible?'public':'private'
    const time=field('time','发布时间 · 北京时间（留空立即发布）','datetime-local')
    if (item.publishAt && (!single || item.publishAt>Date.now())) time.value=stamp(item.publishAt)
    panel.oninput=()=>{ dirty=true }
    const actions=node('div','','row')
    const save=node('button','保存'+groups[kind][0],'primary');save.type='submit';actions.append(save)
    if (!single && item.version) actions.append(button('取消编辑',()=>{ if (leave()) return show() }))
    panel.append(actions)
    panel.onsubmit=e=>{
      e.preventDefault()
      run(async()=>{
        for (const key of groups[kind][1].split(' ')) values[key]=fields[key].value
        values.version=item.version||0;values.kind=kind;values.visible=visibility.value==='public'
        values.publishAt=time.value ? (time.value===stamp(item.publishAt||0)?item.publishAt:Date.parse(time.value+':00+08:00')) : Date.now()
        if (values.visible && !confirm(`确认公开${groups[kind][0]}？${values.publishAt>Date.now()?'将在指定时间可见。':''}`)) return
        await api('space','PUT',values)
        dirty=false;toast('已保存')
        if (application && values.visible) {
          try { await api('comments/'+application.id,'PATCH',{status:'spam'}) } catch { toast('已保存友链，原申请需手动归档') }
        }
        await show()
      })
    }
    return panel
  }
  async function show(application) {
    dirty=false
    const tabs=node('div','','row space-tabs'), list=node('div','','space-list')
    for (const [key,[title]] of Object.entries(groups)) {
      const tab=button(title,()=>{ if (leave()) {kind=key;return show()} })
      tab.setAttribute('aria-pressed',kind===key);tabs.append(tab)
    }
    root.replaceChildren(tabs,list)
    if (kind==='images') {
      const {items}=await api('images')
      list.append(node('p',`D1 图片 · ${items.length} 张 · ${(items.reduce((n,x)=>n+x.size,0)/1048576).toFixed(1)} / 100 MiB`))
      const grid=node('div','','space-grid'); list.append(grid)
      for (const image of items) {
        const img=node('img');img.src=image.url;img.loading='lazy';img.alt='已上传图片'
        const b=button('',async()=>{await navigator.clipboard.writeText(image.url);toast('已复制图片链接')})
        b.append(img,`复制 · ${Math.ceil(image.size/1024)} KiB`);grid.append(b)
      }
      return
    }
    if (application) {
      const [link,avatar]=application.body.match(/https:\/\/[^\s]+/g)||[]
      list.append(form({link,avatar,title:application.name,body:application.body.split('\n').find(l=>!l.includes('https:'))?.replace(/^描述[:：]/,'')},application))
      dirty=true;return
    }
    async function page(offset) {
      let data
      try { data=await api(`space?kind=${kind}&offset=${offset}`) }
      catch(error) { list.append(node('p','空间暂不可用，请确认服务连接及 0011 迁移。'));throw error }
      const single=['site','now'].includes(kind)
      if (!offset) list.append(form(single?data.items[0]:undefined))
      if (single) return
      for (const item of data.items) {
        const card=node('div','','paper')
        card.append(node('small',`${!item.visible?'私密':item.publishAt>Date.now()?'定时':'公开'} · ${stamp(item.publishAt).replace('T',' ')}`),node('p',(item.title||item.body||item.link||'图片').slice(0,120)),button('编辑',()=>{
          if(!leave()) return
          dirty=false;list.firstChild.replaceWith(form(item));tabs.scrollIntoView({block:'start'})
        }))
        list.append(card)
      }
      if (data.next) {
        const more=button('加载更多',async()=>{await page(data.next);more.remove()});list.append(more)
      }
    }
    await page(0)
  }
  return {leave,show,application(item){kind='friend';return show(item)}}
}
