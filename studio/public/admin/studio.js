import { setupEditor, preview, fit, headline, compress } from './writer.js'
import { setupHistory } from './history.js'
import { setupDashboard } from './dashboard.js'
import { setupSeries } from './series.js'
import { setupSpace } from './space.js'
const seriesUI = setupSeries()
let versions, dashboardUI, spaceUI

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
    if (!app.hidden && page !== 'editor' && page !== 'space') navigate('editor')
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

let loadingPosts, tagsReady = false
function markTags() {
  const selected = split($('tags').value)
  for (const choice of $('tagChoices').querySelectorAll('[data-tag]')) {
    choice.setAttribute('aria-pressed', selected.includes(choice.dataset.tag))
  }
}
$('tags').oninput = markTags

function showTags(items) {
  seriesUI.suggest(items)
  const tags = new Set(items.flatMap(item => item.tags || []).filter(t => typeof t === 'string' && t.trim() && !/[,，]/.test(t)).map(t => t.trim()))
  const choices = $('tagChoices')
  choices.replaceChildren()
  for (const tag of [...tags].sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
    const choice = el('button', tag)
    choice.dataset.tag = tag
    choice.onclick = () => {
      const selected = new Set(split($('tags').value))
      if (!selected.delete(tag)) {
        if (selected.size >= 10) return toast('标签最多 10 项')
        selected.add(tag)
      }
      $('tags').value = [...selected].join('，')
      $('tags').dispatchEvent(new Event('input', { bubbles: true }))
    }
    choices.append(choice)
  }
  if (!tags.size) choices.append(el('small', '暂无已有标签，可直接输入'))
  markTags()
  tagsReady = true
}

// Reuse the paginated library request without blocking writing while tags load.
function allPosts() {
  if (loadingPosts) return loadingPosts
  loadingPosts = (async () => {
    const { items, next } = await api('posts')
    for (let offset = next; offset;) {
      const batch = await api(`posts?offset=${offset}`)
      items.push(...batch.items)
      offset = batch.next
    }
    showTags(items)
    return { items }
  })().finally(() => { loadingPosts = null })
  return loadingPosts
}

$('meta').ontoggle = async () => {
  if (!$('meta').open || tagsReady) return
  $('tagChoices').replaceChildren(el('small', '正在读取已有标签…'))
  try { await allPosts() }
  catch {
    const retry = el('button', '标签读取失败，点击重试')
    retry.onclick = $('meta').ontoggle
    $('tagChoices').replaceChildren(retry)
  }
}

let keepOriginalPin
function showPin() {
  const value = $('sticky').value.trim()
  $('sticky').placeholder = keepOriginalPin ? '沿用原稿置顶设置' : '不置顶'
  $('unpin').hidden = !value && !keepOriginalPin
  $('stickyHint').textContent = value ? ` · 置顶 ${value.slice(0, 16)}` : ''
}
$('sticky').oninput = () => {
  keepOriginalPin = false
  showPin()
}
$('unpin').onclick = () => {
  $('sticky').value = ''
  $('sticky').dispatchEvent(new Event('input', { bubbles: true }))
}

function timestamp(value) {
  const date = new Date(value)
  return Number.isNaN(+date) ? value : date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
}

function snapshot(relaxed = false) {
  const pin = $('sticky').value.trim()
  return {
    ...draft, ...seriesUI.snapshot(relaxed), title: $('title').value, body: $('body').value,
    sticky: keepOriginalPin ? undefined : !pin ? null : /^\d+$/.test(pin) ? Number(pin) : NaN,
    tags: split($('tags').value), categories: split($('categories').value),
    description: $('description').value, publishDay: draft.sha ? '' : $('publishDay').value
  }
}

function validatePin({ sticky }) {
  if (sticky != null && (!Number.isSafeInteger(sticky) || sticky <= 0)) throw new Error('置顶权重须为正整数，留空取消置顶')
}

function navigate(next) {
  page = next
  for (const b of document.querySelectorAll('[data-page]')) {
    b.setAttribute('aria-pressed', b.dataset.page === page)
    if (b.dataset.page === page) $('heading').textContent = b.textContent
  }
  $('editor').hidden = page !== 'editor'
  $('library').hidden = page === 'editor'
  $('filters').hidden = page !== 'comments' && page !== 'questions'
  $('filters').querySelector('[data-status="pending"]').textContent = page === 'questions' ? '待回答' : '待审核'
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
  seriesUI.load(draft)
  for (const key of ['title', 'body', 'description']) $(key).value = draft[key] || ''
  for (const key of ['tags', 'categories']) $(key).value = (draft[key] || []).join('，')
  markTags()
  keepOriginalPin = Boolean(draft.sha && draft.sticky === undefined)
  $('sticky').value = draft.sticky ?? ''
  showPin()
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
  versions?.changed()
  dirty = true
  $('save').className = 'pending'
  if (conflict) return
  $('save').textContent = '等待保存…'
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 950)
}

