const dayMs = 86400000
const dayAt = (today, offset) => new Date(Date.parse(today) + offset * dayMs).toISOString().slice(0, 10)
const fmt = n => n.toLocaleString('zh-CN')
const time = ms => new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' })
const node = (tag, text, cls) => {
  const el = document.createElement(tag)
  if (text != null) el.textContent = text
  if (cls) el.className = cls
  return el
}
function action(label, fn) {
  const b = node('button', label)
  b.type = 'button'
  b.onclick = fn
  return b
}
function panel(title) {
  const section = node('section', '', 'paper')
  section.append(node('h2', title))
  return section
}

// Do not invent zeros for days before collection started. Annual bars cover
// exactly 365 days, grouped by calendar month, including the two partial ends.
export function trend(daily, today, span) {
  const totals = new Map(daily.days.map(row => [row.day, row.total]))
  const bins = new Map()
  for (let i = span - 1; i >= 0; i--) {
    const day = dayAt(today, -i)
    const key = span === 365 ? day.slice(0, 7) : day
    if (!bins.has(key)) bins.set(key, { label: key, count: null, from: day, to: day })
    const bin = bins.get(key)
    bin.to = day
    if (!daily.start || day < daily.start) continue
    bin.count = (bin.count ?? 0) + (totals.get(day) ?? 0)
  }
  return [...bins.values()]
}

function chart({ today, daily }) {
  const box = panel('阅读趋势')
  if (!daily?.start) {
    box.append(node('small', '每日统计尚未启用。累计阅读正常记录，启用后从当天开始统计，不回填历史。'))
    return box
  }
  const tabs = node('div', '', 'row dash-periods')
  const bars = node('div', '', 'dash-bars')
  const detail = node('output')
  const range = node('small')
  function draw(span) {
    for (const button of tabs.children) button.setAttribute('aria-pressed', button.dataset.span === String(span))
    const rows = trend(daily, today, span)
    const max = Math.max(1, ...rows.map(row => row.count ?? 0))
    const sum = rows.reduce((n, row) => n + (row.count ?? 0), 0)
    bars.replaceChildren()
    rows.forEach(({ count, label, from, to }, i) => {
      const date = span === 365 ? `${from} 至 ${to}` : label
      const text = `${date} · ${count == null ? '未统计' : fmt(count) + ' 阅读'}`
      const show = () => { detail.textContent = text }
      const bar = action('', show)
      bar.onfocus = bar.onpointerenter = show
      bar.title = text
      bar.setAttribute('aria-label', text)
      const stick = node('i')
      stick.style.height = `${count == null ? 0 : Math.max(2, count / max * 100)}%`
      if (count == null) stick.className = 'dash-unavailable'
      if (!i || i === rows.length - 1 || span === 7 || (span === 365 ? i % 3 === 0 : i % 7 === 0 && i < 27)) {
        bar.append(node('span', span === 365 ? `${Number(label.slice(-2))}月` : label.slice(-2)))
      }
      bar.append(stick)
      bars.append(bar)
    })
    range.textContent = `已记录 ${fmt(sum)} 次 · 按${span === 365 ? '月' : '日'}汇总 · ${daily.start} 起统计，首日可能不完整`
    detail.textContent = `最近 ${span} 天 · ${rows[0].from} 至 ${today}`
  }
  for (const n of [7, 30, 365]) {
    const button = action(`${n} 天`, () => draw(n))
    button.dataset.span = n
    tabs.append(button)
  }
  draw(7)
  box.append(tabs, bars, detail, range)
  return box
}

function heatmap(today, posts) {
  const byDay = new Map()
  for (const post of posts) {
    const day = post.date?.slice(0, 10)
    if (!day) continue
    if (!byDay.has(day)) byDay.set(day, [])
    byDay.get(day).push(post.title || post.slug)
  }
  const box = panel('写作热力图')
  const scroll = node('div', '', 'dash-scroll')
  const grid = node('div', '', 'dash-heat')
  const detail = node('output')
  const first = dayAt(today, -364)
  const leading = (new Date(first).getUTCDay() + 6) % 7
  let count = 0, active = 0
  for (let i = 0; i < 365; i++) {
    const day = dayAt(first, i)
    const titles = byDay.get(day) || []
    const label = `${day} · ${titles.length} 篇`
    const show = () => { detail.textContent = titles.length ? `${label} · ${titles.join('、')}` : label }
    const cell = titles.length ? action('', show) : node('span')
    if (i === 0) cell.style.gridRowStart = String(leading + 1)
    cell.dataset.level = Math.min(titles.length, 4)
    cell.title = label
    cell.onpointerenter = show
    if (titles.length) {
      active++
      count += titles.length
      cell.onfocus = show
      cell.setAttribute('aria-label', label)
    }
    grid.append(cell)
  }
  scroll.append(grid)
  const skipped = posts.filter(p => !p.date).length
  box.append(node('small', `近 365 天 · ${count} 篇 / ${active} 个发布日 · 按文章发布日期${skipped ? `，${skipped} 篇日期缺失` : ''}`), scroll, detail)
  detail.textContent = `${first} — ${today} · 点击色块查看文章`
  // On narrow screens start at the latest week without moving the whole page.
  window.requestAnimationFrame?.(() => { scroll.scrollLeft = scroll.scrollWidth })
  return box
}

