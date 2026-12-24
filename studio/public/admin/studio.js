import { setupEditor, preview, fit, headline, compress } from './writer.js'

const $ = id => document.getElementById(id)
const app = $('app')
const enc = encodeURIComponent
let page = 'editor'
let status = 'approved'
let draft, dirty, conflict, saving, saveTimer, toastTimer

function el(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

function toast(message) {
  clearTimeout(toastTimer)
  $('toast').textContent = message
  $('toast').hidden = false
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 4800)
}

async function api(path, method = 'GET', data) {
  const binary = data instanceof Blob
  const response = await fetch('/api/admin/' + path, {
    method, cache: 'no-store', credentials: 'same-origin',
    headers: data ? { 'Content-Type': binary ? data.type : 'application/json' } : {},
    body: binary ? data : JSON.stringify(data), signal: AbortSignal.timeout(45000)
  })
  const value = await response.json().catch(() => null)
  if (response.status === 401) {
    $('expired').hidden = false
    if (!app.hidden && page !== 'editor') navigate('editor')
  }
  if (!response.ok || value === null) {
    throw Object.assign(new Error(value?.error || `请求失败 (${response.status})`), { status: response.status })
  }
  $('expired').hidden = true
  return value
}

// Freeze editing during changes of document, never during ordinary autosaves.
async function run(task) {
  if (app.inert) return
  app.inert = true
  app.setAttribute('aria-busy', 'true')
  try { await task() }
  catch (error) { toast(error.message) }
  finally {
    app.inert = false
    app.removeAttribute('aria-busy')
  }
}

function button(text, action, style) {
  const node = el('button', text, style)
  node.onclick = () => run(action)
  return node
}

function split(value) {
  return [...new Set(value.split(/[,，]/).map(s => s.trim()).filter(Boolean))]
}

function timestamp(value) {
  const date = new Date(value)
  return Number.isNaN(+date) ? value : date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
}

function snapshot() {
  return {
    ...draft, title: $('title').value, body: $('body').value,
    tags: split($('tags').value), categories: split($('categories').value),
    description: $('description').value, publishDay: draft.sha ? '' : $('publishDay').value
  }
}

function navigate(next) {
  page = next
  for (const b of document.querySelectorAll('[data-page]')) {
    b.setAttribute('aria-pressed', b.dataset.page === page)
    if (b.dataset.page === page) $('heading').textContent = b.textContent
  }
  $('editor').hidden = page !== 'editor'
  $('library').hidden = page === 'editor'
  $('filters').hidden = page !== 'comments'
  window.scrollTo(0, 0)
  fit()
}

const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
function showDay() {
  const day = $('publishDay').value
  $('dayHint').textContent = day ? ` · ${day}` : ''
  $('clearDay').hidden = !day
  $('publishDay').max = today()
}
$('publishDay').onfocus = $('publishDay').oninput = showDay
$('clearDay').onclick = () => {
  $('publishDay').value = ''
  showDay()
  changed()
}

function openDraft(source = {}) {
  draft = { id: crypto.randomUUID(), version: 0, slug: '', sha: '', date: '', updatedAt: '', ...source }
  for (const key of ['title', 'body', 'description']) $(key).value = draft[key] || ''
  for (const key of ['tags', 'categories']) $(key).value = (draft[key] || []).join('，')
  $('kind').textContent = draft.slug ? `编辑 · ${draft.title || draft.slug}` : '新文章 · Markdown'
  $('meta').open = false
  $('dayPicker').hidden = Boolean(draft.sha)
  $('fixedDay').hidden = !draft.sha
  $('fixedDay').textContent = `原发布日期：${draft.date.slice(0, 10)}（保留原链接和留言）`
  $('publishDay').value = draft.sha ? '' : draft.publishDay || ''
  showDay()
  dirty = conflict = false
  $('conflict').hidden = true
  savedLabel()
  preview(false)
  navigate('editor')
}

function savedLabel() {
  $('save').className = ''
  $('save').textContent = draft.version ? '草稿已保存 ✓' : draft.sha ? '仓库版本' : '新草稿'
}

function changed() {
  dirty = true
  $('save').className = 'pending'
  if (conflict) return
  $('save').textContent = '等待保存…'
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 950)
}

