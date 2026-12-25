// Load as a deferred classic script, with data-api set to the Worker origin.
;(() => {
  const api = document.currentScript?.dataset.api
  const about = /^\/about(?:\/index\.html|\/)?$/.test(location.pathname) && document.getElementById('about-discussion')
  const questions = /^\/questions(?:\/index\.html|\/)?$/.test(location.pathname) && document.getElementById('anonymous-questions')
  const friend = document.querySelector('.friend-apply')
  const moment = new URLSearchParams(location.search).get('id')
  const single = /^[a-f0-9-]{36}$/.test(moment) && document.getElementById('orbit-moments')
  const changes = document.getElementById('orbit-changes')
  const post = questions || about || friend || changes?.parentElement || single?.parentElement || document.getElementById('post')
  if (!post || !api || document.getElementById('post-comment')) return
  const endpoint = new URL('/api/comments', api)
  const path = changes ? '/2026/04/18/My-First-Blog/' : single ? `/moments/${moment}/` : location.pathname
  const root = document.createElement('section')
  root.id = 'post-comment'
  root.setAttribute('aria-label', questions ? '匿名问答' : '留言区')
  const scripts = new Map()
  const asset = file => new URL('/vendor/' + file, api).href
  const turnstileURL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  // Static markup only. All comment and server text is inserted via textContent.
  root.innerHTML = `
    <style>
      #post-comment { margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--light-grey,#ddd); overflow-wrap: anywhere }
      #post-comment form { display: grid; gap: .75rem; grid-template-columns: minmax(0,1fr) }
      #post-comment .visitor-fields {display:flex;gap:.75rem;flex-wrap:wrap;align-items:end}
      #post-comment .visitor-fields label {flex:1 1 230px;min-width:0}
      #post-comment .visitor-fields label.website {flex:1.2 1 320px}
      #post-comment .visitor-fields input {box-sizing:border-box;min-width:0}
      #post-comment .website input::placeholder {font-size:14px;color:var(--grey,#777);opacity:1}
      #post-comment .visitor-avatar {position:relative;overflow:hidden}
      #post-comment .visitor-avatar img {position:absolute;inset:0;margin:0;width:100%;height:100%;object-fit:cover;background:var(--card-bg,#fff)}
      #post-comment .reader-copy a.reader-name:any-link {color:inherit;text-decoration:none;border:0;background:none;box-shadow:none}
      #post-comment .reader-copy a.reader-name::after {content:none}
      #post-comment input[type=text], #post-comment textarea { display: block; width: 100%; border: 1px solid var(--light-grey,#ddd); padding: .6rem .8rem; background: transparent; color: inherit; font: inherit; font-size: 16px; border-radius: .6rem }
      #post-comment textarea { resize: vertical; min-height: 6rem }
      #post-comment small { display: block; font-size: .9em; color: var(--grey,#777) }
      #post-comment button { background: #17689d; color: white; border-radius: .5rem; padding: .45rem 1rem; width: fit-content; cursor: pointer }
      #post-comment button:disabled { opacity: .6; cursor: default }
      #post-comment .send-row {display:flex;align-items:center;gap:.7rem;flex-wrap:wrap}
      #post-comment .verification {line-height:0;max-width:100%}
      /* Cap paints its verifying text with background-clip:text. A zero-height line clips it. */
      #post-comment cap-widget {line-height:1.5;--cap-border-radius:14px;--cap-color:#263747;--cap-background:#fff;--cap-border-color:#dce5ef;--cap-spinner-color:#258aca;color-scheme:light}
      [data-theme='dark'] #post-comment cap-widget {--cap-color:#eef5ff;--cap-background:#232932;--cap-border-color:#424c59;--cap-spinner-color:#76caff;color-scheme:dark}
      #post-comment .name-warning {color:#c66b31;margin-left:.6em;font-size:.85em}
      #post-comment .reply-context {border-left:3px solid var(--theme-color,#49b1f5);padding-left:.75rem;margin:.5rem 0}
      #post-comment .reply-action {background:transparent;color:var(--theme-color,#17689d);padding:.3rem 0}
      #post-comment .thread {border-top:1px solid var(--light-grey,#ddd);margin-top:1rem;padding-top:1rem}
      #post-comment .reader-note {display:flex;gap:.7rem;align-items:flex-start;margin:.35rem 0 .85rem}
      #post-comment .reader-copy {flex:1;min-width:0;line-height:1.65}
      #post-comment .reader-icon {display:grid;place-items:center;border-radius:50%;width:2.35rem;height:2.35rem;flex:none;font-weight:600;color:#fff;font-size:1rem}
      #post-comment .reader-name, #post-comment .reader-name bdi {font-size:.94em;font-weight:700}
      #post-comment .reader-name bdi {font-size:inherit}
      #post-comment .reader-text {white-space:pre-wrap;margin:.2rem 0}
      #post-comment .owner-tag {display:inline-block;vertical-align:middle;margin-left:.5em;background:#17689d;color:#fff;font-size:12px;line-height:1.45;padding:0 .42em;border-radius:4px}
      #post-comment .reader-meta {display:flex;align-items:center;gap:.85em;flex-wrap:wrap;font-size:.84em;color:var(--grey,#777)}
      #post-comment .reader-meta .meta-item {display:inline-flex;align-items:center;gap:.32em;white-space:nowrap}
      #post-comment .reader-meta .meta-icon {display:inline-flex;flex:none;width:1.05em;height:1.05em;opacity:.9}
      #post-comment .reader-meta .meta-icon svg {display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      #post-comment .reader-meta button {font:inherit;padding:.15rem 0}
      #post-comment .reaction-actions {display:inline-flex;align-items:center;flex-wrap:wrap;gap:.4em}
      #post-comment .reader-meta .reaction-action {display:inline-flex;align-items:center;gap:.32em;width:auto;padding:.24em .62em;border:1px solid var(--light-grey,#ddd);border-radius:999px;background:transparent;color:var(--grey,#777);font:inherit;line-height:1.25;cursor:pointer;transition:color .18s,background .18s,border-color .18s}
      #post-comment .reaction-action .reaction-icon {display:inline-flex;flex:none;width:1.05em;height:1.05em}
      #post-comment .reaction-action .reaction-icon svg {display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      #post-comment .reaction-action .reaction-count {min-width:1em;text-align:center;font-variant-numeric:tabular-nums}
      #post-comment .reader-meta .reaction-action:hover:not(:disabled):not(.active-like):not(.active-dislike) {color:var(--theme-color,#17689d);border-color:rgba(73,177,245,.5);background:rgba(73,177,245,.08)}
      #post-comment .reader-meta .reaction-action.active-like {color:#17689d;border-color:rgba(73,177,245,.5);background:rgba(73,177,245,.12)}
      #post-comment .reader-meta .reaction-action.active-dislike {color:#c66b31;border-color:rgba(198,107,49,.45);background:rgba(198,107,49,.11)}
      #post-comment .reader-meta .reaction-action.active-like:hover:not(:disabled) {color:#17689d;border-color:rgba(73,177,245,.65);background:rgba(73,177,245,.17)}
      #post-comment .reader-meta .reaction-action.active-dislike:hover:not(:disabled) {color:#c66b31;border-color:rgba(198,107,49,.6);background:rgba(198,107,49,.16)}
      #post-comment .reader-meta .reaction-action:disabled {opacity:.58;cursor:default}
      #post-comment .reader-meta .reaction-action[aria-pressed='true']:disabled {opacity:1}
      [data-theme='dark'] #post-comment .reader-meta .reaction-action.active-like {color:#80ceff;border-color:rgba(128,206,255,.38);background:rgba(128,206,255,.12)}
      [data-theme='dark'] #post-comment .reader-meta .reaction-action.active-dislike {color:#f3a579;border-color:rgba(243,165,121,.4);background:rgba(243,165,121,.12)}
      [data-theme='dark'] #post-comment .reader-meta .reaction-action.active-like:hover:not(:disabled) {color:#80ceff;border-color:rgba(128,206,255,.55);background:rgba(128,206,255,.18)}
      [data-theme='dark'] #post-comment .reader-meta .reaction-action.active-dislike:hover:not(:disabled) {color:#f3a579;border-color:rgba(243,165,121,.55);background:rgba(243,165,121,.18)}
      #post-comment .reader-meta .reaction-note {font-size:.9em;color:var(--grey,#777)}
      #post-comment .answers {margin-left:clamp(.9rem,5vw,3.05rem)}
      #post-comment .answers[hidden] {display:none}
      #post-comment .answers .reader-icon {width:1.65rem;height:1.65rem;font-size:.82rem}
      #post-comment .answers .reader-text {display:inline;margin-left:.6em}
      #post-comment .branch {margin-left:.8rem;padding-left:clamp(.55rem,2vw,1.25rem);border-left:1px solid var(--light-grey,#ddd)}
      #post-comment .mention {color:var(--theme-color,#17689d)}
      #about-discussion #post-comment {border:0;padding:0}
      #anonymous-questions #post-comment {margin:0;border:0;padding:0}
      #post-comment .about-panel {padding:clamp(.8rem,3vw,1.5rem);border:1px solid var(--light-grey,#ddd);border-radius:1rem;background:var(--card-bg,#fff);min-width:0;box-shadow:0 5px 18px #1634560a}
      #post-comment .question-box {margin-bottom:1.5rem;background:linear-gradient(135deg,rgba(73,177,245,.1),transparent 60%),var(--card-bg,#fff)}
      #post-comment .question-heading {display:flex;align-items:center;gap:.5rem;margin:1.25rem 0 .75rem}
      #post-comment .question-heading strong {margin-right:auto;font-size:1.1em}
      #post-comment .question-heading button {padding:.35rem .75rem}
      #post-comment .question-wall {display:flex;gap:1rem;overflow-x:auto;scroll-snap-type:x proximity;scrollbar-color:var(--theme-color,#49b1f5) transparent;padding-bottom:.6rem}
      #post-comment .question-card {box-sizing:border-box;flex:0 0 min(86%,22rem);min-width:0;scroll-snap-align:start;padding:1rem;border:1px solid var(--light-grey,#ddd);border-radius:.9rem;background:rgba(73,177,245,.07);line-height:1.7;max-height:24rem;overflow:auto}
      #post-comment .question-card b {color:#17689d}
      [data-theme='dark'] #post-comment .question-card b {color:#80ceff}
      #post-comment .question-card div {white-space:pre-wrap;overflow-wrap:anywhere}
      #post-comment .question-card div + b {display:block;margin-top:.75rem}
      #post-comment .question-card {display:flex;flex-direction:column}
      #post-comment .question-card time {margin-top:auto;padding-top:.45rem;text-align:right;font-size:.78rem;line-height:1.4;color:var(--font-color,#555);opacity:.72;font-variant-numeric:tabular-nums}
      #post-comment .question-box [hidden] {display:none}
      #post-comment .question-box .verification:not(:empty) {flex:0 0 min(100%, 230px);min-width:0}
      #post-comment .question-box cap-widget {display:block;width:100%;--cap-widget-width:100%}
      @media (prefers-reduced-motion:no-preference) { #post-comment .question-wall {scroll-behavior:smooth} }
    </style>`
  if (questions) return mountQuestions()
  root.insertAdjacentHTML('beforeend', `
    <div class="comment-head"><div class="comment-headline">留言</div></div>
    <form>
      <div class="reply-context" hidden><span></span> <button class="reply-action" type="button">取消回复</button></div>
      <div class="visitor-fields">
        <label>昵称<span class="name-warning" role="status" hidden>就你也想冒充我o.O?</span><input type="text" required maxlength="24" autocomplete="nickname" placeholder="怎么称呼你？"></label>
        <label class="website">网站<input type="text" inputmode="url" autocomplete="url" autocapitalize="none" spellcheck="false" maxlength="1024" placeholder="输入网站URL或头像图片链接（可选）"></label>
      </div>
      <label>留言内容<textarea required maxlength="2000" rows="4" placeholder="写下你的想法…"></textarea></label>
      <small>无需注册。留言将公开昵称、IP 属地（不显示具体 IP）、浏览器与设备标识和留言内容。完整 IP 仅供站长管理。网站或头像链接选填，随留言公开，头像由外站加载。昵称可重名，请认准「站长」标识。请勿填写隐私信息。</small>
      <div class="send-row"><button type="submit" disabled>发送留言</button><span class="verify-state" role="status"></span><div class="verification"></div></div>
      <div class="send-status" role="status"></div>
    </form>
    <div class="notes"></div>
    <div class="load-status" role="status"></div>
    <button class="more-notes" type="button" hidden>加载更多</button>`)
  // Keep the form off the page until the API confirms verification is configured.

  const find = selector => root.querySelector(selector)
  const form = find('form')
  const name = find('input')
  const website = find('.website input')
  const body = find('textarea')
  if (friend) {
    find('.website').remove()
    find('.comment-headline').textContent = '在线申请友链'
    body.placeholder = '描述：\n站点：https://…\n图片：https://…'
    find('small').textContent = '仅站长审核。填写昵称、描述、站点与头像地址（限两个 HTTPS 链接），通过后以友链形式展示。后台记录 IP、浏览器与设备信息。'
  }
  window.addEventListener('orbit:errata', event => {
    if (body.readOnly || form.hidden || !root.isConnected) return
    if (body.value && !confirm('替换正在输入的留言？')) return
    replyTo(null)
    body.value = '【勘误】' + String(event.detail.text).slice(0,600) + '\n建议改为：'
    body.dispatchEvent(new Event('input'))
    body.focus()
  })
  const submit = find('button[type=submit]')
  const status = find('.send-status')
  const notes = find('.notes')
  const loadStatus = find('.load-status')
  const more = find('.more-notes')
  const context = find('.reply-context')
  const badge = find('.verify-state')
  const challenge = find('.verification')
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
    monitor: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M8.5 20h7M12 16.5V20"/></svg>',
    like: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>',
    dislike: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg>'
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
    const anchor = target?.querySelector('.reply-action:not(.recall-action)')
    if (anchor) anchor.after(action)
    else if (target) target.append(action)
    else status.append(' ', action)
    expiryTimer = setTimeout(() => {
      readReceipt()
      if (!receipt) remember(null)
      refreshRecall()
    }, Math.max(1, current.expiresAt - Date.now()))
  }
  window.addEventListener('storage', event => { if (event.key === receiptKey) refreshRecall() })
  window.addEventListener('pageshow', refreshRecall)
  function reactionButtons(item) {
    const wrap = element('span', '', 'reaction-actions')
    const note = element('span', '', 'reaction-note')
    note.setAttribute('role', 'status')
    const make = (kind, icon) => {
      const button = element('button', '', `reaction-action reaction-${kind}`)
      button.type = 'button'
      const glyph = element('span', '', 'reaction-icon')
      glyph.setAttribute('aria-hidden', 'true')
      glyph.innerHTML = metaIcons[icon]
      button.append(glyph, element('span', '', 'reaction-count'))
      return button
    }
    const like = make('like', 'like')
    const dislike = make('dislike', 'dislike')
    let busy = false
    function sync(fresh) {
      if (fresh) {
        item.likes = Number(fresh.likes) || 0
        item.dislikes = Number(fresh.dislikes) || 0
        item.reaction = fresh.reaction === 1 || fresh.reaction === -1 ? fresh.reaction : 0
      }
      like.classList.toggle('active-like', item.reaction === 1)
      dislike.classList.toggle('active-dislike', item.reaction === -1)
      like.setAttribute('aria-pressed', String(item.reaction === 1))
      dislike.setAttribute('aria-pressed', String(item.reaction === -1))
      like.setAttribute('aria-label', `${item.reaction === 1 ? '取消点赞' : '点赞'}，当前 ${item.likes} 个赞`)
      dislike.setAttribute('aria-label', `${item.reaction === -1 ? '取消点踩' : '点踩'}，当前 ${item.dislikes} 个踩`)
      like.querySelector('.reaction-count').textContent = String(item.likes)
      dislike.querySelector('.reaction-count').textContent = String(item.dislikes)
      like.disabled = dislike.disabled = busy
    }
    async function vote(value) {
      if (busy) return
      const next = item.reaction === value ? 0 : value
      busy = true
      note.textContent = ''
      sync()
      try {
        const result = await call(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'react', path, id: item.id, value: next }) })
        sync(result)
      } catch (error) {
        if (error.result?.reaction !== undefined) sync(error.result)
        note.textContent = error.name === 'Error' ? error.message : '操作失败，请稍后再试'
      } finally {
        busy = false
        sync()
      }
    }
    like.onclick = () => vote(1)
    dislike.onclick = () => vote(-1)
    sync()
    wrap.append(like, dislike, note)
    return wrap
  }
  function visitorProfile(item, icon, copy) {
    const label = element('bdi', item.name, 'reader-name')
    copy.append(label)
    if (item.owner || !item.website) return
    let url
    try { url = new URL(item.website) } catch { return }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return
    const direct = /\.(?:avif|webp|png|apng|jpe?g|gif|bmp|ico|svg)$/i.test(url.pathname)
    const img = element('img', '', 'no-lightbox')
    img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'
    icon.classList.add('visitor-avatar')
    const source = new URL(url.href)
    source.protocol = 'https:'
    function site() {
      const a = element('a', '', 'reader-name')
      a.href = url.href; a.target = '_blank'; a.rel = 'ugc nofollow noopener noreferrer'
      a.title = url.hostname
      label.replaceWith(a); label.className = ''; a.append(label)
      img.onerror = () => img.remove()
      img.src = new URL('/favicon.ico', source).href
    }
    // Extensionless image endpoints can be decoded by the browser without CORS.
    if (direct || (source.pathname !== '/' || source.search) && !/\/(?:$)|\.html?$/i.test(source.pathname)) {
      img.onerror = direct ? () => img.remove() : site
      img.src = source.href
    } else site()
    icon.append(img)
  }

  function render(item, nested = false) {
    const note = element('div', '', 'reader-note')
    if (item.id) note.dataset.note = item.id
    const icon = item.owner ? element('img', '', 'reader-icon') : element('span', Array.from(item.name)[0], 'reader-icon')
    icon.setAttribute('aria-hidden', 'true')
    if (item.owner) {
      icon.src = '/moon.ico'
      icon.alt = ''
      icon.style.margin = '0'
    } else icon.style.backgroundColor = `hsl(${item.name.codePointAt(0) * 137 % 360} 34% var(--reader-lightness, 40%))`
    const copy = element('div', '', 'reader-copy')
    visitorProfile(item, icon, copy)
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
    if (item.id && typeof item.likes === 'number' && typeof item.dislikes === 'number' && typeof item.reaction === 'number') {
      meta.append(reactionButtons(item))
    }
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

  function loadScript(src) {
    if (!scripts.has(src)) scripts.set(src, new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.onload = resolve
      script.onerror = reject
      document.head.append(script)
    }))
    return scripts.get(src)
  }
  async function capWidget() {
    window.CAP_CUSTOM_WASM_URL = asset('wasm-hashes.min.js')
    await loadScript(asset('cap.min.js'))
    const widget = document.createElement('cap-widget')
    widget.setAttribute('data-cap-api-endpoint', new URL('/api/cap/', api).href)
    for (const [key, value] of Object.entries({ 'initial-state':'人机验证', 'verifying-label':'正在验证…', 'solved-label':'验证通过', 'error-label':'验证失败', 'retry-label':'重试', 'slow-label':'请稍候…' })) {
      widget.setAttribute('data-cap-i18n-' + key, value)
    }
    return widget
  }
  async function mountCap() {
    try {
      const widget = await capWidget()
      widget.id = 'comment-cap'
      widget.style.display = 'none'
      widget.addEventListener('error', () => {
        status.textContent = '验证未完成，请重试。'
        submit.disabled = false
      })
      widget.addEventListener('solve', () => { submit.disabled = false })
      challenge.append(widget)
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
      await loadScript(asset('cap-floating.min.js'))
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
        widgetId = window.turnstile.render(challenge, {
          sitekey, action: 'comment', size: about ? 'compact' : 'normal', appearance: 'interaction-only', callback: authorize,
          'before-interactive-callback': () => { badge.textContent = '' },
          'expired-callback': () => authorize(''), 'error-callback': failed
        })
      } catch { failed() }
    }
    if (window.turnstile) return mount()
    loadScript(turnstileURL).then(mount, failed)
  }

  async function call(url, options) {
    const response = await fetch(url, { credentials: 'omit', cache: 'no-store',
      signal: AbortSignal.timeout(20000), ...options })
    const result = await response.json()
    if (!response.ok) {
      const failure = new Error(result.error || '留言服务暂不可用')
      failure.result = result
      throw failure
    }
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
      if (!cap && !siteKey && !items.length && !before) {
        loadStatus.textContent = '留言暂未开放。'
        return
      }
      if (!root.isConnected) post.append(root)
      if (friend) submit.textContent = '提交申请'
      key = cap ? 'cap' : siteKey
      form.hidden = !key
      form.style.display = key ? '' : 'none'
      if (key && body.value) body.oninput()
      if (!before) records.clear()
      for (const item of items) records.set(item.id, item)
      renderThreads()
      loadStatus.textContent = friend || notes.childElementCount ? '' : '还没有留言，来写第一条吧。'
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
    sending = submit.disabled = more.disabled = website.readOnly = name.readOnly = body.readOnly = true
    status.textContent = '正在发送…'
    try {
      readReceipt()
      const recallKey = receipt?.key || Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('')
      const result = await call(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.value, website: website.value.trim() || undefined, body: body.value, path, token, parentId, recallKey })
      })
      if (result.id) remember({ id: result.id, key: recallKey, expiresAt: result.expiresAt })
      body.value = ''
      parentId = null
      context.hidden = true
      submit.textContent = friend ? '提交申请' : '发送留言'
      if (result.status === 'pending') {
        status.textContent = friend ? '已提交申请，等待站主审核。' : '留言已提交，站主审核后显示。'
      } else {
        status.textContent = '留言已发布。'
        before = undefined
        await load()
      }
    } catch (error) {
      status.textContent = error.name === 'Error' ? error.message : '无法确认发送结果，请稍后查看留言。'
    } finally {
      sending = more.disabled = website.readOnly = name.readOnly = body.readOnly = false
      refreshRecall()
      if (key === 'cap') {
        token = ''
        delete submit.dataset.capToken
        delete submit.dataset.capProgress
        challenge.querySelector('cap-widget').reset()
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
  function mountQuestions() {
    // Keep the original API key so existing questions and replies stay visible.
    const path = '/about/questions/'
    const panel = element('section', '', 'about-panel question-box')
    panel.setAttribute('aria-label', '匿名问答')
    panel.innerHTML = `
      <div class="comment-head"><div class="comment-headline">匿名提问</div></div>
      <form hidden>
        <label>想问我什么？<textarea required maxlength="2000" rows="3" placeholder="关于摄影、骑行，或是别的什么…"></textarea></label>
        <small>不用留名。站长回答后，问题和回答才会一起公开。请勿写入个人信息。</small>
        <div class="send-row"><button type="submit" disabled>匿名提问</button><div class="verification"></div></div>
        <div role="status"></div>
      </form>
      <div class="question-heading"><strong>问答墙</strong>
        <button type="button" aria-label="上一条问答" hidden>←</button>
        <button type="button" aria-label="下一条问答" hidden>→</button>
      </div>
      <div class="question-wall" role="region" aria-label="已回答的问题，可横向滚动" tabindex="0" hidden></div>
      <div class="wall-status" role="status"></div>
      <button class="more-questions" type="button" hidden>加载更多问答</button>`
    const form = panel.querySelector('form')
    const body = form.querySelector('textarea')
    const submit = form.querySelector('button')
    const slot = form.querySelector('.verification')
    const status = form.querySelector('[role=status]')
    const wall = panel.querySelector('.question-wall')
    const arrows = panel.querySelectorAll('.question-heading button')
    const message = panel.querySelector('.wall-status')
    const more = panel.querySelector('.more-questions')
    let before, cap, siteKey, widget, started = false, sending = false, token = ''
    const authorize = value => {
      token = value
      submit.disabled = sending || !value
    }
    body.oninput = async () => {
      if (started || !body.value.trim()) return
      started = true
      const failed = () => {
        authorize('')
        status.textContent = '验证未完成，请重试或刷新页面。'
      }
      try {
        status.textContent = '正在加载验证…'
        if (cap) {
          widget = await capWidget()
          widget.addEventListener('solve', event => authorize('cap:' + event.detail.token))
          widget.addEventListener('reset', () => authorize(''))
          widget.addEventListener('error', failed)
          slot.append(widget)
        } else {
          if (!window.turnstile) await loadScript(turnstileURL)
          widget = window.turnstile.render(slot, {
            sitekey: siteKey, action: 'comment', size: 'compact', callback: authorize,
            'expired-callback': () => authorize(''), 'error-callback': failed
          })
        }
        status.textContent = ''
      } catch { failed() }
    }
    form.onsubmit = async event => {
      event.preventDefault()
      if (sending || !token) return
      if (!body.value.trim()) {
        status.textContent = '请先写下问题。'
        return
      }
      sending = submit.disabled = body.readOnly = true
      status.textContent = '正在发送…'
      try {
        await call(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, question: true, body: body.value, token }) })
        body.value = ''
        status.textContent = '问题已送达，回答后会出现在问答墙上。'
      } catch (error) {
        status.textContent = error.name === 'Error' ? error.message : '无法确认提交结果，请稍后再试。'
      } finally {
        sending = body.readOnly = false
        authorize('')
        if (cap) widget.reset()
        else window.turnstile.reset(widget)
      }
    }
    arrows.forEach((arrow, index) => {
      arrow.onclick = () => wall.scrollBy({ left: (index ? 1 : -1) *
        (wall.children[1].offsetLeft - wall.children[0].offsetLeft) })
    })
    async function loadQuestions() {
      const url = new URL(endpoint)
      url.searchParams.set('path', path)
      if (before) url.searchParams.set('before', before)
      more.hidden = true
      message.textContent = '正在读取问答…'
      try {
        const result = await call(url)
        // Do not render old comments or send a question to an older Worker.
        if (!result.questions) {
          message.textContent = '匿名问答暂未开放。'
          return
        }
        if (!before) {
          cap = result.cap
          siteKey = result.siteKey
          form.hidden = !cap && !siteKey
        }
        for (const item of result.items) {
          if (!item.question || !item.reply) continue
          const card = element('div', '', 'question-card')
          card.tabIndex = 0
          card.append(element('b', '匿名问'), element('div', item.body),
            element('b', '1TRhez 答'), element('div', item.reply))
          if (item.askedOn) {
            const date = element('time', item.askedOn)
            date.dateTime = item.askedOn
            date.title = `提问日期：${item.askedOn}`
            card.append(date)
          }
          wall.append(card)
        }
        wall.hidden = !wall.childElementCount
        for (const arrow of arrows) arrow.hidden = wall.childElementCount < 2
        message.textContent = wall.hidden ? (form.hidden ? '匿名问答暂未开放。' : '还没有回答，来问第一个问题吧。') : ''
        before = result.items.at(-1)?.id
        more.textContent = '加载更多问答'
        more.hidden = result.items.length < 30
      } catch {
        message.textContent = '暂时无法读取问答。'
        more.textContent = '重试'
        more.hidden = false
      }
    }
    root.append(panel)
    post.append(root)
    more.onclick = loadQuestions
    loadQuestions()
  }
  if (about) {
    form.style.display = 'none'
    const ordinary = element('section', '', 'about-panel')
    ordinary.append(...root.querySelectorAll(':scope > :not(style)'))
    root.append(ordinary)
    post.append(root)
  }
  load()
})()
