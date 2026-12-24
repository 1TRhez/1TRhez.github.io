// Load as a deferred classic script, with data-api set to the Worker origin.
;(() => {
  const api = document.currentScript?.dataset.api
  const post = document.getElementById('post')
  if (!post || !api || document.getElementById('post-comment')) return
  const endpoint = new URL('/api/comments', api)
  const path = location.pathname
  const root = document.createElement('section')
  root.id = 'post-comment'
  root.setAttribute('aria-label', '留言区')
  // Static markup only. All comment and server text is inserted via textContent.
  root.innerHTML = `
    <style>
      #post-comment { margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--light-grey,#ddd); overflow-wrap: anywhere }
      #post-comment form { display: grid; gap: .75rem; grid-template-columns: minmax(0,1fr) }
      #post-comment input[type=text], #post-comment textarea { display: block; width: 100%; border: 1px solid var(--light-grey,#ddd); padding: .6rem .8rem; background: transparent; color: inherit; font: inherit; font-size: 16px; border-radius: .6rem }
      #post-comment textarea { resize: vertical; min-height: 6rem }
      #post-comment small { display: block; font-size: .9em; color: var(--grey,#777) }
      #post-comment button { background: #17689d; color: white; border-radius: .5rem; padding: .45rem 1rem; width: fit-content; cursor: pointer }
      #post-comment button:disabled { opacity: .6; cursor: default }
      #post-comment .send-row {display:flex;align-items:center;gap:.7rem;flex-wrap:wrap}
      #post-comment .verification {line-height:0;max-width:100%}
      #post-comment .name-warning {color:#c66b31;margin-left:.6em;font-size:.85em}
      #post-comment .reply-context {border-left:3px solid var(--theme-color,#49b1f5);padding-left:.75rem;margin:.5rem 0}
      #post-comment .reply-action {background:transparent;color:var(--theme-color,#17689d);padding:.3rem 0}
      #post-comment .thread {border-top:1px solid var(--light-grey,#ddd);margin-top:1rem;padding-top:1rem}
      #post-comment .reader-note {display:flex;gap:.7rem;align-items:flex-start;margin:.35rem 0 .85rem}
      #post-comment .reader-copy {flex:1;min-width:0;line-height:1.65}
      #post-comment .reader-icon {display:grid;place-items:center;border-radius:50%;width:2.35rem;height:2.35rem;flex:none;font-weight:600;color:#fff;font-size:1rem}
      #post-comment .reader-name {font-size:.94em;font-weight:600}
      #post-comment .reader-text {white-space:pre-wrap;margin:.2rem 0}
      #post-comment .owner-tag {display:inline-block;vertical-align:middle;margin-left:.5em;background:#17689d;color:#fff;font-size:12px;line-height:1.45;padding:0 .42em;border-radius:4px}
      #post-comment .reader-meta {display:flex;align-items:center;gap:.85em;flex-wrap:wrap;font-size:.84em;color:var(--grey,#777)}
      #post-comment .reader-meta .meta-item {display:inline-flex;align-items:center;gap:.32em;white-space:nowrap}
      #post-comment .reader-meta .meta-icon {display:inline-flex;flex:none;width:1.05em;height:1.05em;opacity:.9}
      #post-comment .reader-meta .meta-icon svg {display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      #post-comment .reader-meta button {font:inherit;padding:.15rem 0}
      #post-comment .answers {margin-left:clamp(.9rem,5vw,3.05rem)}
      #post-comment .answers[hidden] {display:none}
      #post-comment .answers .reader-icon {width:1.65rem;height:1.65rem;font-size:.82rem}
      #post-comment .answers .reader-text {display:inline;margin-left:.6em}
      #post-comment .branch {margin-left:.8rem;padding-left:clamp(.55rem,2vw,1.25rem);border-left:1px solid var(--light-grey,#ddd)}
      #post-comment .mention {color:var(--theme-color,#17689d)}
    </style>
    <div class="comment-head"><div class="comment-headline">留言</div></div>
    <form>
      <div class="reply-context" hidden><span></span> <button class="reply-action" type="button">取消回复</button></div>
      <label>昵称<span class="name-warning" role="status" hidden>就你也想冒充我o.O?</span><input type="text" required maxlength="24" autocomplete="nickname" placeholder="怎么称呼你？"></label>
      <label>留言内容<textarea required maxlength="2000" rows="4" placeholder="写下你的想法…"></textarea></label>
      <small>无需注册。留言将公开昵称、IP 属地（不显示具体 IP）、浏览器与设备标识和留言内容。昵称可重名，请认准「站长」标识。请勿填写隐私信息。</small>
      <div class="send-row"><button type="submit" disabled>发送留言</button><span class="verify-state" role="status"></span><div class="verification"></div></div>
      <div class="send-status" role="status"></div>
    </form>
    <div class="notes"></div>
    <div class="load-status" role="status"></div>
    <button class="more-notes" type="button" hidden>加载更多</button>`
  // Keep the form off the page until the API confirms verification is configured.

  const find = selector => root.querySelector(selector)
  const form = find('form')
  const name = find('input')
  const body = find('textarea')
  const submit = find('button[type=submit]')
  const status = find('.send-status')
  const notes = find('.notes')
  const loadStatus = find('.load-status')
  const more = find('.more-notes')
  const context = find('.reply-context')
  const badge = find('.verify-state')
  let parentId = null, key, started = false
  function replyTo(item) {
    if (sending) return
    parentId = item?.id ?? null
    context.hidden = !item
    context.querySelector('span').textContent = item ? `回复 ${item.name}` : ''
    submit.textContent = item ? '发送回复' : '发送留言'
    if (item) body.focus()
  }
  context.querySelector('button').onclick = () => replyTo(null)
  name.oninput = () => {
    find('.name-warning').hidden = !/站主|站长|站長|博主|管理员|admin|1tr|trhez|(?:^|[^a-z0-9])tr(?:$|[^a-z0-9])/i.test(name.value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, ''))
  }
  body.oninput = () => {
    if (!started && key && body.value.trim()) {
      started = true
      if (key === 'cap') return mountCap()
      badge.textContent = '正在验证…'
      verification(key)
    }
  }
  let before, widgetId, token, sending = false, loadId = 0

  function element(tag, text, className = '') {
    const node = document.createElement(tag)
    node.className = className
    node.textContent = text
    return node
  }

  // Static icon set only; labels always come from textContent.
  const metaIcons = {
    location: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="9" r="2.4"/></svg>',
    browser: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.5 4 5.5 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.5-4-9s1.4-6.5 4-9Z"/></svg>',
    chrome: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.2"/><path d="M12 3v5.8M3.4 16.6l5-2.9M20.6 16.6l-5-2.9"/></svg>',
    safari: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m16.2 7.8-2.4 6-6 2.4 2.4-6Z"/></svg>',
    windows: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="1"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="1"/><rect x="13" y="13" width="7.5" height="7.5" rx="1"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M10.5 18.4h3"/></svg>',
    tablet: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.2"/><path d="M10.5 18.4h3"/></svg>',
    monitor: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M8.5 20h7M12 16.5V20"/></svg>'
  }
  const browserIcon = label => /^Chrome/.test(label) ? 'chrome' : /^Safari/.test(label) ? 'safari' : 'browser'
  const deviceIcon = label => /^Windows(?! Phone)/.test(label) ? 'windows'
    : /^(?:iOS|Android|HarmonyOS|Windows Phone)/.test(label) ? 'phone'
      : /^iPadOS/.test(label) ? 'tablet' : 'monitor'

  const records = new Map(), folded = new Set()
  const receiptKey = 'mojian:recall:' + decodeURI(path).normalize('NFC').replace(/index\.html$/, '').replace(/\/?$/, '/')
  let receipt, expiryTimer, withdrawing = false
  function readReceipt() {
    try { receipt = JSON.parse(localStorage.getItem(receiptKey)) } catch {}
    if (!(receipt?.expiresAt > Date.now())) receipt = null
  }
  function remember(value) {
    receipt = value
    try {
      if (value) localStorage.setItem(receiptKey, JSON.stringify(value))
      else localStorage.removeItem(receiptKey)
    } catch {}
  }
  function refreshRecall() {
    clearTimeout(expiryTimer)
    root.querySelectorAll('.recall-action').forEach(node => node.remove())
    readReceipt()
    if (!receipt) return
    const current = receipt
    const target = notes.querySelector(`[data-note="${Number(current.id)}"] .reader-meta`)
    const action = element('button', target ? '撤回' : '撤回最新留言', 'reply-action recall-action')
    action.type = 'button'
    action.title = '发送后两分钟内可撤回'
    action.onclick = async () => {
      if (withdrawing || sending || !confirm('确认撤回这条留言？')) return
      withdrawing = action.disabled = true
      try {
        await call(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'recall', path, id: current.id, recallKey: current.key }) })
        readReceipt()
        if (receipt?.id === current.id) remember(null)
        if (parentId === current.id) replyTo(null)
        status.textContent = '留言已撤回。'
        records.delete(current.id)
        for (const item of records.values()) if (item.parentId === current.id) item.parentName = null
        renderThreads()
        before = undefined
        await load()
      } catch (error) { status.textContent = error.message }
      finally { withdrawing = action.disabled = false; refreshRecall() }
    }
    if (target?.querySelector('button')) target.querySelector('button').after(action)
    else status.append(' ', action)
    expiryTimer = setTimeout(() => {
      readReceipt()
      if (!receipt) remember(null)
      refreshRecall()
    }, Math.max(1, current.expiresAt - Date.now()))
  }
  window.addEventListener('storage', event => { if (event.key === receiptKey) refreshRecall() })
  window.addEventListener('pageshow', refreshRecall)
  function render(item, nested = false) {
    const note = element('div', '', 'reader-note')
    if (item.id) note.dataset.note = item.id
    const icon = item.owner ? element('img', '', 'reader-icon') : element('span', Array.from(item.name)[0], 'reader-icon')
    icon.setAttribute('aria-hidden', 'true')
    if (item.owner) {
      icon.src = '/moon.ico'
      icon.alt = ''
      icon.style.margin = '0'
    } else icon.style.backgroundColor = `hsl(${item.name.codePointAt(0) * 137 % 360} 34% 40%)`
    const copy = element('div', '', 'reader-copy')
    copy.append(element('bdi', item.name, 'reader-name'))
    if (item.owner) copy.append(element('span', '站长', 'owner-tag'))
    const text = element('div', '', 'reader-text')
    if (item.parentId && (nested || !records.has(item.parentId))) {
      text.append(element('span', item.parentName ? `回复 @${item.parentName}：` : '原留言已不可见 · ', 'mention'))
    }
    text.append(item.body)
    const meta = element('div', '', 'reader-meta')
    const metaItem = (icon, label) => {
      const tag = element('span', '', 'meta-item')
      const glyph = element('span', '', 'meta-icon')
      glyph.setAttribute('aria-hidden', 'true')
      glyph.innerHTML = metaIcons[icon] || metaIcons.browser
      tag.append(glyph, document.createTextNode(label))
      return tag
    }
    if (item.createdAt) meta.append(element('span', new Date(item.createdAt).toLocaleString('zh-CN', { dateStyle:'short', timeStyle:'short' })))
    if (item.location) meta.append(metaItem('location', `IP属地：${item.location}`))
    if (item.browser) meta.append(metaItem(browserIcon(item.browser), item.browser))
    if (item.device) meta.append(metaItem(deviceIcon(item.device), item.device))
    if (key && item.id) {
      const action = element('button', '回复', 'reply-action')
      action.type = 'button'
      action.onclick = () => replyTo(item)
      meta.append(action)
    }
    copy.append(text, meta)
    note.append(icon, copy)
    return note
  }

  function renderThreads() {
    const roots = [], byId = new Map()
    for (const item of [...records.values()].sort((a,b) => a.id - b.id)) {
      const parent = byId.get(item.parentId)
      const entry = { item, children: [] }
      byId.set(item.id, entry)
      if (!parent) roots.push(entry)
      else {
        const group = parent.group || parent
        entry.group = parent.group || entry
        group.children.push(entry)
      }
      if (item.reply) (entry.group || entry).children.push({ item: {
        name: '1TRhez', owner: true, body: item.reply, parentName: item.name, parentId: item.id
      }, children: [] })
    }
    const fragment = document.createDocumentFragment()
    for (const { item, children } of roots.reverse()) {
      const thread = element('div', '', 'thread')
      const top = render(item)
      thread.append(top)
      if (children.length) {
        const answers = element('div', '', 'answers')
        answers.id = `answers-${item.id}`
        let count = children.length
        for (const child of children) {
          answers.append(render(child.item))
          if (!child.children.length) continue
          const branch = element('div', '', 'branch')
          count += child.children.length
          for (const sub of child.children) branch.append(render(sub.item, true))
          answers.append(branch)
        }
        const toggle = element('button', '', 'reply-action')
        toggle.type = 'button'
        toggle.setAttribute('aria-controls', answers.id)
        function sync() {
          answers.hidden = folded.has(item.id)
          toggle.setAttribute('aria-expanded', String(!answers.hidden))
          toggle.textContent = `${answers.hidden ? '展开' : '收起'} ${count} 条回复 ${answers.hidden ? '⌄' : '⌃'}`
        }
        toggle.onclick = () => {
          if (answers.hidden) folded.delete(item.id)
          else folded.add(item.id)
          sync()
        }
        sync()
        top.querySelector('.reader-meta').append(toggle)
        thread.append(answers)
      }
      fragment.append(thread)
    }
    notes.replaceChildren(fragment)
    refreshRecall()
  }

  async function mountCap() {
    const asset = file => new URL('/vendor/' + file, api).href
    const loadScript = file => new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = asset(file)
      script.onload = resolve
      script.onerror = reject
      document.head.append(script)
    })
    try {
      window.CAP_CUSTOM_WASM_URL = asset('wasm-hashes.min.js')
      await loadScript('cap.min.js')
      const widget = document.createElement('cap-widget')
      widget.id = 'comment-cap'
      widget.style.cssText = 'display:none;--cap-border-radius:14px;--cap-color:var(--font-color,#263747);--cap-background:var(--card-bg,#fff);--cap-spinner-color:var(--theme-color,#49b1f5)'
      widget.setAttribute('data-cap-api-endpoint', new URL('/api/cap/', api).href)
      for (const [key, value] of Object.entries({ 'initial-state':'人机验证', 'verifying-label':'正在验证…', 'solved-label':'验证通过', 'error-label':'验证失败', 'retry-label':'重试', 'slow-label':'请稍候…' })) {
        widget.setAttribute('data-cap-i18n-' + key, value)
      }
      widget.addEventListener('error', () => {
        status.textContent = '验证未完成，请重试。'
        submit.disabled = false
      })
      widget.addEventListener('solve', () => { submit.disabled = false })
      find('.verification').append(widget)
      submit.dataset.capFloating = '#comment-cap'
      submit.addEventListener('click', event => {
        if (sending || withdrawing || !form.reportValidity() || !body.value.trim() || !name.value.trim()) {
          event.preventDefault()
          event.stopImmediatePropagation()
          if (!sending && !withdrawing) status.textContent = '请填写昵称和留言内容。'
          return
        }
        if (!submit.dataset.capToken) {
          status.textContent = ''
          submit.disabled = true
        }
      }, true)
      await loadScript('cap-floating.min.js')
      submit.disabled = false
    } catch {
      status.textContent = '验证组件加载失败，请刷新页面重试。'
    }
  }

  function authorize(value) {
    token = value
    badge.textContent = value ? '✓ 验证通过' : '正在验证…'
    submit.disabled = sending || !token
  }

  function verification(sitekey) {
    const failed = () => {
      authorize('')
      badge.textContent = ''
      status.textContent = '验证加载失败，请检查网络后刷新页面。'
    }
    if (!sitekey) return failed()
    const mount = () => {
      try {
        widgetId = window.turnstile.render(find('.verification'), {
          sitekey, action: 'comment', size: 'normal', appearance: 'interaction-only', callback: authorize,
          'before-interactive-callback': () => { badge.textContent = '' },
          'expired-callback': () => authorize(''), 'error-callback': failed
        })
      } catch { failed() }
    }
    if (window.turnstile) return mount()
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.onload = mount
    script.onerror = failed
    document.head.append(script)
  }

  async function call(url, options) {
    const response = await fetch(url, { credentials: 'omit', cache: 'no-store',
      signal: AbortSignal.timeout(20000), ...options })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || '留言服务暂不可用')
    return result
  }

  async function load() {
    const id = ++loadId
    more.hidden = true
    loadStatus.textContent = '正在读取留言…'
    const url = new URL(endpoint)
    url.searchParams.set('path', path)
    if (before) url.searchParams.set('before', before)
    try {
      const { items, siteKey, cap } = await call(url)
      if (id !== loadId) return
      if (!cap && !siteKey && !items.length && !before) return
      if (!root.isConnected) post.append(root)
      key = cap ? 'cap' : siteKey
      form.hidden = !key
      form.style.display = key ? '' : 'none'
      if (key && body.value) body.oninput()
      if (!before) records.clear()
      for (const item of items) records.set(item.id, item)
      renderThreads()
      loadStatus.textContent = notes.childElementCount ? '' : '还没有留言，来写第一条吧。'
      before = items.at(-1)?.id
      more.textContent = '加载更多'
      more.hidden = items.length < 30
    } catch {
      if (id !== loadId) return
      loadStatus.textContent = '暂时无法读取留言。'
      more.textContent = '重试'
      more.hidden = false
    }
  }

  more.onclick = load
  form.onsubmit = async event => {
    event.preventDefault()
    if (key === 'cap') token = submit.dataset.capToken ? 'cap:' + submit.dataset.capToken : ''
    if (!token || sending || withdrawing) return
    sending = submit.disabled = more.disabled = name.readOnly = body.readOnly = true
    status.textContent = '正在发送…'
    try {
      readReceipt()
      const recallKey = receipt?.key || Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('')
      const result = await call(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.value, body: body.value, path, token, parentId, recallKey })
      })
      if (result.id) remember({ id: result.id, key: recallKey, expiresAt: result.expiresAt })
      body.value = ''
      parentId = null
      context.hidden = true
      submit.textContent = '发送留言'
      if (result.status === 'pending') {
        status.textContent = '留言已提交，站主审核后显示。'
      } else {
        status.textContent = '留言已发布。'
        before = undefined
        await load()
      }
    } catch (error) {
      status.textContent = error.name === 'Error' ? error.message : '无法确认发送结果，请稍后查看留言。'
    } finally {
      sending = more.disabled = name.readOnly = body.readOnly = false
      refreshRecall()
      if (key === 'cap') {
        token = ''
        delete submit.dataset.capToken
        delete submit.dataset.capProgress
        find('cap-widget').reset()
        submit.disabled = false
      } else if (!body.value && widgetId !== undefined) {
        authorize('')
        window.turnstile.remove(widgetId)
        widgetId = undefined
        started = false
        badge.textContent = ''
      } else {
        authorize('')
        window.turnstile.reset(widgetId)
      }
    }
  }
  load()
})()
