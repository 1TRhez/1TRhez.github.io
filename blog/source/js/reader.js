// Browser-local reading tools. Nothing is sent to the server by this module.
;(() => {
  const root = document.documentElement
  const article = document.querySelector('#post > #article-container')
  const gear = document.getElementById('rightside-config-hide')
  if ((!article && !gear) || document.getElementById('reader-dialog')) return
  const zh = () => !root.lang.startsWith('en')
  const t = (cn, en) => zh() ? cn : en
  function el(tag, cls, text) {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text) node.textContent = text
    return node
  }
  function button(text, action, cls) {
    const node = el('button', cls, text)
    node.type = 'button'
    node.addEventListener('click', action)
    return node
  }
  function emit(name, detail) {
    window.dispatchEvent(new CustomEvent(`orbit:${name}`, { detail }))
  }
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`trhez:${key}`)) ?? fallback } catch { return fallback }
  }
  function save(key, value) {
    try { localStorage.setItem(`trhez:${key}`, JSON.stringify(value)); return true } catch {
      notify(t('浏览器未能保存，请检查本地存储空间和权限。', 'Unable to save. Check browser storage and permissions.'))
      return false
    }
  }
  const toast = el('div', 'reader-toast')
  toast.role = 'status'
  toast.hidden = true
  const dialog = el('dialog')
  dialog.id = 'reader-dialog'
  dialog.setAttribute('aria-labelledby', 'reader-title')
  document.body.append(dialog, toast)
  let toastTimer
  function notify(message) {
    clearTimeout(toastTimer)
    ;(dialog.open ? dialog : document.body).append(toast)
    toast.textContent = message
    toast.hidden = false
    toastTimer = setTimeout(() => { toast.hidden = true }, 3000)
  }
  const raw = read('reading', {})
  const defaults = { size: 16, space: 'normal', font: 'sans', theme: null, effects: true, focus: false, history: true }
  const pref = {
    size: Number.isInteger(raw.size) && raw.size >= 14 && raw.size <= 24 ? raw.size : 16,
    space: ['tight', 'loose'].includes(raw.space) ? raw.space : 'normal',
    font: ['song', 'kai'].includes(raw.font) ? raw.font : 'sans',
    theme: ['auto', 'paper', 'light', 'dark'].includes(raw.theme) ? raw.theme : null,
    effects: raw.effects !== false, focus: raw.focus === true, history: raw.history !== false
  }
  const system = window.matchMedia?.('(prefers-color-scheme: dark)')
  function palette() {
    if (!pref.theme) return
    const mode = pref.theme === 'dark' || (pref.theme === 'auto' && system?.matches) ? 'dark' : 'light'
    root.classList.toggle('reader-paper', pref.theme === 'paper')
    if (root.dataset.theme === mode) return
    if (mode === 'dark') window.btf?.activateDarkMode?.()
    else window.btf?.activateLightMode?.()
    root.dataset.theme = mode
    Object.values(window.globalFn?.themeChange || {}).forEach(fn => fn(mode))
  }
  function apply() {
    root.classList.toggle('reader-quiet', !pref.effects)
    root.classList.toggle('reader-focus', !!article && pref.focus)
    if (article) {
      article.style.setProperty('--reader-size', `${pref.size}px`)
      article.style.setProperty('--reader-height', { tight: 1.65, normal: 1.95, loose: 2.25 }[pref.space])
      article.dataset.readerFont = pref.font
    }
  }
  system?.addEventListener?.('change', () => { if (pref.theme === 'auto') palette() })
  // The native moon/sun button owns its animated transition and Butterfly's theme key.
  document.getElementById('darkmode')?.addEventListener('click', () => {
    if (root.classList.contains('theme-wave')) return
    pref.theme = null
    root.classList.remove('reader-paper')
    save('reading', pref)
  })
  palette()
  apply()

  const path = location.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/')
  const title = document.querySelector('#post-info .post-title')?.textContent.trim() || document.title
  const maxHistory = 50
  function list(key) {
    const rows = read(key, [])
    // Never interpret an arbitrary localStorage value as an external link.
    return Array.isArray(rows) ? rows.filter(row => typeof row?.path === 'string' && /^\/\d{4}\/\d{2}\/\d{2}\/[^/\\?#\s]+\/$/.test(row.path) && typeof row.title === 'string') : []
  }
  function progressMap() {
    const data = read('progress', {})
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  }
  function percent(url) {
    const n = progressMap()[url]
    return Number.isInteger(n) && n >= 0 && n <= 100 ? n : 0
  }
  const saved = () => list('bookmarks').some(row => row.path === path)
  function bookmark(url) {
    const rows = list('bookmarks')
    const add = !rows.some(row => row.path === url)
    if (add && url !== path) return
    const next = add ? [{ path, title, updated: Date.now() }, ...rows] : rows.filter(row => row.path !== url)
    if (!save('bookmarks', next)) return
    refresh()
    notify(add ? t('已加入本机书架', 'Saved to this device') : t('已移出书架', 'Removed from shelf'))
    emit('bookmark', { path: url, saved: add })
  }
  window.addEventListener('orbit:offline', ({ detail }) => {
    if (detail?.saved && !detail.ok) notify(t('已收藏，离线副本暂不可用。', 'Saved, but the offline copy is unavailable.'))
  })
  let view = 'reading'
  const headings = article ? Array.from(article.querySelectorAll('h1,h2,h3,h4,h5,h6')) : []
  function settings(box) {
    function field(name, content) {
      const row = el('div', 'reader-field')
      const label = el('span', '', name)
      row.append(label, content)
      content.setAttribute('aria-label', name)
      box.append(row)
    }
    function change(key, value) {
      pref[key] = value
      if (key === 'theme') palette()
      if (key === 'history' && value) visit()
      apply()
      save('reading', pref)
      window.dispatchEvent(new Event('resize'))
    }
    const sizes = el('div', 'reader-group')
    const smaller = button('A−', () => adjust(-1))
    const larger = button('A+', () => adjust(1))
    const amount = el('output')
    function adjust(delta) {
      if (delta) change('size', Math.min(24, Math.max(14, pref.size + delta)))
      smaller.disabled = pref.size <= 14
      larger.disabled = pref.size >= 24
      amount.textContent = `${pref.size}px`
    }
    sizes.append(smaller, amount, larger)
    adjust(0)
    field(t('字号', 'Text size'), sizes)
    function group(key, name, choices) {
      const group = el('div', 'reader-group')
      group.role = 'group'
      const sync = () => {
        const value = pref[key] || root.dataset.theme || 'light'
        for (const child of group.children) child.setAttribute('aria-pressed', String(child.value === value))
      }
      for (const [value, label] of Object.entries(choices)) {
        const option = button(label, () => { change(key, value); sync() })
        option.value = value
        group.append(option)
      }
      sync()
      field(name, group)
    }
    group('space', t('行距', 'Spacing'), { tight: t('紧凑', 'Tight'), normal: t('标准', 'Normal'), loose: t('宽松', 'Wide') })
    group('font', t('字体', 'Typeface'), { sans: t('黑体', 'Sans'), song: t('宋体', 'Serif'), kai: t('楷体', 'Kai') })
    group('theme', t('主题', 'Theme'), { light: t('浅色', 'Light'), dark: t('深色', 'Dark'), auto: t('自动', 'Auto'), paper: t('纸张', 'Paper') })
    function toggle(key, label) {
      const item = button('', () => { change(key, !pref[key]); sync() }, 'reader-switch')
      const sync = () => {
        item.textContent = pref[key] ? t('开启', 'On') : t('关闭', 'Off')
        item.setAttribute('aria-pressed', String(pref[key]))
      }
      sync()
      field(label, item)
    }
    toggle('focus', t('文章专注模式', 'Focus on posts'))
    toggle('effects', t('背景特效', 'Background effects'))
    toggle('history', t('记录本机阅读历史和进度', 'Remember history and position'))
    box.append(button(t('恢复默认设置', 'Reset preferences'), () => {
      Object.assign(pref, defaults, { theme: 'light' })
      change('theme', 'light')
      render()
    }, 'reader-reset'))
  }
  function library(box) {
    const key = view === 'history' ? 'history' : 'bookmarks'
    const rows = list(key)
    const info = el('div', 'reader-info')
    info.append(el('span', '', t('仅保存在此浏览器', 'Only in this browser')))
    if (key === 'bookmarks') {
      const offline = el('a', '', t('离线副本 ↗', 'Offline copies ↗'))
      offline.href = '/offline/'
      info.append(offline)
    } else {
      info.append(button(t('清空历史与进度', 'Clear history and progress'), () => {
        if (!window.confirm(t('清空本机阅读历史与进度？不会删除收藏。', 'Clear local history and progress? Saved posts will remain.'))) return
        save('history', [])
        save('progress', {})
        if (article) {
          pending = false
          resume.remove()
        }
        render()
      }))
    }
    box.append(info)
    if (!rows.length) box.append(el('p', 'reader-empty', key === 'history' ? t('还没有阅读记录', 'No recent posts') : t('点击文章上方的「收藏」即可加入书架', 'Tap Save above a post to add it here.')))
    for (const row of rows) {
      const item = el('div', 'reader-entry')
      const link = el('a', '', row.title)
      const n = percent(row.path)
      link.href = row.path + (n && n < 95 ? '?resume=1' : '')
      const stamp = Number.isFinite(row.updated) ? new Date(row.updated).toLocaleDateString(zh() ? 'zh-CN' : 'en') : ''
      link.append(el('small', '', [stamp, n >= 95 ? t('已读完', 'Finished') : `${n}%`].filter(Boolean).join(' · ')))
      item.append(link)
      if (key === 'bookmarks') {
        const remove = button(t('移除', 'Remove'), () => { bookmark(row.path); render() })
        remove.setAttribute('aria-label', `${remove.textContent} · ${row.title}`)
        item.append(remove)
      }
      box.append(item)
    }
  }
  function render() {
    const head = el('div', 'reader-head')
    const title = el('strong', '', t('阅读空间', 'Reading room'))
    title.id = 'reader-title'
    const close = button('×', () => dialog.close())
    close.setAttribute('aria-label', t('关闭', 'Close'))
    head.append(title, close)
    const nav = el('div', 'reader-tabs')
    const tabs = { reading: t('偏好', 'Settings'), bookmarks: t('收藏', 'Saved'), history: t('历史', 'Recent') }
    if (headings.length) tabs.toc = t('目录', 'Contents')
    for (const [key, label] of Object.entries(tabs)) {
      const tab = button(label, () => { view = key; render(); dialog.querySelector('.reader-tabs [aria-pressed=true]').focus() })
      tab.setAttribute('aria-pressed', String(view === key))
      nav.append(tab)
    }
    const box = el('div', 'reader-pane')
    if (view === 'reading') settings(box)
    else if (view === 'toc') {
      for (const heading of headings) {
        const jump = button(heading.textContent.trim(), () => {
          dialog.close()
          dismissResume()
          heading.scrollIntoView({ block: 'start' })
        }, 'reader-jump')
        jump.style.paddingInlineStart = `${(Number(heading.tagName[1]) - 1) * 10 + 10}px`
        box.append(jump)
      }
    } else library(box)
    dialog.replaceChildren(head, nav, box, toast)
  }
  function open(name) {
    view = name === 'toc' && !headings.length ? 'reading' : name
    render()
    if (!dialog.open) dialog.showModal()
  }
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close() })
  const launcher = button('Aa', () => open('reading'))
  launcher.id = 'reader-open'
  gear?.prepend(launcher)
  window.addEventListener('orbit:reading', () => open('reading'))
  window.addEventListener('orbit:library', () => open('bookmarks'))
  window.addEventListener('orbit:toc', () => { if (headings.length) open('toc') })

  let tools, stats, resume, pending = false
  function refresh() {
    launcher.title = t('阅读偏好与书架', 'Reading preferences and shelf')
    launcher.setAttribute('aria-label', launcher.title)
    if (article) {
      stats.textContent = t(`${words} 字 · 约 ${minutes} 分钟`, `${words} words · ${minutes} min read`)
      const mark = tools.querySelector('.reader-save')
      const on = saved()
      mark.setAttribute('aria-pressed', String(on))
      mark.textContent = on ? t('已收藏', 'Saved') : t('收藏', 'Save')
      tools.querySelector('.reader-settings').textContent = t('阅读偏好', 'Settings')
      if (headings.length) tools.querySelector('.reader-contents').textContent = t('目录', 'Contents')
      for (const h of headings) h.querySelector('.reader-anchor').title = t('复制章节链接', 'Copy section link')
      if (pending) {
        resume.firstElementChild.textContent = t(`上次读到 ${prior}%`, `Last read: ${prior}%`)
        resume.children[1].textContent = t('继续阅读', 'Resume')
        resume.children[2].textContent = t('从头开始', 'Restart')
      }
    }
    if (dialog.open) render()
  }
  new MutationObserver(refresh).observe(root, { attributes: true, attributeFilter: ['lang'] })
  window.addEventListener('storage', event => { if (event.key === 'trhez:bookmarks') refresh() })
  if (!article) { refresh(); return }

  const text = article.textContent
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu
  const characters = text.match(cjk)?.length || 0
  const otherWords = text.replace(cjk, ' ').match(/[\p{L}\p{N}]+/gu)?.length || 0
  const words = characters + otherWords
  const minutes = Math.max(1, Math.ceil(characters / 350 + otherWords / 220))
  function visit() {
    if (!article || !pref.history || document.hidden) return
    const history = list('history').filter(row => row.path !== path)
    save('history', [{ path, title, updated: Date.now() }, ...history].slice(0, maxHistory))
  }
  if (document.hidden) document.addEventListener('visibilitychange', visit, { once: true })
  else visit()
  tools = el('div', 'reader-tools')
  stats = el('span', 'reader-stats')
  tools.append(stats, button('', () => bookmark(path), 'reader-save'), button('', () => open('reading'), 'reader-settings'))
  if (headings.length) {
    tools.append(button('', () => open('toc'), 'reader-contents'))
    if (!document.getElementById('mobile-toc-button')) {
      const mobile = button('☷', () => open('toc'), 'reader-mobile-toc')
      mobile.title = t('目录', 'Contents')
      document.getElementById('rightside-config-show')?.prepend(mobile)
    }
  }
  article.before(tools)
  const bar = el('div', 'reader-progress')
  bar.setAttribute('aria-hidden', 'true')
  document.body.append(bar)
  const prior = pref.history ? percent(path) : 0
  function dismissResume() {
    pending = false
    resume.remove()
  }
  // Track only the article, not the comments, recommendations or footer below it.
  function range() {
    const rect = article.getBoundingClientRect()
    return { top: scrollY + rect.top - 76, distance: rect.height - innerHeight + 100 }
  }
  function scrollPercent(n) {
    const { top, distance } = range()
    window.scrollTo({ top: Math.max(0, top + Math.max(0, distance) * n / 100), behavior: 'instant' })
  }
  function persist(n) {
    if (!pref.history || pending || !n) return
    const map = progressMap()
    if (n === map[path]) return
    delete map[path]
    save('progress', Object.fromEntries([...Object.entries(map), [path, n]].slice(-500)))
    emit('progress', { path, percent: n })
  }
  let frame, timer, current = 0
  function measure() {
    frame = 0
    const { top, distance } = range()
    current = Math.min(100, Math.max(0, distance <= 0 ? (scrollY >= top + distance ? 100 : 0) : Math.round((scrollY - top) / distance * 100)))
    bar.style.transform = `scaleX(${current / 100})`
    clearTimeout(timer)
    if (!pending && !document.hidden) timer = setTimeout(() => persist(current), 450)
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(measure) }
  function restore() {
    dismissResume()
    scrollPercent(prior)
    schedule()
  }
  resume = el('div', 'reader-resume')
  if (prior > 0 && prior < 95 && !location.hash) {
    if (new URLSearchParams(location.search).get('resume') === '1') {
      if (document.readyState === 'complete') restore()
      else window.addEventListener('load', restore, { once: true })
    } else {
      pending = true
      resume.append(el('span'), button('', restore), button('', () => {
        dismissResume()
        const map = progressMap()
        delete map[path]
        save('progress', map)
        emit('progress', { path, percent: 0 })
        scrollPercent(0)
      }))
      tools.after(resume)
    }
  }
  // Browser history restoration can scroll before the reader has chosen to resume.
  let interacted = false
  for (const event of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
    window.addEventListener(event, () => { interacted = true }, { passive: true, once: true })
  }
  window.addEventListener('scroll', () => {
    if (pending && interacted && scrollY > range().top + 100) dismissResume()
    schedule()
  }, { passive: true })
  window.addEventListener('resize', schedule)
  window.addEventListener('pagehide', () => { clearTimeout(timer); persist(current) })
  if (window.ResizeObserver) new ResizeObserver(schedule).observe(article)
  measure()

  const base = location.origin + path
  async function copy(value, message) {
    try { await navigator.clipboard.writeText(value); notify(message) } catch {
      const manual = el('textarea', 'reader-manual')
      manual.value = value
      manual.readOnly = true
      manual.setAttribute('aria-label', t('请手动复制', 'Copy manually'))
      const close = button(t('关闭', 'Close'), () => dialog.close())
      const heading = el('strong', '', t('请手动复制', 'Copy manually'))
      heading.id = 'reader-title'
      dialog.replaceChildren(heading, manual, close)
      dialog.showModal()
      manual.select()
    }
  }
  for (const [index, heading] of headings.entries()) {
    if (!heading.id) heading.id = `reader-section-${index + 1}`
    const url = base + '#' + encodeURIComponent(heading.id)
    const anchor = heading.querySelector('.headerlink') || el('a')
    anchor.classList.add('reader-anchor')
    anchor.href = url
    anchor.setAttribute('aria-label', t('复制章节链接', 'Copy section link'))
    if (!anchor.parentElement) heading.append(anchor)
    heading.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !window.getSelection()?.isCollapsed) return
      if (event.target.closest('a,button') && !anchor.contains(event.target)) return
      event.preventDefault()
      copy(url, t('章节链接已复制', 'Section link copied'))
    })
  }
  const bubble = el('div', 'reader-quote')
  bubble.hidden = true
  const quote = button('', () => {
    copy(`“${selected}”\n— ${title}\n${source}`, t('已复制引用及出处', 'Quote and source copied'))
    bubble.hidden = true
  })
  const report = button('', () => {
    emit('errata', { text: selected })
    bubble.hidden = true
  })
  let selected, source
  bubble.append(quote, report)
  document.body.append(bubble)
  bubble.addEventListener('mousedown', event => event.preventDefault())
  document.addEventListener('selectionchange', () => {
    const selection = window.getSelection()
    const valid = selection?.rangeCount && !selection.isCollapsed && article.contains(selection.anchorNode) && article.contains(selection.focusNode)
    selected = valid ? selection.toString().trim() : ''
    bubble.hidden = true
    if (!selected) return
    const range = selection.getRangeAt(0)
    const rect = range.getBoundingClientRect()
    const heading = headings.findLast(h => range.intersectsNode(h) || h.compareDocumentPosition(range.startContainer) & Node.DOCUMENT_POSITION_FOLLOWING)
    source = base + (heading ? '#' + encodeURIComponent(heading.id) : '')
    report.hidden = !document.getElementById('post-comment')
    quote.textContent = t('复制引用', 'Copy quote')
    report.textContent = t('勘误', 'Report typo')
    bubble.hidden = false
    const left = rect.left + (rect.width - bubble.offsetWidth) / 2
    bubble.style.left = `${Math.max(8, Math.min(innerWidth - bubble.offsetWidth - 8, left))}px`
    bubble.style.top = `${Math.max(8, Math.min(innerHeight - bubble.offsetHeight - 8, rect.top > bubble.offsetHeight + 16 ? rect.top - bubble.offsetHeight - 8 : rect.bottom + 8))}px`
  })
  window.addEventListener('scroll', () => { bubble.hidden = true }, { passive: true })
  document.addEventListener('keydown', event => { if (event.key === 'Escape') bubble.hidden = true })
  refresh()
})()
