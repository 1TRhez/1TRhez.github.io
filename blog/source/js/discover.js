// All indexes and the QR encoder are loaded on demand, from the blog itself.
;(() => {
  const $ = (selector, root = document) => root.querySelector(selector)
  const t = (zh, en) => document.documentElement.lang === 'en' ? en : zh
  const clean = text => (text || '').replace(/\s+/g, ' ').trim()
  const fold = text => clean(text).normalize('NFKC').toLowerCase()
  const element = (tag, text, cls) => {
    const node = document.createElement(tag)
    if (text) node.textContent = text
    if (cls) node.className = cls
    return node
  }
  const button = (text, cls) => {
    const node = element('button', text, cls)
    node.type = 'button'
    return node
  }
  const pageList = [
    ['/', '首页', 'Home'], ['/archives/', '归档', 'Archives'], ['/categories/', '分类', 'Categories'],
    ['/tags/', '标签', 'Tags'], ['/projects/', '项目', 'Projects'], ['/friends/', '友链', 'Friends'],
    ['/about/', '关于我 · 匿名问答与留言', 'About · Q&A and comments'], ['/series/', '专栏', 'Series'],
    ['/moments/', '片刻 · 碎碎念', 'Moments'], ['/gallery/', '相册', 'Gallery'],
    ['/timeline/', '时间轴', 'Timeline'], ['/changes/', '更新日志', 'Changelog']
  ]
  const types = { post: ['文章', 'Post'], tag: ['标签', 'Tag'], project: ['项目', 'Project'], page: ['页面', 'Page'] }
  const postPattern = /^\/\d{4}\/\d{2}\/\d{2}\/[^/]+\/$/
  const current = location.pathname.replace(/index\.html$/, '')
  function safePath(raw, pattern) {
    try {
      const url = new URL(raw, location.origin)
      if (url.origin === location.origin && pattern.test(url.pathname)) return url.pathname
    } catch { /* ignore malformed index entries */ }
  }
  function record(type, title, url, detail = '', aliases = '') {
    return { type, title, url, detail, name: fold(title), body: fold(`${aliases} ${detail}`) }
  }
  async function load(path) {
    const res = await fetch(path, { signal: AbortSignal.timeout(10000) })
    if (!res.ok) throw new Error('Index unavailable')
    return res.text()
  }
  function parsePosts(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    if (doc.documentElement.localName !== 'search' || $('parsererror', doc)) throw new Error('Invalid search index')
    const tags = new Set(), posts = []
    for (const entry of doc.querySelectorAll('entry')) {
      const url = safePath($('url', entry)?.textContent, postPattern)
      const title = clean($('title', entry)?.textContent)
      if (!url || !title) continue
      const names = Array.from(entry.querySelectorAll('tag, category'), node => {
        const name = clean(node.textContent)
        if (node.localName === 'tag' && name && !['.', '..'].includes(name)) tags.add(name)
        return name
      })
      posts.push(record('post', title, url, clean($('content', entry)?.textContent), names.join(' ')))
    }
    for (const name of tags) posts.push(record('tag', name, `/tags/${encodeURIComponent(name)}/`))
    return posts
  }
  function parseProjects(markup) {
    // Detached template: never execute the page's scripts or load the covers.
    const template = element('template')
    template.innerHTML = markup
    const projects = []
    for (const card of template.content.querySelectorAll('.proj-card')) {
      const link = $('.proj-name a', card)
      const url = safePath(link?.getAttribute('href'), /^\/projects\/[^/]+\/$/)
      if (!url) continue
      const detail = Array.from(card.querySelectorAll('.proj-sub, .proj-desc, .proj-tag'), n => clean(n.textContent)).join(' · ')
      projects.push(record('project', clean(link.textContent), url, detail, url))
    }
    return projects
  }
  function lazy(factory) {
    let pending
    return () => pending ||= factory().catch(error => { pending = null; throw error })
  }
  const getPosts = lazy(() => load('/search.xml').then(parsePosts))
  const api = document.currentScript?.dataset.api
  const getProjects = lazy(async () => {
    if (api) try {
      const projects = []
      let offset = 0
      do {
        const url = new URL('/api/space?kind=project&archive=1&offset='+offset, api)
        const data = JSON.parse(await load(url))
        for (const item of data.items) {
          const target = new URL(item.link)
          if (target.protocol !== 'https:') continue
          projects.push(record('project', item.title, target.href, [item.subtitle,item.body,item.tags].filter(Boolean).join(' · '), target.pathname))
        }
        offset = data.next
      } while (offset != null)
      return projects
    } catch { /* Fall back to the built-in project directory when offline. */ }
    return load('/projects/').then(parseProjects)
  })
  const modal = element('dialog', '', 'discover-modal')
  modal.id = 'discover'
  modal.setAttribute('aria-labelledby', 'discover-title')
  document.body.append(modal)
  let returnTo
  function open(title) {
    const heading = element('strong', title)
    heading.id = 'discover-title'
    const close = button('×', 'discover-close')
    close.setAttribute('aria-label', t('关闭', 'Close'))
    close.onclick = () => modal.close()
    const bar = element('header')
    bar.append(heading, close)
    modal.replaceChildren(bar)
    if (!modal.open) {
      returnTo = document.activeElement
      modal.showModal()
    }
  }
  modal.addEventListener('close', () => {
    if (modal.open) return
    modal.replaceChildren()
    returnTo?.focus({ preventScroll: true })
  })
  modal.addEventListener('keydown', event => {
    // On type=search the first Escape otherwise just clears the query.
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    modal.close()
  })
  modal.addEventListener('click', event => {
    if (event.target !== modal) return
    const rect = modal.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) modal.close()
  })

  function randomButton() {
    const btn = button(t('随机文章', 'Random post'), 'discover-action')
    btn.dataset.randomPost = ''
    btn.prepend(element('i', '', 'fas fa-shuffle'))
    return btn
  }
  async function randomPost(trigger) {
    if (trigger?.hasAttribute('aria-busy')) return
    trigger?.setAttribute('aria-busy', 'true')
    try {
      const all = (await getPosts()).filter(item => item.type === 'post')
      const others = all.filter(item => item.url !== current)
      const choices = others.length ? others : all
      if (!choices.length) throw new Error('No posts')
      location.assign(choices[Math.floor(Math.random() * choices.length)].url)
    } catch {
      open(t('暂时找不到文章', 'No posts available'))
      modal.append(element('a', t('前往文章归档 →', 'Visit the archives →'), 'discover-action'))
      modal.lastChild.href = '/archives/'
    } finally { trigger?.removeAttribute('aria-busy') }
  }

  function search(initial = '') {
    open(t('全站搜索', 'Search the site'))
    const query = element('input')
    query.type = 'search'
    query.autocomplete = 'off'
    query.maxLength = 100
    query.value = initial
    query.placeholder = t('搜索文章、项目、标签或页面…', 'Search posts, projects, tags and pages…')
    query.setAttribute('aria-label', query.placeholder)
    const row = element('div', '', 'discover-row')
    const status = element('small')
    status.setAttribute('role', 'status')
    const list = element('div', '', 'discover-results')
    row.append(status, randomButton())
    modal.append(query, row, list)
    query.focus()
    let failed = false, remaining = 2
    const data = pageList.map(([url, zh, en]) => record('page', t(zh, en), url, '', `${zh} ${en}`))
    function render() {
      const words = fold(query.value).split(' ').filter(Boolean)
      const matches = []
      for (const item of data) {
        if (!words.length && item.type !== 'page') continue
        if (!words.every(word => item.name.includes(word) || item.body.includes(word))) continue
        const score = words.reduce((n, word) => n + (item.name === word ? 4 : item.name.includes(word) ? 2 : 0), 0)
        matches.push({ item, score })
      }
      matches.sort((a, b) => b.score - a.score)
      const count = matches.length
      status.textContent = !words.length ? t('快捷入口', 'Shortcuts') : count ? t(`${count} 条结果`, `${count} results`) : t('没有匹配结果', 'No matching results')
      if (remaining) status.textContent += t(' · 加载中…', ' · Loading…')
      else if (failed) {
        const retry = button(t('部分内容加载失败，重试', 'Retry unavailable indexes'), 'discover-retry')
        retry.onclick = () => search(query.value)
        status.append(' · ', retry)
      }
      list.replaceChildren()
      let index = 0
      function append() {
        const end = Math.min(count, index + 30)
        while (index < end) {
          const { item } = matches[index++]
          const link = element('a')
          link.href = item.url
          const text = element('span', item.title)
          if (item.detail) {
            const content = fold(item.detail)
            const pos = words.map(w => content.indexOf(w)).find(i => i >= 0) || 0
            const start = Math.max(0, pos - 28)
            text.append(element('small', (start ? '…' : '') + item.detail.slice(start, start + 100) + (item.detail.length > start + 100 ? '…' : '')))
          }
          link.append(element('b', t(...types[item.type])), text)
          list.append(link)
        }
        if (index < count) {
          const more = button(t('更多结果', 'More results'), 'discover-action')
          more.onclick = () => { more.remove(); append() }
          list.append(more)
        }
      }
      append()
      list.scrollTop = 0
    }
    query.addEventListener('input', render)
    query.onkeydown = event => {
      if (event.isComposing || event.key !== 'Enter') return
      event.preventDefault()
      $('a', list)?.click()
    }
    list.onkeydown = event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      const next = event.key === 'ArrowDown' ? event.target.nextElementSibling : event.target.previousElementSibling
      ;(next || query).focus()
    }
    query.addEventListener('keydown', event => {
      if (event.isComposing || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
      event.preventDefault()
      const next = event.key === 'ArrowDown' ? list.firstElementChild : list.lastElementChild
      next?.focus()
    })
    render()
    for (const loadIndex of [getPosts, getProjects]) {
      loadIndex().then(results => data.push(...results), () => { failed = true }).finally(() => {
        remaining--
        if (query.isConnected) render()
      })
    }
  }

  const qrLoader = lazy(() => new Promise((resolve, reject) => {
    if (window.qrcode) return resolve(window.qrcode)
    const script = element('script')
    script.src = '/js/qrcode.js'
    script.onload = () => window.qrcode ? resolve(window.qrcode) : reject(new Error('QR unavailable'))
    script.onerror = reject
    document.head.append(script)
  }))
  function poster(qrcode, url, title, excerpt) {
    const canvas = element('canvas')
    canvas.width = 1080
    canvas.height = 1320
    const ctx = canvas.getContext('2d')
    const sky = ctx.createLinearGradient(0, 0, 1080, 1320)
    sky.addColorStop(0, '#10233f')
    sky.addColorStop(1, '#265779')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 1080, 1320)
    function circle(x, y, radius, color) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
      ctx.fill()
    }
    // A cratered moon and orbital marks, painted locally (no image requests).
    circle(860, 169, 94, '#e2f1f8')
    for (const [x, y, r] of [[827, 132, 25], [887, 208, 32], [912, 148, 12], [803, 194, 10]]) circle(x, y, r, '#bdd5e6')
    for (const [x, y, r] of [[631, 215, 4], [701, 120, 7], [965, 269, 6], [568, 88, 3], [991, 81, 3]]) circle(x, y, r, '#a6d8fb')
    ctx.fillStyle = '#fff'
    ctx.font = 'italic bold 64px Georgia, serif'
    ctx.fillText('1TRhez.', 78, 158)
    ctx.font = '32px sans-serif'
    ctx.fillStyle = '#bce2ff'
    ctx.fillText(current.slice(1, 11).replaceAll('/', ' · '), 80, 222)
    function wrap(text, y, lines, step, font, color) {
      ctx.font = font
      ctx.fillStyle = color
      const chars = Array.from(text)
      let pos = 0
      for (let i = 0; i < lines && pos < chars.length; i++) {
        let line = ''
        while (pos < chars.length && ctx.measureText(line + chars[pos]).width < 912) line += chars[pos++]
        if (i === lines - 1 && pos < chars.length) line = Array.from(line).slice(0, -2).join('') + '…'
        ctx.fillText(line, 80, y, 920)
        y += step
      }
      return y
    }
    const y = wrap(title, 374, 3, 94, 'bold 74px Georgia, serif', '#ffffff')
    wrap(excerpt, y + 25, 4, 60, '39px sans-serif', '#dcecf7')
    ctx.fillStyle = '#9bc8eb'
    ctx.fillRect(80, 930, 920, 2)
    ctx.font = 'bold 42px sans-serif'
    ctx.fillStyle = '#fff'
    ctx.fillText(t('扫码阅读全文', 'Scan to read'), 80, 1084)
    ctx.font = '31px sans-serif'
    ctx.fillStyle = '#d6e9fa'
    ctx.fillText(location.host, 80, 1144, 552)
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    const count = qr.getModuleCount(), cell = Math.floor(288 / (count + 8))
    const offset = Math.floor((288 - count * cell) / 2)
    ctx.fillStyle = '#fff'
    ctx.fillRect(712, 976, 288, 288)
    ctx.fillStyle = '#10233f'
    for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) {
      if (qr.isDark(y, x)) ctx.fillRect(712 + offset + x * cell, 976 + offset + y * cell, cell, cell)
    }
    return canvas.toDataURL('image/png')
  }
  async function share() {
    const url = new URL(current, location.origin).href
    const title = clean($('.post-title')?.textContent) || document.title
    const excerpt = clean($('meta[name=description]')?.content) || clean($('#article-container p')?.textContent)
    open(t('分享这篇文章', 'Share this post'))
    const preview = element('img', '', 'discover-poster')
    preview.alt = title
    preview.hidden = true
    const status = element('small', t('正在生成分享卡片…', 'Creating your card…'))
    status.setAttribute('role', 'status')
    const actions = element('div', '', 'discover-row')
    const copy = button(t('复制链接', 'Copy link'), 'discover-action')
    const field = element('input')
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(url); status.textContent = t('已复制链接', 'Link copied') }
      catch {
        field.readOnly = true
        field.value = url
        field.setAttribute('aria-label', t('文章链接', 'Post link'))
        actions.after(field)
        field.select()
      }
    }
    actions.append(copy)
    if (navigator.share) {
      const native = button(t('系统分享', 'Share'), 'discover-action')
      native.onclick = async () => {
        try { await navigator.share({ title, url }) }
        catch (error) { if (error.name !== 'AbortError') status.textContent = t('请改用复制链接', 'Try copying the link') }
      }
      actions.append(native)
    }
    modal.append(preview, status, actions)
    try {
      const encoder = await qrLoader()
      if (!actions.isConnected) return
      preview.src = poster(encoder, url, title, excerpt)
      preview.hidden = false
      status.textContent = t('可长按图片保存', 'Touch and hold the image to save')
      const save = element('a', t('保存图片', 'Save PNG'), 'discover-action')
      save.href = preview.src
      save.download = `1TRhez-${current.slice(1, 11).replaceAll('/', '-')}.png`
      actions.append(save)
    } catch { status.textContent = t('卡片生成失败，仍可分享链接。', 'Card unavailable. Share the link instead.') }
  }

  // Capture before Butterfly opens its own search overlay. Keep its native fallback.
  const trigger = $('#search-button > .search')
  if (trigger) {
    trigger.tabIndex = 0
    trigger.setAttribute('role', 'button')
    trigger.setAttribute('aria-haspopup', 'dialog')
    trigger.setAttribute('aria-controls', modal.id)
    // The mobile header hides the text, so the icon must not depend on the font CDN.
    const icon = $('i', trigger)
    if (icon) icon.className = 'discover-glass'
    trigger.setAttribute('aria-keyshortcuts', 'Control+k Meta+k')
    trigger.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); search() }
    })
  }
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.repeat || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
    event.preventDefault()
    if (modal.open && $('input[type=search]', modal)) return modal.close()
    search()
  })
  document.addEventListener('click', event => {
    const target = event.target.closest('#search-button, [data-random-post], [data-share-post]')
    if (!target || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    if (target.matches('[data-random-post]')) randomPost(target)
    else if (target.matches('[data-share-post]')) share()
    else search()
  }, true)
  const feed = $('.feed-tools')
  const footer = $('#post .tag_share')
  const random = randomButton()
  if (feed) feed.append(random)
  const card = button('', 'discover-action')
  if (footer && postPattern.test(current)) {
    card.dataset.sharePost = ''
    const row = element('div', '', 'discover-row discover-footer')
    row.append(card, random)
    footer.after(row)
  }
  function translate() {
    if (trigger) {
      trigger.setAttribute('aria-label', t('全站搜索', 'Search the site'))
      trigger.title = `${t('全站搜索', 'Search the site')} · Ctrl / ⌘ K`
    }
    random.lastChild.textContent = t('随机文章', 'Random post')
    card.textContent = t('分享卡片', 'Share card')
    card.prepend(element('i', '', 'fas fa-share-nodes'))
  }
  new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  translate()
  if (location.hash === '#random-post') {
    history.replaceState(history.state, '', location.pathname + location.search)
    randomPost()
  }
})()