function ranking(data, rows, posts, title, rising = false) {
  const box = panel(title)
  const titles = new Map(posts.filter(p => p.date).map(p => [
    `/${p.date.slice(0, 10).replaceAll('-', '/')}/${p.slug}/`.normalize('NFC'), p.title || p.slug
  ]))
  if (!rows.length) box.append(node('small', '暂无记录'))
  for (const row of rows) {
    const line = node('div', '', 'dash-rank')
    const name = node('a', titles.get(row.path) || row.path.split('/').at(-2))
    if (/^https:\/\//.test(data.blog) && /^\/\d{4}\/\d{2}\/\d{2}\/[\p{L}\p{N}_-]+\/$/u.test(row.path)) {
      name.href = new URL(row.path, data.blog).href
      name.rel = 'noopener noreferrer'
      name.target = '_blank'
    }
    line.append(name, node('strong', rising ? `+${fmt(row.recent - row.previous)}` : fmt(row.total)))
    box.append(line)
  }
  return box
}

function overview(data, go) {
  const metrics = node('section', '', 'dash-metrics')
  function add(label, count, target, status) {
    const box = target ? action('', () => go(target, status)) : node('div')
    box.append(node('span', label), node('strong', count == null ? '—' : fmt(count)))
    metrics.append(box)
  }
  const { daily, today } = data
  const sum = (start, end = today) => daily?.start && daily.start <= start
    ? daily.days.reduce((n, d) => n + (d.day >= start && d.day <= end ? d.total : 0), 0) : null
  const yesterday = dayAt(today, -1)
  add('今日阅读', sum(today))
  add('昨日阅读', sum(yesterday, yesterday))
  add('本周阅读', sum(dayAt(today, -((new Date(today).getUTCDay() + 6) % 7))))
  add('本月阅读', sum(today.slice(0, 8) + '01'))
  add('累计阅读', data.views)
  add('今日留言', data.commentsToday)
  add('待审核 ›', data.pending, 'comments', 'pending')
  add('待回答 ›', data.questions, 'questions', 'pending')
  return metrics
}

function recent(data, go) {
  const box = panel('最近互动')
  for (const item of data.activity) {
    const row = action('', () => go(item.question ? 'questions' : 'comments', item.status))
    row.className = 'dash-activity'
    const kind = item.question ? '匿名提问' : '留言'
    row.append(node('small', `${kind} · ${item.status === 'pending' ? '待处理' : '已公开'} · ${time(item.time)}`), node('span', item.preview))
    box.append(row)
  }
  if (!data.activity.length) box.append(node('small', '还没有访客留言或提问'))
  return box
}

function resources(data, go) {
  const box = panel('工作室')
  const used = data.bytes / 1048576
  const storage = node('meter')
  storage.max = 100
  storage.value = used
  storage.setAttribute('aria-label', 'D1 图片空间使用比例')
  const build = node('small', '读取部署状态…', 'dash-build')
  box.append(action(`草稿箱 · ${data.drafts} 篇 ›`, () => go('drafts')),
    node('div', `D1 图片 · ${used.toFixed(2)} / 100 MiB`), storage, build)
  if (data.storage === 'R2') box.append(node('small', '不含 R2 的图片用量'))
  return box
}

function buildState(el, build) {
  const labels = { queued: '排队中', in_progress: '构建中', success: '部署成功', cancelled: '已取消', failure: '部署失败' }
  if (!build?.url || !build.url.startsWith('https://github.com/')) {
    el.textContent = '暂时无法获取部署状态'
    return
  }
  const link = node('a', `最近构建 · ${labels[build.state] || build.state} ↗`)
  link.href = build.url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  el.replaceChildren(link, node('div', time(build.time)))
}

