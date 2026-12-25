(() => {
  const key = 'trhez:bookmarks'
  const cacheName = 'trhez:offline-books:v1'
  const status = document.getElementById('offline-status')
  const list = document.getElementById('offline-list')
  function shelfStatus(message) {
    if (status && list) status.textContent = message
  }
  if (!window.isSecureContext || !navigator.serviceWorker || !window.caches) {
    shelfStatus('当前浏览器无法使用离线阅读，请联网访问原文。')
    return
  }
  const service = navigator.serviceWorker
  function bookmarks() {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '[]')
      return Array.isArray(value) ? value.filter(row => typeof row?.path === 'string' && /^\/\d{4}\/\d{2}\/\d{2}\/[^/?#\\]+\/$/.test(row.path)) : null
    } catch { return null }
  }
  const message = (path, saved) => ({ type: 'orbit:bookmark', path, saved })
  const notify = detail => window.dispatchEvent(new CustomEvent('orbit:offline', { detail }))
  const ready = service.register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then(() => service.ready).then(registration => registration.active).catch(() => service.controller)
  window.addEventListener('orbit:bookmark', async ({ detail }) => {
    if (typeof detail?.saved !== 'boolean' || !detail.path) return
    const worker = await ready
    if (worker) worker.postMessage(message(detail.path, detail.saved))
    else notify({ path: detail.path, saved: detail.saved, ok: false })
  })
  service.addEventListener('message', ({ data }) => {
    if (data?.type !== 'orbit:offline') return
    notify(data)
    if (list) draw().catch(unavailable)
  })
  const unavailable = () => shelfStatus('无法读取本机书架，请检查浏览器存储权限。')
  async function draw(sync = false) {
    const books = bookmarks()
    if (!books) return unavailable()
    const cache = await caches.open(cacheName)
    const stored = new Set((await cache.keys()).map(entry => new URL(entry.url).pathname.slice('/offline'.length)))
    if (list) {
      const visible = books.filter(book => stored.has(book.path))
      list.replaceChildren(...visible.map(book => {
        const item = document.createElement('li')
        const link = document.createElement('a')
        link.href = book.path
        link.textContent = book.title || book.path
        item.append(link)
        return item
      }))
      shelfStatus(!books.length ? '书架还是空的。在文章页点击收藏，即可保存离线文字版。'
        : `可离线阅读 ${visible.length} / ${books.length} 篇。` + (visible.length < books.length ? '部分文章尚未缓存，请联网后重试。' : ''))
    }
    if (!sync) return
    const worker = await ready
    if (!worker) return unavailable()
    // Reconcile after activation, cross-tab changes and reconnects. Do not
    // discard copies if the browser has blocked access to local storage.
    const current = bookmarks()
    if (!current) return unavailable()
    const wanted = new Set(current.map(book => book.path))
    for (const path of stored) if (!wanted.has(path)) worker.postMessage(message(path, false))
    if (navigator.onLine) for (const path of wanted) if (!stored.has(path)) worker.postMessage(message(path, true))
  }
  const sync = () => draw(true).catch(unavailable)
  sync()
  window.addEventListener('online', sync)
  window.addEventListener('storage', event => { if (!event.key || event.key === key) sync() })
  window.addEventListener('pageshow', event => { if (event.persisted) sync() })
})()
