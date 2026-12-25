import {showLibrary} from './library.js'
import {renderChange} from './changelog.js'

const groups = {
  moment: ['片刻','body mood weather tags link'], now: ['近况','title body study work game music'],
  photo: ['相册','title taken location tags camera body'], images: ['图片库',''],
  friend: ['友链','title link avatar body'], project: ['项目','title subtitle link cover tags body repo download detail'],
  change: ['日志','title period body link'], site: ['外观','title subtitle avatar background intro notice accent menu social effects holidays']
}
const labels = {title:'名称',body:'正文 / 故事',mood:'心情',weather:'天气',tags:'话题（逗号分隔）',link:'链接',taken:'拍摄日期',location:'地点（可选，避免透露住址）',camera:'相机 · 焦距 · 光圈 · 快门 · ISO',study:'在学',work:'在做',game:'在玩',music:'在听',avatar:'头像链接',cover:'封面链接',background:'首页背景链接',subtitle:'副标题',intro:'个人简介',notice:'公告',accent:'强调色（如 #3266a8）',menu:'导航顺序（中文名用逗号分隔）',social:'社交链接（每行：名称 空格 HTTPS 地址）',effects:'背景动效',holidays:'节日装饰'}
Object.assign(labels, {repo:'代码仓库', download:'下载地址', detail:'详情链接', period:'时间段（可选）'})
const presets = ['在线摸鱼','正在写代码','沉迷学习','游戏中','暂时潜水','已经睡啦','出门旅行']
const node = (tag,text='',cls='') => Object.assign(document.createElement(tag),{textContent:text,className:cls})
const stamp = ms => new Date(ms+28800000).toISOString().slice(0,16)
export function setupSpace({api,run,toast,compress}) {
  const root = document.getElementById('items')
  let kind = 'moment', dirty = false, trash = false
  const leave = () => !dirty || confirm('尚未保存空间内容，确定离开？')
  window.addEventListener('beforeunload', e => { if (dirty && root.querySelector('.space-editor')?.getClientRects().length) { e.preventDefault(); e.returnValue = true } })
  function button(title,action,cls) {
    const b = node('button',title,cls)
    b.type = 'button'; b.onclick = () => run(action)
    return b
  }
  function form(item={},application) {
    const panel = node('form','','paper space-editor'), fields = {}
    const change = kind === 'change'
    const values = {...item,images:[...(item.images || [])]}
    const field = (key,title,type='text',options) => {
      const label = node('label',title), input = node(options?'select':type==='textarea'?'textarea':'input')
      if (options) for (const [value,name] of options) input.add(new Option(name,value))
      else if (type==='textarea') input.rows=4
      else input.type=type
      input.value = item[key] ?? ''
      input.name = key
      input.maxLength = change && key === 'body' ? 10000 : ['body','social'].includes(key)?2000:type==='url'?1024:200
      label.append(input); panel.append(label); fields[key]=input
      return input
    }
    panel.append(node('strong',(item.version?'编辑':'新建')+' · '+groups[kind][0]))
    for (const key of groups[kind][1].split(' ')) {
      const type = ['body','social','notice','intro'].includes(key)?'textarea':key==='taken'?'date':['link','avatar','cover','background','repo','download','detail'].includes(key)?'url':'text'
      const caption = change ? ({title:'版本号',body:'更新内容 · 每行一条，使用「小标题：说明」'})[key] : kind === 'now' && key === 'title' ? '当前状态' : ''
      const control = field(key, caption || labels[key],type,['effects','holidays'].includes(key)?[['','默认开启'],['off','关闭']]:null)
      if (change && key==='title') control.placeholder='v2.3.0'
      if (change && key==='period') control.placeholder='上午、下午、凌晨…'
      if (change && key==='body') {
        control.rows=8
        control.placeholder='新增相册：照片终于有自己的[家](/gallery/)了！\n修复：按 `Enter` 后不再跳到页面顶部。'
        panel.append(node('small','支持 **加粗**、`代码`、[文字](链接)，自动添加圆点和加粗小标题。'))
      }
      if (key==='title' && kind==='now') {
        const list = node('datalist'); list.id='status-presets'
        for (const name of presets) list.append(new Option(name,name))
        control.setAttribute('list',list.id); panel.append(list)
      }
      if (key==='menu') control.placeholder='首页，文章，生活，项目，友链，关于'
      if (type==='url') control.placeholder='https://…'
      if (['cover','avatar','background'].includes(key)) {
        const picker=node('input'), container=node('label','上传'+labels[key].replace('链接','')+'（链接公开）')
        picker.type='file'; picker.accept='image/jpeg,image/webp,image/png'
        picker.onchange=()=>run(async()=>{
          const file=picker.files[0];picker.value=''
          if (!file || !confirm('上传后图片链接公开，将替换本表单中的链接，不会删除原图。继续？')) return
          control.value=(await api('images','POST',await compress(file))).url
          dirty=true;toast('上传成功，保存后生效')
        })
        container.append(picker);panel.append(container)
      }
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
    if (item.publishAt != null) time.value=stamp(item.publishAt)
    const publishAt=()=>time.value ? (item.publishAt!=null && time.value===stamp(item.publishAt)?item.publishAt:Date.parse(time.value+':00+08:00')) : Date.now()
    function readFields() {
      const payload = {kind, version:item.version||0, visible:visibility.value==='public',publishAt:publishAt()}
      if (item.version) payload.id=item.id
      else payload.create=true
      for (const key of groups[kind][1].split(' ')) payload[key]=fields[key].value
      if (['moment','photo'].includes(kind)) payload.images=values.images
      if (values.thumb) payload.thumb=values.thumb
      return payload
    }
    const preview=node('div','','space-timeline')
    const updatePreview = () => {
      if (!change) return
      const data = readFields()
      if (!Number.isFinite(data.publishAt)) return
      const entry = renderChange(data)
      for (const a of entry.querySelectorAll('a')) a.target='_blank'
      preview.replaceChildren(entry)
    }
    if (change) {panel.append(node('small','时间线预览'),preview);updatePreview()}
    panel.oninput=()=>{ dirty=true;updatePreview() }
    const actions=node('div','','row')
    const save=node('button','保存'+groups[kind][0],'primary');save.type='submit';actions.append(save)
    actions.append(button('取消编辑',()=>{ if (leave()) return show() }))
    panel.append(actions)
    panel.onsubmit=e=>{
      e.preventDefault()
      run(async()=>{
        const payload=readFields()
        if (!Number.isFinite(payload.publishAt)) return toast('请检查发布时间')
        if (payload.visible && !confirm(`确认公开${groups[kind][0]}？${payload.publishAt>Date.now()?'将在指定时间可见。':''}`)) return
        await api('space','PUT',payload)
        dirty=false;toast('已保存')
        if (application && payload.visible) {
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
      const tab=button(title,()=>{ if (leave()) {kind=key;trash=false;return show()} })
      tab.setAttribute('aria-pressed',kind===key);tabs.append(tab)
    }
    root.replaceChildren(tabs,list)
    if (kind==='images') return showLibrary({api,run,toast,compress,list,setDirty(value){dirty=Boolean(value)}})
    if (application) {
      const [link,avatar]=application.body.match(/https:\/\/[^\s]+/g)||[]
      list.append(form({link,avatar,title:application.name,body:application.body.split('\n').find(l=>!l.includes('https:'))?.replace(/^描述[:：]/,'')},application))
      dirty=true;return
    }
    const name=groups[kind][0], change=kind==='change'
    const header=node('div','','row space-actions'), editor=node('div'), records=node('div','',change?'space-timeline':'space-records')
    function edit(item) {
      if (!leave()) return
      dirty=false
      editor.replaceChildren(form(item))
      tabs.scrollIntoView?.({block:'start'})
    }
    header.append(node('strong',name+(trash?' · 回收站':change?' · 更新时间线':' · 历史记录'),'grow'))
    if (!trash) header.append(button(change?'＋ 新增时间线':'＋ 新建'+name,()=>edit(),'primary'))
    header.append(button(trash?'返回列表':'回收站',()=>{if (leave()) {trash=!trash;return show()}}))
    list.append(header)
    if (['now','site'].includes(kind) && !trash) list.append(node('small','以已到发布时间的最新公开项为准。编辑会保留私密快照；隐藏或删除当前项后，上一条公开内容可能重新生效。','space-hint'))
    list.append(editor,records)
    async function move(item) {
      const title=(item.title || item.body || name).slice(0,60)
      if (!leave() || !confirm(trash?`将「${title}」还原为私密内容？`:`将「${title}」移入回收站？可稍后还原，关联图片不会被删除。`)) return
      await api('space',trash?'POST':'DELETE',{kind,id:item.id,version:item.version})
      toast(trash?'已还原为私密内容':'已移入回收站')
      await show()
    }
    async function page(offset) {
      let data
      try { data=await api(`space?kind=${kind}${trash?'&trash=1':''}&offset=${offset}`) }
      catch(error) { if (!offset) list.append(node('p','暂时无法读取，请刷新重试。'));throw error }
      if (!offset && !data.items.length) records.append(node('p',trash?'回收站是空的。':`暂无${name}，可点击上方按钮新增。`,'space-empty'))
      for (const item of data.items) {
        const card=node('article','','paper space-record'), copy=node('div','','grow'), actions=node('div','','row')
        const state=trash?'已删除':!item.visible?'私密':item.publishAt>Date.now()?'定时':'公开'
        copy.append(node('small',`${state} · ${stamp(item.publishAt).replace('T',' ')} · 第 ${item.version} 版`))
        if (change) {
          const entry=renderChange(item)
          entry.querySelector('strong').removeAttribute('id')
          for (const a of entry.querySelectorAll('a')) a.target='_blank'
          copy.append(entry)
        } else {
          const src = item.thumb || item.images?.[0] || item.cover || item.avatar || item.background
          if (src && src.startsWith(location.origin+'/media/')) {
            const img=node('img');img.src=src;img.alt='';img.loading='lazy';card.append(img)
          }
          const text=[item.title,item.body,item.subtitle,item.notice,item.intro,item.link,item.taken,item.location,item.study,item.work,item.game,item.music].filter(Boolean).join(' · ')
          copy.append(node('p',text.slice(0,160) || name))
        }
        if (!trash) actions.append(button('编辑',()=>edit(item)))
        actions.append(button(trash?'还原':'删除',()=>move(item),trash?'':'danger'))
        card.append(copy,actions);records.append(card)
      }
      if (data.next) {
        const more=button('加载更多',async()=>{await page(data.next);more.remove()});list.append(more)
      }
    }
    await page(0)
  }
  return {leave,show,application(item){kind='friend';trash=false;return show(item)}}
}