function showConflict(reason) {
  conflict = true
  $('conflict').hidden = false
  $('reason').textContent = reason
  $('save').textContent = '版本冲突'
  $('save').className = 'pending'
  $('conflict').scrollIntoView({ block: 'center' })
}

// Serialize PUTs. Edits made during a request are sent with its returned version.
async function save() {
  clearTimeout(saveTimer)
  if (saving) return saving
  if (conflict) return false
  if (!dirty) return true
  saving = (async () => {
    while (dirty) {
      dirty = false
      $('save').textContent = '保存中…'
      try {
        const data = snapshot()
        for (const list of [data.tags, data.categories]) {
          if (list.length > 10 || list.some(s => s.length > 40)) throw new Error('标签和分类各限 10 项，每项不超过 40 字')
        }
        draft = await api('drafts/' + enc(draft.id), 'PUT', data)
      } catch (error) {
        dirty = true
        if (error.status === 409) {
          showConflict('这份草稿已在别处修改或删除。可另存为新草稿，或放弃本地更改后从草稿列表重新打开。')
        } else {
          $('save').textContent = '保存失败 · 重试'
          toast(error.message)
        }
        return false
      }
    }
    savedLabel()
    return true
  })()
  try { return await saving } finally { saving = null }
}

$('save').onclick = () => {
  if (!dirty && !draft.version && !saving && !conflict) changed()
  save()
}
$('fork').onclick = () => run(async () => {
  const copy = snapshot()
  openDraft({ ...copy, id: crypto.randomUUID(), version: 0, updatedAt: '', slug: '', sha: '', date: '' })
  changed()
  if (await save()) toast('已另存为独立新稿，发布时会创建新文章')
})
$('discard').onclick = () => run(async () => {
  if (!confirm('确认放弃当前本地更改？此操作不可撤销。')) return
  openDraft()
  await load('drafts')
})
$('new').onclick = () => run(async () => { if (await save()) openDraft() })
$('fields').addEventListener('input', changed)
window.addEventListener('online', save)
document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) save() })
window.addEventListener('beforeunload', event => {
  if (dirty || saving || app.inert) {
    event.preventDefault()
    event.returnValue = true
  }
})
window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !app.hidden && page === 'editor') {
    event.preventDefault()
    if (!app.inert) $('save').click()
  }
})

$('file').onchange = () => run(async () => {
  const file = $('file').files[0]
  if (!file) return
  $('file').value = ''
  if (!confirm('图片会压缩后上传，持有链接的人可以查看。即使删除草稿，图片也会保留。确认上传？')) return
  const body = $('body')
  const start = body.selectionStart, end = body.selectionEnd
  toast('正在压缩并上传图片…')
  const { url } = await api('images', 'POST', await compress(file))
  const alt = body.value.slice(start, end).replace(/[\[\]\n]/g, '')
  body.setRangeText(`![${alt}](<${url}>)`, start, end, 'end')
  body.dispatchEvent(new Event('input', { bubbles: true }))
  toast('图片已插入')
})

function removeDraft(item) {
  return api(`drafts/${enc(item.id)}?version=${item.version}`, 'DELETE')
}

$('publish').onclick = () => run(async () => {
  const post = snapshot()
  post.title = headline(post)
  if (!post.body.trim() || !post.title) throw new Error('请先写下正文和标题')
  showDay()
  if (!post.sha && !$('publishDay').checkValidity()) throw new Error('请选择有效的发布日期，不能晚于今天（北京时间）')
  const day = post.sha ? post.date.slice(0, 10) : post.publishDay || '现在'
  if (!confirm(`确认${post.sha ? '更新' : '发布'}《${post.title}》？\n发布日期：${day}（北京时间）`)) return
  if (!await save()) return
  $('publish').textContent = '提交中…'
  try {
    const result = await api('publish', 'POST', { ...post, version: draft.version, updatedAt: draft.updatedAt })
    const previous = draft
    openDraft()
    watch({ ...result, title: post.title })
    if (previous.version) {
      try { await removeDraft(previous) }
      catch (error) { toast(`文章已提交，无需重复发布。原草稿仍保留：${error.message}`) }
    }
  } catch (error) {
    if (error.status === 409) showConflict('文章路径已存在或版本已变化，未覆盖。新文章可换标题重试；更新请先读取最新版本。')
    else throw error
  } finally { $('publish').textContent = '发布 ↗' }
})

