(() => {
  const shelf = document.getElementById('orbit-series')
  const article = document.querySelector('#post > #article-container')
  if (!shelf && !article) return

  const root = document.documentElement
  const t = (zh, en) => root.lang.startsWith('en') ? en : zh
  const node = (tag, cls, text) => {
    const el = document.createElement(tag)
    if (cls) el.className = cls
    if (text != null) el.textContent = text
    return el
  }
  function link(path, text, cls) {
    const a = node('a', cls, text)
    a.href = path
    return a
  }
  const byChapter = (a, b) => (a.chapter ?? Infinity) - (b.chapter ?? Infinity) ||
    a.date.localeCompare(b.date) || a.path.localeCompare(b.path)

  function mount(index) {
    const posts = index.filter(item => /^\/\d{4}\/\d\d\/\d\d\/[^/\\?#]+\/$/.test(item.path))
    const groups = new Map()
    for (const item of posts) {
      if (!item.series) continue
      if (!groups.has(item.series)) groups.set(item.series, [])
      groups.get(item.series).push(item)
    }
    for (const chapters of groups.values()) chapters.sort(byChapter)
    const progress = new Map()
    const percent = item => progress.get(item.path) || 0
    function restore() {
      try {
        const saved = JSON.parse(localStorage.getItem('trhez:progress') || '{}')
        for (const { path } of posts) progress.set(path, Math.min(100, Math.max(0, Number(saved?.[path]) || 0)))
      } catch { /* Reading still works without storage. */ }
    }
    restore()
    const done = item => percent(item) >= 95
    const number = i => String(i + 1).padStart(2, '0')
    function contents(chapters, current) {
      const list = node('ol', 'os-toc')
      chapters.forEach((item, i) => {
        const row = node('li')
        const a = link(item.path)
        const marker = node('span', 'os-number', number(i))
        const state = node('small', 'os-state')
        if (item === current) {
          a.setAttribute('aria-current', 'page')
          state.textContent = t('当前', 'Here')
        } else if (done(item)) {
          state.textContent = t('✓ 已读', '✓ Read')
        } else if (percent(item)) {
          state.textContent = percent(item) + '%'
        }
        a.append(marker, node('span', '', item.title), state)
        row.append(a)
        list.append(row)
      })
      return list
    }

    function renderShelf() {
      const cards = []
      for (const [title, chapters] of groups) {
        const card = node('section', 'os-card')
        const count = chapters.filter(done).length
        const head = node('div', 'os-heading')
        head.append(node('strong', '', title), node('small', '', t(`已读 ${count} / ${chapters.length} 篇`, `${count} / ${chapters.length} read`)))
        const bar = node('progress')
        bar.max = chapters.length
        bar.value = count
        bar.setAttribute('aria-label', title)
        const resume = chapters.find(item => !done(item) && percent(item) > 0)
        const next = resume || chapters.find(item => !done(item)) || chapters[0]
        const action = count === chapters.length ? t('重新阅读', 'Read again')
          : count || resume ? t('继续阅读', 'Continue') : t('开始阅读', 'Start reading')
        const go = link(next.path + (resume ? '?resume=1' : ''), `${action} · ${number(chapters.indexOf(next))} →`, 'os-go')
        card.append(head, bar, contents(chapters), go)
        cards.push(card)
      }
      shelf.replaceChildren(...cards, node('small', 'os-note', cards.length
        ? t('阅读进度仅保存在此浏览器。', 'Reading progress stays in this browser.')
        : t('专栏还在筹备中。', 'Series coming soon.')))
    }

    if (shelf) {
      renderShelf()
      window.addEventListener('orbit:progress', event => {
        const { path, percent } = event.detail || {}
        if (!progress.has(path) || !Number.isFinite(percent)) return
        progress.set(path, Math.min(100, Math.max(0, percent)))
        renderShelf()
      })
      new MutationObserver(renderShelf).observe(root, { attributes: true, attributeFilter: ['lang'] })
      window.addEventListener('pageshow', event => { if (event.persisted) { restore(); renderShelf() } })
      window.addEventListener('storage', event => {
        if (!event.key || event.key === 'trhez:progress') { restore(); renderShelf() }
      })
      return
    }

    const current = posts.find(item => item.path === location.pathname.replace(/index\.html$/, ''))
    if (!current) return
    const chapters = groups.get(current.series)
    const chapterIndex = chapters?.indexOf(current)
    const prev = chapters?.[chapterIndex - 1]
    const next = chapters?.[chapterIndex + 1]
    const top = node('section', 'os-card os-summary')
    const sequence = node('nav', 'os-sequence')
    if (chapters) {
      article.before(top)
      if (prev || next) article.after(sequence)
    }
    function renderSeries() {
      if (!chapters) return
      const open = top.querySelector('details')?.open || false
      const details = node('details')
      details.open = open
      const summary = node('summary')
      summary.append(node('strong', '', current.series), node('small', '',
        t(` · 第 ${chapterIndex + 1} / ${chapters.length} 篇 · 目录`, ` · ${chapterIndex + 1} / ${chapters.length} · Contents`)))
      details.append(summary, contents(chapters, current), link('/series/', t('查看所有专栏 →', 'All series →'), 'os-go'))
      top.replaceChildren(details)
      sequence.setAttribute('aria-label', current.series)
      sequence.replaceChildren()
      for (const [item, label] of [[prev, t('← 上一章', '← Previous chapter')], [next, t('下一章 →', 'Next chapter →')]]) {
        if (!item) continue
        const a = link(item.path, '', 'os-card')
        a.append(node('small', '', label), node('strong', '', item.title))
        sequence.append(a)
      }
    }
    // Replace Butterfly's tag-only links only when better matches are available.
    const related = node('section', 'os-related')
    const rank = item => 5 * item.tags.filter(tag => current.tags.includes(tag)).length +
      2 * item.categories.filter(category => current.categories.includes(category)).length +
      (current.series && item.series === current.series ? 8 : 0)
    const matches = posts.filter(item => item !== current && item !== next && item !== prev)
      .map(item => ({ item, score: rank(item) })).filter(match => match.score)
      .sort((a, b) => b.score - a.score).slice(0, 3)
    if (matches.length) {
      const existing = document.querySelector('#post > .relatedPosts')
      if (existing) existing.replaceWith(related)
      else {
        const anchor = document.querySelector('#post > .pagination-post') || (sequence.isConnected ? sequence : article)
        anchor.after(related)
      }
    }
    function renderRelated() {
      if (!matches.length) return
      const heading = node('strong', '', t('关联阅读', 'Related reading'))
      const grid = node('div', 'os-grid')
      for (const { item } of matches) {
        const a = link(item.path, '', 'os-card')
        const reason = current.series && item.series === current.series ? t('同一专栏', 'Same series')
          : item.tags.find(tag => current.tags.includes(tag)) || item.categories.find(cat => current.categories.includes(cat))
        a.append(node('small', '', reason), node('strong', '', item.title))
        grid.append(a)
      }
      related.replaceChildren(heading, grid)
    }
    function renderPost() { renderSeries(); renderRelated() }
    renderPost()
    new MutationObserver(renderPost).observe(root, { attributes: true, attributeFilter: ['lang'] })
  }

  function load() {
    if (Array.isArray(window.orbitSeriesIndex)) return mount(window.orbitSeriesIndex)
    if (shelf) shelf.textContent = t('正在载入专栏…', 'Loading series…')
    const script = node('script')
    script.src = '/js/series-index.js'
    script.onload = () => Array.isArray(window.orbitSeriesIndex) ? mount(window.orbitSeriesIndex) : script.onerror()
    script.onerror = () => {
      if (!shelf) return
      const retry = node('button', 'os-go', t('载入失败，点击重试', 'Unable to load. Retry'))
      retry.onclick = load
      shelf.replaceChildren(retry)
    }
    document.head.append(script)
  }
  load()
})()
