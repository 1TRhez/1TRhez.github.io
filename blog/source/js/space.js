;(() => {
  const api = document.currentScript?.dataset.api
  const $ = selector => document.querySelector(selector)
  const el = (tag,text='',className='') => Object.assign(document.createElement(tag),{textContent:text,className})
  const link = (label,href) => Object.assign(el('a',label),{href,rel:'noopener noreferrer'})
  const translations = new Map()
  function bilingual(node,zh,en) {
    translations.set(node,[zh,en]); node.textContent=document.documentElement.lang==='en'?en:zh
    return node
  }
  new MutationObserver(()=>{
    for(const [node,text] of translations) {
      if (!node.isConnected) translations.delete(node)
      else node.textContent=text[+(document.documentElement.lang==='en')]
    }
  }).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  const date = ms => new Date(ms+28800000).toISOString().slice(0,16).replace('T',' ')
  const image = (src,alt) => Object.assign(el('img'),{src,alt,loading:'lazy',referrerPolicy:'no-referrer'})
  const action = (zh,en,fn) => Object.assign(bilingual(el('button','','orbit-action'),zh,en),{onclick:fn,type:'button'})
  const nav=el('nav','','orbit-dock')
  nav.setAttribute('aria-label','快捷导航')
  for (const [zh,en,path] of [['首页','Home','/'],['专栏','Series','/series/'],['片刻','Moments','/moments/']]) nav.append(bilingual(link('',path),zh,en))
  nav.append(action('书架','Shelf',()=>window.dispatchEvent(new Event('orbit:library'))))
  if ($('#post')) nav.append(action('目录','Contents',()=>window.dispatchEvent(new Event('orbit:toc'))))
  else nav.append(bilingual(link('','/about/'),'关于','About'))
  document.body.append(nav)
  let last=scrollY
  window.addEventListener('scroll',()=>{
    if (Math.abs(scrollY-last)<12) return
    nav.classList.toggle('away',scrollY>last && scrollY>80);last=scrollY
  },{passive:true})
  const moments=$('#orbit-moments'), gallery=$('#orbit-gallery'), changes=$('#orbit-changes')
  if (!api) {
    for (const page of [moments,gallery]) if(page) bilingual(page,'此构建未启用空间服务。','Space is offline.')
    return
  }
  async function get(query,body) {
    const url=new URL('/api/space',api);url.search=new URLSearchParams(query)
    const res=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(12000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
    if(!res.ok) throw new Error('Space unavailable')
    return res.json()
  }
  function like(parent,path) {
    let liked=false
    const button=action('喜欢','Like',()=>sync(true))
    async function sync(write) {
      button.disabled=true
      try {
        const result=await get({like:1,path},write?{path,liked:!liked}:null)
        liked=result.liked
        button.setAttribute('aria-pressed',String(liked))
        const title=(liked?'♥ ':'♡ ')+result.total
        bilingual(button,title+' 喜欢',title+' likes')
      } catch { bilingual(button,'重试读取喜欢','Retry likes'); button.onclick=()=>{button.onclick=()=>sync(true);sync(false)} }
      finally { button.disabled=false }
    }
    parent.append(button);sync(false)
  }
  const article=$('#post #article-container')
  if (article) {
    const bar=el('div','','orbit-bar');article.after(bar);like(bar,location.pathname)
  }
  function lightbox(items,index) {
    const dialog=el('dialog','','orbit-light'), img=el('img'), caption=el('div'), tools=el('div','','orbit-bar')
    function show(delta) {
      index=(index+delta+items.length)%items.length
      const item=items[index]
      img.alt=item.title||item.body||'';img.src=item.images[0]
      caption.textContent=[item.title,item.body,item.taken,item.location,item.camera,`${index+1} / ${items.length}`].filter(Boolean).join('  ·  ')
    }
    tools.append(action('← 上一张','← Previous',()=>show(-1)),action('关闭','Close',()=>dialog.close()),action('下一张 →','Next →',()=>show(1)))
    let start
    dialog.ontouchstart=e=>{start=e.touches[0].clientX}
    dialog.ontouchend=e=>{const delta=e.changedTouches[0].clientX-start;if(Math.abs(delta)>55) show(delta<0?1:-1)}
    dialog.onkeydown=e=>{if (e.key==='ArrowLeft') show(-1);if(e.key==='ArrowRight')show(1)}
    dialog.onclose=()=>dialog.remove()
    dialog.append(img,caption,tools);document.body.append(dialog);show(0);dialog.showModal()
  }
  function thumbnail(items,i) {
    const item=items[i],b=el('button','','orbit-thumb')
    b.type='button';b.onclick=()=>lightbox(items,i)
    b.setAttribute('aria-label',item.title||item.body||`Photo ${i+1}`)
    b.append(image(item.thumb||item.images[0],item.title||''))
    if(item.title)b.append(el('span',item.title))
    return b
  }
  const selected=new URLSearchParams(location.search).get('id')
  function card(item) {
    const card=el('section','','orbit-card'), bar=el('div','','orbit-bar')
    const {kind}=item
    if (item.avatar||item.cover) card.append(image(item.avatar||item.cover,item.title))
    if (kind==='moment') card.append(el('small',[date(item.publishAt),item.mood,item.weather].filter(Boolean).join(' · ')))
    if(item.title)card.append(el('strong',item.title))
    if(item.body)card.append(el('p',item.body))
    if (item.images?.length) {
      const grid=el('div','','orbit-grid'), images=item.images.map(src=>({images:[src]}))
      grid.append(...images.map((_,i)=>thumbnail(images,i)));card.append(grid)
    }
    if(item.tags)card.append(el('small',item.tags.split(/[,，]/).map(t=>'#'+t.trim()).join('  ')))
    if(item.link)bar.append(link(new URL(item.link).hostname+' ↗',item.link))
    if(kind==='moment') {
      like(bar,'/moments/'+item.id+'/')
      bar.append(selected?bilingual(link('','/moments/'),'全部片刻','All moments'):bilingual(link('','/moments/?id='+item.id+'#orbit-moments'),'留言 →','Discuss →'))
    }
    card.append(bar);return card
  }
  function collection(host,kind) {
    if(!host)return
    const list=el('div','','orbit-list'), more=action('加载更多','Load more',load), all=[]
    let offset=0,month=''
    const filter=el('input','','orbit-filter')
    if(kind==='photo') {
      filter.type='search';filter.placeholder='年份 / 月份 / 地点 / 主题 · Filter';filter.setAttribute('aria-label',filter.placeholder)
      filter.oninput=()=>{
        const items=all.filter(x=>[x.taken||date(x.publishAt),x.location,x.tags,x.title,x.body].join(' ').toLowerCase().includes(filter.value.trim().toLowerCase()))
        list.replaceChildren(...items.map((_,i)=>thumbnail(items,i)))
        if(!items.length)list.append(bilingual(el('p'),'当前已加载照片中没有匹配结果。','No matches in loaded photos.'))
      }
      list.classList.add('orbit-gallery');host.append(filter)
    }
    host.append(list,more)
    async function load() {
      more.disabled=true
      try {
        const query={kind,offset}
        if(selected && kind==='moment')query.id=selected
        const {items,next}=await get(query)
        all.push(...items)
        if(kind==='photo')filter.oninput()
        else for(const item of items) {
          if(kind==='moment' && month!==date(item.publishAt).slice(0,7)) {
            month=date(item.publishAt).slice(0,7);list.append(el('h3',month.replace('-',' · ')))
          }
          list.append(card(item))
        }
        if(!all.length && ['photo','moment'].includes(kind)) {
          list.replaceChildren(bilingual(el('p','','orbit-empty'),selected?'这条片刻暂不可见。':kind==='photo'?'相册还在等第一束光。':'第一条片刻还在路上。','Nothing to show yet.'))
        }
        offset=next;more.hidden=next==null
        bilingual(more,'加载更多','Load more')
      } catch { bilingual(more,'暂时无法读取，点击重试','Unavailable · Retry') }
      finally { more.disabled=false }
    }
    load()
  }
  collection(moments,'moment');collection(gallery,'photo')
  function project(item) {
    const tile=el('div','','proj-card'),cover=link('',item.link),body=el('div','','proj-body')
    cover.className='proj-cover'
    cover.append(item.cover?image(item.cover,item.title):el('div',item.title.slice(0,1),'proj-mark'))
    const name=el('h3','','proj-name');name.append(link(item.title,item.link));body.append(name)
    if(item.subtitle)body.append(el('p',item.subtitle,'proj-sub'))
    if(item.body)body.append(el('p',item.body,'proj-desc'))
    const tags=el('div','','proj-tags'),buttons=el('div','','proj-actions')
    for(const tag of (item.tags||'').split(/[,，]/).filter(Boolean))tags.append(el('span',tag.trim(),'proj-tag'))
    for(const [key,label] of [['download','下载'],['repo','源码仓库'],['detail','详细介绍'],['link','进入介绍页']]) {
      if(!item[key] || key==='link' && buttons.childElementCount)continue
      const btn=link(label,item[key]);btn.className='proj-btn'+(key==='download'?' is-primary':'');btn.target='_blank';buttons.append(btn)
    }
    body.append(tags,buttons);tile.append(cover,body);return tile
  }
  function friend(item) {
    const tile=el('div','','flink-list-item'),a=link('',item.link),icon=el('div','','flink-item-icon')
    a.title=item.title;a.target='_blank'
    const avatar=image(item.avatar||'/moon.ico',item.title);avatar.className='no-lightbox';icon.append(avatar)
    a.append(icon,el('div',item.title,'flink-item-name'),el('div',item.body,'flink-item-desc'));tile.append(a);return tile
  }
  async function managed(host,kind,render) {
    if(!host)return
    const more=action('加载更多','Load more',load)
    let offset=0
    const view=location.hash
    async function load(){
      more.disabled=true
      try {
        const [data,draw]=await Promise.all([get({kind,offset,archive:1}),render||import('/js/changelog.js').then(m=>m.renderChange)])
        const nodes=data.items.map(draw)
        if(!offset) host.replaceChildren()
        host.append(...nodes)
        offset=data.next;more.hidden=offset==null
        if(!host.children.length)host.append(bilingual(el('p'),'暂时没有公开记录。','No public entries yet.'))
        bilingual(more,'加载更多','Load more')
        if(kind==='change' && /^#v[\d-]+$/.test(view) && location.hash===view) {
          const target=document.getElementById(view.slice(1))
          if(target)target.scrollIntoView()
          else if(offset!=null)return await load()
        }
      } catch { more.hidden=false;bilingual(more,'加载失败，点击重试','Unavailable · Retry') }
      finally {more.disabled=false}
    }
    more.hidden=true;host.after(more);load()
  }
  managed(changes?.nextElementSibling,'change')
  managed($('.flink-list'),'friend',friend)
  managed($('.proj-grid'),'project',project)
  function latest(kind,callback) { get({kind,latest:1}).then(({items})=>{if(items.length)callback(items[0])}).catch(()=>{}) }
  const profile=$('.card-info')
  if(profile && $('#recent-posts'))latest('moment',item=>{
    const recent=link('','/moments/?id='+item.id);recent.className='card-widget orbit-latest'
    recent.append(bilingual(el('strong'),'最近的片刻 ↗','Latest moment ↗'),el('p',(item.body||item.mood||date(item.publishAt)).slice(0,100)))
    profile.after(recent)
  })
  latest('site',site=>{
    const text=(selector,value)=>{if(value)document.querySelectorAll(selector).forEach(n=>{n.textContent=value})}
    text('#site-name,#site-title',site.title);text('.author-info-description',site.intro);text('.announcement_content',site.notice)
    if(site.subtitle && $('#subtitle'))$('#subtitle').replaceWith(el('span',site.subtitle))
    if(site.avatar)document.querySelectorAll('.avatar-img img,img.avatar-img').forEach(img=>{img.src=site.avatar})
    if(site.background && $('#page-header.full_page'))$('#page-header').style.backgroundImage=`url("${site.background}")`
    if(site.accent)document.documentElement.style.setProperty('--theme-color',site.accent)
    if(site.holidays==='off')document.documentElement.classList.add('orbit-no-holidays')
    if(site.effects==='off')document.documentElement.classList.add('orbit-still')
    if(site.social && $('.card-info-social-icons')) {
      const socials=$('.card-info-social-icons');socials.replaceChildren()
      for(const line of site.social.split('\n')) {
        const i=line.indexOf(' ');if(i>0)socials.append(link(line.slice(0,i),line.slice(i+1).trim()))
      }
    }
    if(site.menu)for(const menu of document.querySelectorAll('.menus_items')) {
      const labels=site.menu.split(/[,，]/).map(t=>t.trim()), names={Home:'首页',Posts:'文章',Life:'生活',Projects:'项目',Friends:'友链',About:'关于'}
      const score=n=>{const title=n.querySelector('.site-page span')?.textContent.trim();const i=labels.indexOf(names[title]||title);return i<0?999:i}
      menu.append(...[...menu.children].sort((a,b)=>score(a)-score(b)))
    }
  })
})()