function link(text, url) {
  const node = el('a', text)
  if (/^https?:\/\//i.test(url)) {
    node.href = url
    node.target = '_blank'
    node.rel = 'noopener noreferrer'
  }
  return node
}

let currentBuild
function watch(result) {
  currentBuild = result
  const panel = $('build')
  panel.hidden = false
  panel.className = ''
  const label = el('span', '已提交 · 等待构建')
  panel.replaceChildren(el('strong', `《${result.title}》 `), label)
  const poll = async (count = 0) => {
    if (result !== currentBuild) return
    try {
      const { state, url } = await api('status/' + enc(result.commit))
      if (result !== currentBuild) return
      label.textContent = { waiting: '已提交 · 等待构建', building: '正在构建…', success: '已上线', failure: '构建失败，源稿仍在仓库' }[state]
      if (state === 'success' && result.url) label.append(link(' 查看文章 ↗', result.url))
      if (url) label.append(link(' 构建详情 ↗', url))
      panel.className = state === 'failure' ? 'problem' : ''
      if (state === 'success' || state === 'failure') return
      if (count < 60) {
        setTimeout(() => poll(count + 1), 10000)
        return
      }
    } catch (error) {
      if (result !== currentBuild) return
      label.textContent = `已提交，状态查询失败：${error.message}`
    }
    label.append(button('重新查询', () => poll()))
  }
  setTimeout(() => poll(), 2500)
}

function draftCard(item) {
  const card = el('div', '', 'paper')
  const actions = el('div', '', 'row')
  actions.append(button('继续写', () => openDraft(item)), button('删除', async () => {
    if (!confirm('确认永久删除草稿？')) return
    await removeDraft(item)
    if (draft.id === item.id) {
      openDraft()
      navigate('drafts')
    }
    await load('drafts')
  }, 'danger'))
  card.append(el('strong', headline(item) || '未命名草稿'), el('p', item.body.slice(0, 90)), el('small', timestamp(item.updatedAt)), actions)
  return card
}

function postCard(item) {
  const card = el('div', '', 'paper')
  const actions = el('div', '', 'row')
  const target = 'posts/' + enc(item.slug)
  card.append(el('strong', item.title || item.slug))
  if (item.date) card.append(el('small', ' · ' + item.date.slice(0, 10)))
  actions.append(button('编辑', async () => {
    openDraft(await api(target))
  }))
  if (item.sha) {
    const path = '/' + item.date.slice(0, 10).replaceAll('-', '/') + '/' + enc(item.slug) + '/'
    actions.append(button('站主留言', async () => {
      const body = prompt(`以站主身份公开留言至《${item.title}》（最多 2000 字）`)
      if (!body?.trim()) return
      await api('comments', 'POST', { path, body })
      toast('站主留言已公开')
      await load('comments', 'approved')
    }), button('删除文章', async () => {
      if (prompt(`确认下架《${item.title}》？将删除仓库源稿并重新构建，保留留言、图片和草稿。输入“删除”确认。`) !== '删除') return
      const result = await api(target, 'DELETE', { sha: item.sha, confirm: item.slug })
      card.remove()
      watch({ ...result, title: `下架：${item.title}` })
    }, 'danger'))
  }
  card.append(actions)
  return card
}