function showConflict(reason, published = false) {
  conflict = true
  versions?.conflict(published)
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
        validatePin(data)
        for (const list of [data.tags, data.categories]) {
          if (list.length > 10 || list.some(s => s.length > 40)) throw new Error('标签和分类各限 10 项，每项不超过 40 字')
        }
        draft = await api('drafts/' + enc(draft.id), 'PUT', data)
        versions?.saved(draft)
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
  versions?.manual()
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
$('new').onclick = () => run(async () => { if ((page !== 'space' || spaceUI.leave()) && await save()) openDraft() })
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

$('file').onchange = () => uploadImage($('file').files[0])
const uploadImage = file => run(async () => {
  if (!file) return
  $('file').value = ''
  if (!confirm('图片会压缩后上传，持有链接的人可以查看。即使删除草稿，图片也会保留。确认上传？')) return
  const body = $('body')
  const start = body.selectionStart, end = body.selectionEnd
  toast('正在压缩并上传图片…')
  const { url } = await api('images', 'POST', await compress(file))
  const alt = body.value.slice(start, end).replace(/[\[\]\n]/g, '')
  const markdown = `![${alt}](<${url}>)`
  if (body.value.length + markdown.length - end + start > body.maxLength) throw new Error('正文过长，图片已上传，可从图片库复制链接')
  body.setRangeText(markdown, start, end, 'end')
  body.dispatchEvent(new Event('input', { bubbles: true }))
  toast('图片已插入')
})

function removeDraft(item) {
  return api(`drafts/${enc(item.id)}?version=${item.version}`, 'DELETE')
}

$('publish').onclick = () => run(async () => {
  const post = snapshot()
  validatePin(post)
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
    tagsReady = false
    const previous = draft
    openDraft()
    watch({ ...result, title: post.title })
    if (previous.version) {
      try { await removeDraft(previous) }
      catch (error) { toast(`文章已提交，无需重复发布。原草稿仍保留：${error.message}`) }
    }
  } catch (error) {
    if (error.status === 409) showConflict('文章路径已存在或版本已变化，未覆盖。新文章可换标题重试；更新请先读取最新版本。', true)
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
    versions?.deleted(item)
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
  if (item.sticky) card.append(el('small', ` · 置顶 ${item.sticky}`))
  if (item.date) card.append(el('small', ' · ' + item.date.slice(0, 10)))
  actions.append(button('编辑', async () => {
    openDraft(await api(target))
  }))
  if (item.sha) {
    actions.append(versions.postButton(item))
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
      tagsReady = false
      card.remove()
      watch({ ...result, title: `下架：${item.title}` })
    }, 'danger'))
  }
  card.append(actions)
  return card
}