// Store only a per-browser high-water mark and opt-in preference. The browser
// notification itself never contains the contents of a message or its sender.
function notifications(api, toast) {
  const button = document.querySelector('[data-page="dashboard"]')
  const get = key => { try { return window.localStorage.getItem('studio:' + key) } catch { return null } }
  const set = (key, value) => { try { window.localStorage.setItem('studio:' + key, String(value)) } catch {} }
  let last = Number(get('lastSeen')) || 0
  let notified = last, enabled = get('notifications') === 'on'
  let polling = false
  const notify = window.Notification
  const control = action('', async () => {
    if (!enabled) {
      try {
        if (await notify.requestPermission() !== 'granted') return toast('通知权限未开启，仍可在概览查看互动。')
      } catch { return toast('此浏览器无法启用系统通知。') }
    }
    enabled = !enabled
    set('notifications', enabled ? 'on' : 'off')
    refresh()
  })
  function refresh() {
    control.textContent = enabled ? '关闭系统通知' : '开启系统通知'
    control.setAttribute('aria-pressed', String(enabled))
  }
  refresh()
  function clear(latest) {
    last = Math.max(last, latest)
    notified = Math.max(last, notified)
    set('lastSeen', last)
    if (button) delete button.dataset.unread
  }
  async function poll() {
    if (polling || (!enabled && document.hidden) || window.navigator.onLine === false) return
    polling = true
    try {
      last = Math.max(last, Number(get('lastSeen')) || 0)
      const result = await api(`dashboard?alerts=1&since=${last}`)
      if (!Number.isSafeInteger(result.latest) || result.latest <= last || !result.unread) {
        if (button) delete button.dataset.unread
        return
      }
      if (button) button.dataset.unread = String(Math.min(result.unread, 99))
      if (result.latest <= notified) return
      notified = result.latest
      const text = `新互动 · ${result.unread - result.questions} 条留言，${result.questions} 条提问`
      if (!document.hidden) toast(text)
      else if (enabled && notify?.permission === 'granted') {
        try { new notify('墨笺 Studio', { body: text, tag: 'studio-inbox' }) } catch { /* badge remains available */ }
      }
    } catch (e) {
      if (e.status === 401) stop()
    } finally { polling = false }
  }
  const timer = window.setInterval(poll, 120000)
  const visible = () => { if (!document.hidden) poll() }
  document.addEventListener('visibilitychange', visible)
  function stop() {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', visible)
  }
  if (!document.hidden) poll()
  const note = node('div', '', 'dash-notify')
  note.append(node('small', '概览角标显示本机上次打开概览后的访客互动数。工作室页面打开时约每两分钟检查，系统通知仅在后台标签页尝试发送。'))
  if (notify?.requestPermission) note.append(control)
  return { note, clear, stop }
}

export function setupDashboard({ api, allPosts, load, run, toast }) {
  const inbox = notifications(api, toast)
  const go = (page, status) => run(() => load(page, status))
  async function show() {
    const holder = document.getElementById('items')
    const root = node('div', '', 'dash')
    holder.replaceChildren(root)
    root.append(node('small', '正在读取概览…'))
    let data
    try { data = await api('dashboard') } catch (err) {
      root.replaceChildren(node('small', '概览暂不可用，请刷新重试。'))
      throw err
    }
    if (!root.isConnected) return
    const stamp = node('small', `${data.today} · 北京时间 · — 表示该时段未完整覆盖`)
    const columns = node('div', '', 'dash-grid')
    const ranks = node('div')
    const workspace = resources(data, go)
    columns.append(ranks, recent(data, go))
    const heat = node('small', '正在加载发文记录…')
    root.replaceChildren(stamp, overview(data, go), chart(data), columns, heat, workspace, inbox.note)
    inbox.clear(data.latest)
    function rank(posts) {
      ranks.replaceChildren(ranking(data, data.popular, posts, '累计阅读 · 前八'))
      if (data.daily?.start && data.daily.start <= dayAt(data.today, -13)) {
        ranks.append(ranking(data, data.daily.rising, posts, '近七天增量 · 对比前七天', true))
      }
    }
    rank([])
    allPosts().then(({ items }) => {
      if (!root.isConnected) return
      heat.replaceWith(heatmap(data.today, items))
      rank(items)
    }).catch(() => { heat.textContent = '无法读取发文记录，请刷新重试。' })
    const build = workspace.querySelector('.dash-build')
    api('dashboard?build=1').then(result => buildState(build, result.build), () => buildState(build, null))
  }
  return { show, stop: inbox.stop }
}