function commentCard(item) {
  const card = el('div', '', 'paper')
  const meta = el('div', '', 'comment-meta')
  if (item.location) meta.append(el('span', `IP属地：${item.location}`))
  if (item.owner) meta.append(el('span', '站主后台留言'))
  else if (item.ip) meta.append(el('span', `完整 IP：${item.ip}`, 'comment-ip'))
  else if (item.legacyIp) meta.append(el('span', `旧记录 IP：${item.legacyIp}（仅存脱敏前缀）`, 'comment-ip'))
  else meta.append(el('span', '完整 IP：未记录（旧记录）', 'comment-ip'))
  if (item.browser) meta.append(el('span', `浏览器：${item.browser}`))
  if (item.device) meta.append(el('span', `设备：${item.device}`))
  meta.append(el('span', timestamp(item.createdAt)))
  card.append(el('strong', item.owner ? `站主 · ${item.name}` : item.name), meta, el('div', item.path), el('p', item.body))
  if (status === 'pending') card.append(el('small', '仅后台可见。点「公开」后，留言和站主回复才会一起显示。'))
  if (item.parentId) card.append(el('small', `回复 ${item.parentName || '原留言已不可见'} · #${item.parentId}`))
  const reply = el('blockquote', item.reply)
  reply.hidden = !item.reply
  const actions = el('div', '', 'row')
  const path = `comments/${item.id}`
  actions.append(button('回复', async () => {
    const text = prompt('站主回复（清空可撤回）', item.reply || '')
    if (text === null) return
    await api(path, 'PATCH', { reply: text.trim() })
    item.reply = reply.textContent = text.trim()
    reply.hidden = !item.reply
  }))
  for (const [key, name] of Object.entries({ approved: '公开', pending: '转待审', spam: '标为垃圾' })) {
    if (status !== key) actions.append(button(name, async () => {
      await api(path, 'PATCH', { status: key })
      card.remove()
      toast(`已${name}`)
    }))
  }
  actions.append(button('删除', async () => {
    if (!confirm('永久删除这条留言及回复？')) return
    await api(path, 'DELETE')
    card.remove()
    toast('已删除')
  }, 'danger'))
  card.append(reply, actions)
  return card
}

let before
async function load(target, nextStatus = status, more = false) {
  if (!await save()) return
  if (target === 'editor') return navigate(target)
  const query = target === 'comments' ? `?status=${nextStatus}` + (more ? `&before=${before}` : '') : ''
  const { items, next } = await api(target + query)
  if (target === 'posts') {
    for (let offset = next; offset;) {
      const batch = await api(`posts?offset=${offset}`)
      items.push(...batch.items)
      offset = batch.next
    }
    const date = item => (item.date || '').replace('T', ' ')
    items.sort((a, b) => date(b).localeCompare(date(a)) || a.slug.localeCompare(b.slug))
  }
  status = nextStatus
  if (!more) {
    navigate(target)
    $('items').replaceChildren()
  }
  for (const b of document.querySelectorAll('[data-status]')) b.setAttribute('aria-pressed', b.dataset.status === status)
  before = items.at(-1)?.id
  $('more').hidden = target !== 'comments' || items.length < 30
  const render = { drafts: draftCard, posts: postCard, comments: commentCard }[target]
  $('items').append(...items.map(render))
  if (!$('items').childElementCount) $('items').append(el('p', '暂无内容', 'paper'))
}
for (const b of document.querySelectorAll('[data-page]')) b.onclick = () => run(() => load(b.dataset.page))
for (const b of document.querySelectorAll('[data-status]')) b.onclick = () => run(() => load(page, b.dataset.status))
$('refresh').onclick = () => run(() => load(page))
$('more').onclick = () => run(() => load(page, status, true))
$('logout').onclick = () => run(async () => {
  if (!await save()) return
  await api('logout', 'POST')
  location.reload()
})
$('reload').onclick = () => location.reload()

async function start() {
  try {
    const { login } = await api('me')
    $('account').textContent = login
    setupEditor(() => snapshot(), toast)
    $('logout').hidden = app.hidden = false
    openDraft()
    $('gate').hidden = true
  } catch (error) {
    const loggedOut = error.status === 401
    if (loggedOut) {
      try {
        const response = await fetch('/auth/status', { cache: 'no-store' })
        if (!(await response.json()).ready) {
          $('intro').textContent = '工作室已上线，正在等待站主配置 GitHub 登录。配置完成后请重新连接。'
          $('reload').hidden = false
          return
        }
      } catch {
        $('intro').textContent = '暂时无法确认登录服务状态，请稍后重试。'
        $('reload').hidden = false
        return
      }
    }
    $('intro').textContent = loggedOut ? '仅限站主访问。请登录后继续写作。' : error.message
    $('login').hidden = !loggedOut
    $('reload').hidden = loggedOut
  }
}
start()
