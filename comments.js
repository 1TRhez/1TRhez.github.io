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
      #post-comment .reader-note { border-top: 1px solid var(--light-grey,#ddd); margin: 1rem 0; padding-top: 1rem }
      #post-comment .reader-text { white-space: pre-wrap; margin: .5rem 0 }
      #post-comment .owner-note { border-left: 3px solid var(--theme-color,#49b1f5); padding-left: 1rem; margin: 1rem 0 }
      #post-comment .owner-note strong { background: #17689d; color: white; font-size: .9em; padding: .1rem .5rem; border-radius: .4rem }
    </style>
    <div class="comment-head"><div class="comment-headline">留言</div></div>
    <form>
      <div class="reply-context" hidden><span></span> <button class="reply-action" type="button">取消回复</button></div>
      <label>昵称<span class="name-warning" role="status" hidden>就你也想冒充我o.O?</span><input type="text" required maxlength="24" autocomplete="nickname" placeholder="怎么称呼你？"></label>
      <label>留言内容<textarea required maxlength="2000" rows="4" placeholder="写下你的想法…"></textarea></label>
      <small>无需注册。留言将公开昵称、脱敏 IP 前缀和大致地区。昵称可重名，只有带蓝色「站主」标记的留言和回复来自站主。请勿填写隐私信息。</small>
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

  function render(item) {
    const note = element('div', '', 'reader-note')
    const date = new Date(item.createdAt).toLocaleString('zh-CN')
    if (item.parentId) note.append(element('small', item.parentName ? `回复 ${item.parentName}：${item.excerpt}` : '原留言已不可见', 'reply-context'))
    if (item.owner) {
      note.classList.add('owner-note')
      note.append(element('strong', '站主'), ' ')
    }
    note.append(element('bdi', item.name), element('div', item.body, 'reader-text'),
      element('small', item.location ? `${date} · ${item.location}` : date))
    if (item.reply) {
      const reply = element('div', '', 'owner-note')
      reply.append(element('strong', '站主'), element('div', item.reply, 'reader-text'))
      note.append(reply)
    }
    if (key) {
      const action = element('button', '回复', 'reply-action')
      action.type = 'button'
      action.onclick = () => replyTo(item)
      note.append(action)
    }
    notes.append(note)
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
          sitekey, action: 'comment', size: 'compact', appearance: 'interaction-only', callback: authorize,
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
      const { items, siteKey } = await call(url)
      if (id !== loadId) return
      if (!siteKey && !items.length && !before) return
      if (!root.isConnected) post.append(root)
      form.hidden = !siteKey
      form.style.display = siteKey ? '' : 'none'
      key = siteKey
      if (!before) notes.replaceChildren()
      items.forEach(render)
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
    if (!token || sending) return
    sending = submit.disabled = more.disabled = name.readOnly = body.readOnly = true
    status.textContent = '正在发送…'
    try {
      const result = await call(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.value, body: body.value, path, token, parentId })
      })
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
      authorize('')
      if (!body.value && widgetId !== undefined) {
        window.turnstile.remove(widgetId)
        widgetId = undefined
        started = false
        badge.textContent = ''
      } else window.turnstile.reset(widgetId)
    }
  }
  load()
})()
