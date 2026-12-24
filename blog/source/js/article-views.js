(() => {
  const api = document.currentScript.dataset.api
  const meta = document.querySelector('#post-meta .meta-secondline')
  if (!api || !meta) return
  async function count() {
    if (document.hidden) return
    document.removeEventListener('visibilitychange', count)
    try {
      const response = await fetch(`${api}/api/views`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: location.pathname }), credentials: 'omit'
      })
      if (!response.ok) return
      const { total } = await response.json()
      if (!Number.isSafeInteger(total) || total < 0) return
      const icon = document.createElement('i')
      icon.className = 'far fa-eye fa-fw post-meta-icon'
      icon.setAttribute('aria-hidden', 'true')
      const label = document.createElement('span')
      label.append(icon, ` 阅读 ${total.toLocaleString('zh-CN')}`)
      // Butterfly hides the first separator on desktop, but needs it on mobile.
      const separator = document.createElement('span')
      separator.className = 'post-meta-separator'
      separator.textContent = '|'
      meta.append(separator, label)
    } catch { /* The article remains usable when statistics are offline. */ }
  }
  if (document.hidden) document.addEventListener('visibilitychange', count)
  else count()
})()