function websiteReviewControl(enabled) {
  const box = el('div', '', 'paper')
  const toggle = button('', async () => {
    const result = await api('comments/settings', 'PATCH', { reviewWebsite: !enabled })
    enabled = result.reviewWebsite
    paint()
    toast(enabled ? '已开启网站链接审核' : '已关闭网站链接审核')
  })
  toggle.setAttribute('role', 'switch')
  toggle.setAttribute('aria-label', '网站链接需审核')
  function paint() {
    toggle.setAttribute('aria-checked', String(enabled))
    toggle.textContent = `网站链接需审核 · ${enabled ? '已开启' : '已关闭'}`
  }
  paint()
  box.append(toggle, el('small', '仅影响新留言的「网站」栏（含头像）。正文链接、广告和冒名仍需审核。'))
  return box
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
  if (item.website) meta.append(el('span', `网站 / 头像：${item.website}`, 'comment-ip'))
  meta.append(el('span', timestamp(item.createdAt)))
  card.append(el('strong', item.owner ? `站主 · ${item.name}` : item.name), meta, el('div', item.path), el('p', item.body))
  if (status === 'pending') card.append(el('small', '仅后台可见。点「公开」后，留言和站主回复才会一起显示。'))
  if (item.parentId) card.append(el('small', `回复 ${item.parentName || '原留言已不可见'} · #${item.parentId}`))
  const reply = el('blockquote', item.reply)
  reply.hidden = !item.reply
  const actions = el('div', '', 'row')
  const path = `comments/${item.id}`
  if (item.path === '/friends/') {
    actions.append(button('审核并编辑友链', () => {
      navigate('space')
      $('more').hidden = true
      return spaceUI.application(item)
    }))
    card.append(el('small','申请原文不会公开，请核对链接并保存为友链。保存后可将原申请归档。'))
  }
  actions.append(button('回复', async () => {
    const text = prompt('站主回复（清空可撤回）', item.reply || '')
    if (text === null) return
    await api(path, 'PATCH', { reply: text.trim() })
    item.reply = reply.textContent = text.trim()
    reply.hidden = !item.reply
  }))
  for (const [key, name] of Object.entries({ approved: '公开', pending: '转待审', spam: '标为垃圾' })) {
    if (item.path === '/friends/' && key === 'approved') continue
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

// Keep unfinished replies in memory while switching filters, never in local storage.
const answers = new Map()
function questionCard(item) {
  const card = el('div', '', 'paper question')
  const path = `comments/${item.id}`
  const label = el('label', '站主回答 · 发布后，问题与回答将在 About 页一起公开')
  const input = el('textarea')
  input.maxLength = 2000
  input.rows = 3
  input.placeholder = '写下你的回答…'
  input.value = answers.get(item.id) ?? item.reply ?? ''
  input.oninput = () => answers.set(item.id, input.value)
  label.append(input)
  const actions = el('div', '', 'row')
  function remove(message) {
    card.remove()
    if (!$('items').childElementCount && $('more').hidden) $('items').append(el('p', '暂无内容', 'paper'))
    toast(message)
  }
  actions.append(button(status === 'approved' ? '更新回答' : '回答并公开', async () => {
    const reply = input.value.trim()
    if (!reply) return toast('请先写下回答')
    if (!confirm('确认在 About 问答墙公开这条问题和回答？')) return
    await api(path, 'PATCH', { reply })
    answers.delete(item.id)
    if (status !== 'approved') remove('问答已公开')
    else toast('回答已更新')
  }, 'primary'))
  if (status !== 'pending') actions.append(button(status === 'spam' ? '移回待回答' : '取消公开', async () => {
    await api(path, 'PATCH', { status: 'pending' })
    remove('已移回待回答，原回答保留')
  }))
  if (status !== 'spam') actions.append(button('标为垃圾', async () => {
    await api(path, 'PATCH', { status: 'spam' })
    remove('已移至垃圾箱')
  }))
  actions.append(button('删除', async () => {
    if (!confirm('永久删除这条匿名提问与回答？')) return
    await api(path, 'DELETE')
    answers.delete(item.id)
    remove('已删除')
  }, 'danger'))
  card.append(el('strong', '匿名提问'), el('small', ` · ${timestamp(item.createdAt)}`), el('p', item.body), label, actions)
  return card
}

let before
async function load(target, nextStatus = status, more = false) {
  if (page === 'space' && !spaceUI.leave()) return
  if (!await save()) return
  if (target === 'editor') return navigate(target)
  if (target === 'dashboard' || target === 'space') {
    navigate(target)
    $('more').hidden = true
    return target === 'dashboard' ? dashboardUI.show() : spaceUI.show()
  }
  const discussion = target === 'comments' || target === 'questions'
  const endpoint = discussion ? `comments?status=${nextStatus}&questions=${target === 'questions' ? 1 : 0}` + (more ? `&before=${before}` : '') : target
  const { items, reviewWebsite } = await (target === 'posts' ? allPosts() : api(endpoint))
  if (target === 'questions' && items.some(item => !item.question)) throw new Error('当前服务尚未支持问答，请先更新后台服务')
  if (target === 'posts') {
    const date = item => (item.date || '').replace('T', ' ')
    items.sort((a, b) => (b.sticky || 0) - (a.sticky || 0) || date(b).localeCompare(date(a)) || a.slug.localeCompare(b.slug))
  }
  status = nextStatus
  if (!more) {
    navigate(target)
    $('items').replaceChildren()
    if (target === 'comments' && typeof reviewWebsite === 'boolean') $('items').append(websiteReviewControl(reviewWebsite))
  }
  for (const b of document.querySelectorAll('[data-status]')) b.setAttribute('aria-pressed', b.dataset.status === status)
  before = items.at(-1)?.id
  $('more').hidden = !discussion || items.length < 30
  const render = { drafts: draftCard, posts: postCard, comments: commentCard, questions: questionCard }[target]
  $('items').append(...items.map(render))
  if (!more && !items.length) $('items').append(el('p', '暂无内容', 'paper'))
}
for (const b of document.querySelectorAll('[data-page]')) b.onclick = () => run(() => {
  const target = b.dataset.page
  return load(target, target === 'questions' ? 'pending' : target === 'comments' ? 'approved' : status)
})
for (const b of document.querySelectorAll('[data-status]')) b.onclick = () => run(() => load(page, b.dataset.status))
$('refresh').onclick = () => run(() => load(page))
$('more').onclick = () => run(() => load(page, status, true))
$('logout').onclick = () => run(async () => {
  if (page === 'space' && !spaceUI.leave()) return
  if (!await save()) return
  await api('logout', 'POST')
  versions?.logout()
  location.reload()
})
$('reload').onclick = () => location.reload()

async function start() {
  try {
    const { login } = await api('me')
    $('account').textContent = login
    setupEditor(() => snapshot(true), toast, uploadImage)
    $('logout').hidden = app.hidden = false
    openDraft()
    versions = setupHistory({ login, api, snapshot: () => snapshot(true), openDraft, changed, save, run, toast, conflict: () => conflict, saving: () => !!saving })
    dashboardUI = setupDashboard({api, allPosts, load, run, toast})
    spaceUI = setupSpace({api, run, toast, compress})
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
