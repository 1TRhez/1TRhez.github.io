// All dates on the wall are publication dates, not inferred project launch dates.
;(() => {
  const root = document.documentElement
  const card = document.querySelector('#aside-content .card-info')
  const wall = document.getElementById('orbit-timeline')
  const lost = document.querySelector('.type-404 .error-content')
  if (!card && !wall && !lost) return
  const el = (tag, cls, text) => {
    const item = document.createElement(tag)
    if (cls) item.className = cls
    if (text) item.textContent = text
    return item
  }
  const tr = (zh, en) => root.lang.startsWith('en') ? en : zh

  // Low-order lunar longitude corrections (degrees, days since J2000).
  // Use elongation, not the day of the month. Deliberately show approximate values.
  const rad = Math.PI / 180
  const sin = angle => Math.sin(angle * rad)
  function elongation(days) {
    const D = 297.8502 + 12.19074912 * days
    const M = 357.5291 + 0.98560028 * days
    const L = 134.9634 + 13.06499295 * days
    const angle = D + 6.289 * sin(L) + 1.274 * sin(2*D - L) + 0.658 * sin(2*D)
      + 0.214 * sin(2*L) - 2.101 * sin(M) - 0.114 * sin(2*D - 2*L)
    return (angle % 360 + 360) % 360
  }
  function phase(now) {
    const days = (now - Date.UTC(2000, 0, 1, 12)) / 86400000
    const angle = elongation(days)
    const cosine = Math.cos(angle * rad)
    const index = Math.round(angle / 45) % 8
    const name = tr(['新月','娥眉月','上弦月','盈凸月','满月','亏凸月','下弦月','残月'],
      ['New moon','Waxing crescent','First quarter','Waxing gibbous','Full moon','Waning gibbous','Last quarter','Waning crescent'])[index]
    let until = (540 - angle) % 360 / 12.19
    for (let step = 0; step < 3; step++) until += (180 - elongation(days + until)) / 12.19
    const count = Math.round(until)
    const next = Math.abs(angle - 180) < 6 || count <= 0
      ? tr('正值满月', 'Full moon today')
      : tr(`距满月约 ${count} 天`, `Full in ~${count} ${count === 1 ? 'day' : 'days'}`)
    const pct = Math.round((1 - cosine) * 50)
    const caption = el('span', 'luna-caption')
    caption.append(el('strong', '', name), el('span', '', tr(`照明约 ${pct}% · ${next}`, `~${pct}% lit · ${next}`)))
    // Two half-ellipses: a fixed limb and a terminator that crosses the disc.
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 44 44')
    svg.setAttribute('aria-hidden', 'true')
    const lit = document.createElementNS(svg.namespaceURI, 'path')
    const side = angle < 180 ? 1 : 0
    lit.setAttribute('d', `M22 2 A20 20 0 0 ${side} 22 42 A${20*Math.abs(cosine)} 20 0 0 ${cosine < 0 ? side : 1-side} 22 2Z`)
    svg.append(lit)
    card.classList.toggle('luna-full', Math.abs(angle - 180) < 6)
    card.classList.toggle('luna-new', Math.min(angle, 360-angle) < 6)
    return [svg, caption]
  }

  function holiday(date) {
    const day = `${date.getMonth()+1}/${date.getDate()}`
    const age = date.getFullYear() - 2026
    if (day === '4/18' && age > 0) return tr(`博客 ${age} 周年快乐！`, `Happy blog anniversary! · ${age}`)
    if (day === '12/25') return tr('圣诞快乐，愿你今晚好梦。', 'Merry Christmas, sleep well!')
    if (day === '1/1') return tr('新的一年，继续写下去。', 'A new year, a new page.')
    if ([0, 1].includes(date.getMonth())) {
      try {
        const cal = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' })
        const parts = cal.formatToParts(date)
        if (cal.resolvedOptions().calendar === 'chinese' && ['month','day'].every(type => parts.find(p => p.type === type)?.value === '1')) {
          return tr('新春快乐，岁岁平安。', 'Happy Lunar New Year!')
        }
      } catch { /* Chinese calendar unavailable */ }
    }
  }

  if (card) {
    const panel = el('div', 'luna-panel')
    const lunar = el('div', 'luna-phase')
    const note = el('div', 'luna-note')
    const secret = el('a', 'luna-secret')
    secret.href = '/timeline/'
    secret.hidden = true
    panel.append(lunar, note, secret)
    card.append(panel)
    const avatar = card.querySelector('.avatar-img')
    let clicks = 0, last = 0, dismissed = ''
    if (avatar) {
      avatar.setAttribute('role', 'button')
      avatar.setAttribute('aria-expanded', 'false')
      avatar.tabIndex = 0
      avatar.addEventListener('click', () => {
        const time = Date.now()
        clicks = time - last > 1200 ? 1 : clicks + 1
        last = time
        if (clicks >= 3 || !secret.hidden) {
          clicks = 0
          secret.hidden = !secret.hidden
          avatar.setAttribute('aria-expanded', String(!secret.hidden))
        }
      })
      avatar.addEventListener('keydown', event => {
        if (['Enter', ' '].includes(event.key)) {
          event.preventDefault()
          if (!event.repeat) avatar.click()
        }
      })
    }
    function update() {
      const now = new Date()
      lunar.replaceChildren(...phase(now))
      avatar?.setAttribute('aria-label', tr('连续按三次发现彩蛋，再按一次收起', 'Press three times for a surprise and once to hide it'))
      secret.textContent = tr('✦ 发现月球足迹，去看看 →', '✦ Follow the lunar footprints →')
      const key = 'trhez:luna-dismissed'
      const today = now.toDateString()
      let skip = dismissed === today
      try { skip ||= localStorage.getItem(key) === today } catch { /* session only */ }
      const greeting = !skip && holiday(now)
      note.hidden = !greeting
      if (!greeting) return
      const close = el('button', '', '×')
      close.type = 'button'
      close.setAttribute('aria-label', tr('关闭节日祝福', 'Dismiss holiday greeting'))
      close.onclick = () => {
        note.hidden = true
        dismissed = today
        try { localStorage.setItem(key, today) } catch { /* session only */ }
      }
      note.replaceChildren(el('span', '', `✧ ${greeting}`), close)
    }
    update()
    new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['lang'] })
    document.addEventListener('visibilitychange', () => { if (!document.hidden) update() })
    window.setInterval(() => { if (!document.hidden) update() }, 1800000)
  }

  if (wall) {
    const events = [
      ['12/23','f0e4b940-37d9-4415-b399-67716b8a6932',0,'博客也能在手机上写了','Writing the blog from a phone'],
      ['12/20','guangxuan',1,'光选 · 用本地 AI 挑照片','Guangxuan · Local AI photo culling'],
      ['12/13','machine-learning-linear-regression',2,'手写线性回归，理解梯度下降','Coding linear regression from scratch'],
      ['11/01','focus-buzz',1,'专注震动 · 手腕上的番茄钟','Focus Buzz · A Pomodoro timer on the wrist'],
      ['10/04','lumistdo',1,'览明贴 · 给桌面贴张便签','LumistDo · Sticky notes for the desktop'],
      ['05/03','machine-learning-data-and-features',2,'数据、特征与第一个模型','Data, features and a first model'],
      ['04/19','东莞第一中学开放日参观记',3,'走进东莞一中的开放日','Open day at Dongguan No. 1 High School'],
      ['04/18','My-First-Blog',0,'博客更新日志的起点','The blog changelog begins']
    ]
    function render() {
      const labels = tr(['本站','开发','学习','生活'], ['Blog','Build','Study','Life'])
      wall.replaceChildren(el('div', 'luna-year', tr('2026 · 一路走来', '2026 · Along the way')))
      for (const [date, slug, type, zh, en] of events) {
        const link = el('a', `luna-event luna-kind-${type}`)
        link.href = slug === 'My-First-Blog' ? '/changes/#v1-0-0' : `/2026/${date}/${slug}/`
        const time = el('time', '', date.replace('/', '.'))
        time.dateTime = `2026-${date.replace('/', '-')}`
        link.append(time, el('span', 'luna-tag', labels[type]), el('strong', '', tr(zh, en)))
        wall.append(link)
      }
    }
    render()
    new MutationObserver(render).observe(root, { attributes: true, attributeFilter: ['lang'] })
  }

  if (lost) {
    const moon = el('div', 'luna-orb')
    moon.setAttribute('aria-hidden', 'true')
    const text = el('div', 'luna-lost')
    const title = el('strong')
    const sub = el('span')
    const actions = el('div', 'luna-actions')
    const home = el('a'), random = el('a')
    home.href = '/'
    random.href = '/#random-post'
    random.dataset.randomPost = ''
    actions.append(home, random)
    text.append(el('h1', '', '404'), title, sub, actions)
    lost.replaceChildren(moon, text)
    lost.classList.add('luna-space')
    function translate() {
      title.textContent = tr('你似乎来到了月球的背面。', 'You reached the far side of the Moon.')
      sub.textContent = tr('这里没有你要找的页面。', 'The page you wanted is not here.')
      home.textContent = tr('返回地球', 'Back to Earth')
      random.textContent = tr('随机传送', 'Random post')
    }
    translate()
    new MutationObserver(translate).observe(root, { attributes: true, attributeFilter: ['lang'] })
  }
})()
