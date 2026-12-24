(() => {
  const tools = document.querySelector('#recent-posts .feed-tools')
  if (!tools) return
  const api = document.currentScript.dataset.api
  const order = tools.querySelector('#feed-order')
  const tag = tools.querySelector('#feed-tag')
  const status = tools.querySelector('#feed-status')
  const hot = order.querySelector('[value="hot"]')
  const list = document.querySelector('#recent-posts .recent-post-items')
  const pagination = document.querySelector('#recent-posts #pagination')
  const more = document.querySelector('#feed-more')
  const size = Number(tools.dataset.size) || Infinity
  const collator = new Intl.Collator('zh-CN', { numeric: true })
  let views, loading, results, shown

  function cards(root) {
    return Array.from(root.querySelectorAll('.recent-post-item[data-path]'), node => ({
      node,
      path: decodeURIComponent(node.dataset.path),
      sticky: Number(node.dataset.sticky) || 0,
      date: Number(node.dataset.date),
      tags: Array.from(node.querySelectorAll('.article-meta__tags'), a => a.textContent)
    }))
  }

  function count(post) {
    const value = views?.[post.path]
    return Number.isSafeInteger(value) && value > 0 ? value : 0
  }

  function showViews(posts) {
    if (!views) return
    for (const post of posts) {
      const meta = post.node.querySelector('.feed-views')
      meta.querySelector('.feed-count').textContent = `${count(post)} 阅读`
      meta.hidden = false
    }
  }

  // Keep Hexo's original links and cards intact until all pages are available.
  const current = cards(list)
  async function allCards() {
    const pages = Array.from({ length: Number(tools.dataset.total) }, async (_, index) => {
      const page = index + 1
      if (page === Number(tools.dataset.page)) return current
      const response = await fetch(page === 1 ? '/' : `/page/${page}/`, { signal: AbortSignal.timeout(12000) })
      if (!response.ok) throw new Error('分页请求失败')
      // An inert template avoids downloading covers for cards not yet displayed.
      const template = document.createElement('template')
      template.innerHTML = await response.text()
      const root = template.content.querySelector('#recent-posts')
      if (Number(root?.querySelector('.feed-tools')?.dataset.page) !== page) throw new Error('分页不匹配')
      const posts = cards(root)
      if (!posts.length) throw new Error('文章列表为空')
      return posts
    })
    return (await Promise.all(pages)).flat()
  }

  function compare(a, b) {
    if (a.sticky !== b.sticky) return b.sticky - a.sticky
    if (order.value === 'old') return a.date - b.date
    if (order.value === 'hot') return count(b) - count(a) || b.date - a.date
    if (order.value === 'tag') {
      if (!a.tags.length || !b.tags.length) return b.tags.length - a.tags.length || b.date - a.date
      return collator.compare(a.tags[0] || '', b.tags[0] || '') || b.date - a.date
    }
    return b.date - a.date
  }

  function append() {
    const batch = results.slice(shown, shown + size)
    showViews(batch)
    list.append(...batch.map(post => post.node))
    shown += batch.length
    more.hidden = shown >= results.length
    status.textContent = `已显示 ${shown} / ${results.length} 篇`
  }

  async function update() {
    status.textContent = '正在加载全部文章…'
    let posts
    try {
      posts = await (loading ||= allCards())
    } catch {
      loading = null
      order.value = 'new'
      tag.value = ''
      status.textContent = '加载失败，已保留原分页，请重试'
      return
    }
    results = posts.filter(post => !tag.value || post.tags.includes(tag.value)).sort(compare)
    if (pagination) pagination.hidden = true
    list.replaceChildren()
    shown = 0
    append()
  }

  order.value = 'new'
  tag.value = ''
  tools.addEventListener('change', update)
  more.addEventListener('click', append)
  tools.hidden = false
  if (!api) return
  fetch(`${api}/api/views`, { signal: AbortSignal.timeout(10000) })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (!data?.views || typeof data.views !== 'object' || Array.isArray(data.views)) throw new Error('阅读量不可用')
      views = data.views
      showViews(results ? results.slice(0, shown) : current)
      hot.disabled = false
    })
    .catch(() => { hot.textContent = '热度暂不可用' })
})()
