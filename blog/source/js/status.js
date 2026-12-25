// One public snapshot, shared by the profile card and the mobile drawer.
;(() => {
  const api = document.currentScript?.dataset.api
  const profiles = document.querySelectorAll('#aside-content .card-info, #sidebar-menus')
  if (!api || !profiles.length) return

  const root = document.documentElement
  const tr = (zh, en) => root.lang.startsWith('en') ? en : zh
  const el = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text })
  function age(ms) {
    const minutes = Math.floor((Date.now() - ms) / 60000)
    if (minutes < 1) return tr('刚刚更新了状态', 'Status updated just now')
    const [n, zh, en] = minutes < 60 ? [minutes, '分钟', 'minute'] : minutes < 1440
      ? [Math.floor(minutes / 60), '小时', 'hour'] : [Math.floor(minutes / 1440), '天', 'day']
    return tr(`${n} ${zh}前更新了状态`, `Updated ${n} ${en}${n === 1 ? '' : 's'} ago`)
  }

  function mount(profile, item, index, updated) {
    const avatar = profile.querySelector('.avatar-img')
    if (!avatar || profile.querySelector('.now-summary')) return
    const section = el('div')
    section.className = 'now-summary'
    const trigger = el('button'), time = el('time'), heading = el('span', item.title)
    const panel = el('div'), label = el('span')
    label.id = `now-label-${index}`
    label.hidden = true
    panel.id = `now-details-${index}`
    panel.className = 'now-details'
    panel.hidden = true
    trigger.type = 'button'
    trigger.setAttribute('aria-controls', panel.id)
    trigger.setAttribute('aria-expanded', 'false')
    time.dateTime = new Date(updated).toISOString()
    trigger.append(heading, time)
    if (item.body) panel.append(el('p', item.body))
    const rows = el('dl'), labels = []
    for (const [key, zh, en] of [['study','在学','Learning'], ['work','在做','Making'], ['game','在玩','Playing'], ['music','在听','Listening']]) {
      if (!item[key]) continue
      const term = el('dt')
      labels.push(() => { term.textContent = tr(zh, en) })
      rows.append(term, el('dd', item[key]))
    }
    if (rows.childElementCount) panel.append(rows)
    const stamp = el('small')
    panel.append(stamp)
    section.append(trigger, panel, label)
    ;(profile.querySelector('.author-info-description') || profile.querySelector('.author-info-name') || avatar).after(section)

    // luna.js already binds Enter and Space to avatar.click() on the desktop card.
    const secret = profile.querySelector('.luna-secret')
    if (!avatar.hasAttribute('role')) {
      avatar.setAttribute('role', 'button')
      avatar.tabIndex = 0
      avatar.addEventListener('keydown', event => {
        if (!['Enter', ' '].includes(event.key)) return
        event.preventDefault()
        if (!event.repeat) avatar.click()
      })
    }
    avatar.setAttribute('aria-labelledby', label.id)
    avatar.setAttribute('aria-controls', panel.id)
    avatar.setAttribute('aria-expanded', 'false')
    function expand(open) {
      panel.hidden = !open
      trigger.setAttribute('aria-expanded', String(open))
      avatar.setAttribute('aria-expanded', String(open || Boolean(secret && !secret.hidden)))
    }
    trigger.onclick = () => expand(panel.hidden)
    avatar.addEventListener('click', () => {
      // The third click reveals Luna's secret instead of another status toggle.
      if (secret && !secret.hidden) return expand(false)
      expand(panel.hidden)
    })
    profile.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) expand(false)
    })

    return () => {
      time.textContent = age(updated)
      time.title = new Date(updated).toLocaleString(tr('zh-CN','en'), { timeZone:'Asia/Shanghai', dateStyle:'medium', timeStyle:'short' })
      stamp.textContent = `${time.title} · ${tr('北京时间','UTC+8')}`
      label.textContent = tr('展开或收起个人近况', 'Toggle current status') + (secret ? tr('，三连击发现彩蛋', ' · Triple click for a surprise') : '')
      avatar.title = label.textContent
      labels.forEach(render => render())
    }
  }

  async function load() {
    const url = new URL('/api/space?kind=now&latest=1', api)
    const response = await fetch(url, { credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(12000) })
    if (!response.ok) return
    const { items } = await response.json()
    const item = items?.[0]
    if (typeof item?.title !== 'string' || !item.title.trim()) return
    const updated = Math.max(item.updated || 0, item.publishAt || 0)
    if (!Number.isFinite(updated) || updated <= 0 || updated > 8640000000000000) return
    const renders = Array.from(profiles, (profile, i) => mount(profile, item, i, updated)).filter(Boolean)
    if (!renders.length) return
    const update = () => renders.forEach(render => render())
    update()
    new MutationObserver(update).observe(root, { attributes:true, attributeFilter:['lang'] })
    window.setInterval(() => { if (!document.hidden) update() }, 60000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) update() })
  }
  load().catch(() => { /* Without a public status the standard profile stays intact. */ })
})()
