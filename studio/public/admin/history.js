// Local checkpoints never enter the public site, GitHub, or a shared browser cache.
// The timeline is bounded; pending offline edits are stored separately per tab.
const editable = ['title', 'description', 'body', 'categories', 'tags', 'sticky', 'series', 'chapter', 'publishDay']
const fields = item => Object.fromEntries(editable.filter(k => item[k] !== undefined).map(k => [k, item[k]]))
const title = post => post.title || post.body?.split('\n')[0]?.slice(0, 60) || '未命名草稿'
const date = time => new Date(time).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const privateKey = login => `mojian:v1:${encodeURIComponent(login)}:`
const tab = () => crypto.randomUUID()
const encode = encodeURIComponent

export function detached(post) {
  return { ...fields(post), id: tab(), version: 0, date: '', sha: '', slug: '', updatedAt: '' }
}

export function markdown(post) {
  const { body, publishDay, ...data } = fields(post)
  const publish = post.date || (publishDay && `${publishDay} 00:00:00`)
  if (publish) data.date = publish
  const header = Object.entries(data).filter(([, value]) => value != null)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n')
  return `---\n${header}\n---\n\n${body ?? ''}`
}

// A linear common-prefix/suffix comparison avoids quadratic work on 200k drafts.
export function differences(previous, next) {
  const a = markdown(previous).split('\n'), b = markdown(next).split('\n')
  let start = 0, end = 0
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++
  while (end < Math.min(a.length, b.length) - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  return { start, removed: a.slice(start, a.length - end), added: b.slice(start, b.length - end) }
}

export function journal(login, getStorage, warn) {
  const prefix = privateKey(login), setting = prefix + 'off', session = tab()
  const pending = post => prefix + 'pending:' + session + ':' + post.id
  const key = kind => prefix + kind + ':' + tab()
  const unavailable = () => warn('本机留存不可用或空间不足，请及时导出 Markdown。')
  function keys() {
    const store = getStorage(), result = []
    for (let i = 0; i < store.length; i++) {
      const name = store.key(i)
      if (name?.startsWith(prefix) && name !== setting) result.push(name)
    }
    return result
  }
  function list() {
    const items = []
    try {
      for (const name of keys()) {
        let data
        try { data = JSON.parse(getStorage().getItem(name)) } catch { continue }
        if (typeof data?.post?.body === 'string' && data.time) items.push({ ...data, key: name })
      }
    } catch { unavailable() }
    return items.sort((a, b) => b.time - a.time)
  }
  function enabled() {
    try { return !getStorage().getItem(setting) } catch { unavailable(); return false }
  }
  function put(name, post, kind) {
    if (!enabled()) return false
    try {
      const store = getStorage()
      const value = JSON.stringify({ kind, time: Date.now(), post: { ...fields(post), slug: post.slug, date: post.date, id: post.id, version: post.version } })
      // Normal typing only replaces the working copy; parsing the whole archive
      // on each keystroke would stall the editor on a phone.
      if (kind === 'pending') {
        try { store.setItem(name, value); return true } catch { /* try making room */ }
      }
      // Prefer to evict synced versions; never silently discard pending or deleted work.
      const older = list().filter(x => x.kind === 'auto' || x.kind === 'manual')
      let used = value.length, count = 0
      for (const entry of older) {
        used += store.getItem(entry.key)?.length || 0
        if (++count > 24 || used > 1450000) store.removeItem(entry.key)
      }
      store.setItem(name, value)
      return true
    } catch { unavailable(); return false }
  }
  function remove(name) {
    if (!name.startsWith(prefix) || name === setting) return
    try { getStorage().removeItem(name) } catch { unavailable() }
  }
  return {
    enabled, list, remove,
    pendingCount() {
      try { return keys().filter(k => k.startsWith(prefix + 'pending:')).length } catch { unavailable(); return 0 }
    },
    enable(on) {
      try { if (on) getStorage().removeItem(setting); else getStorage().setItem(setting, '1') } catch { unavailable() }
    },
    clear() {
      try { keys().forEach(remove) } catch { unavailable() }
    },
    pending: post => put(pending(post), post, 'pending'),
    deleted: post => put(key('deleted'), post, 'deleted'),
    manual: post => put(key('manual'), post, 'manual'),
    saved(post, current) {
      if (!enabled()) return
      const previous = list().find(x => x.post.id === post.id && ['auto', 'manual'].includes(x.kind))
      if (!previous || (Date.now() - previous.time >= 60000 && JSON.stringify(fields(previous.post)) !== JSON.stringify(fields(post)))) {
        put(key('auto'), post, 'auto')
      }
      // A successful but stale PUT must not clear the edits typed during that PUT.
      if (current.id === post.id && JSON.stringify(fields(current)) === JSON.stringify(fields(post))) remove(pending(post))
    }
  }
}

function node(tag, text = '', name = '') {
  const el = document.createElement(tag)
  el.textContent = text
  if (name) el.className = name
  return el
}
function button(text, click) {
  const el = node('button', text)
  el.type = 'button'
  el.onclick = click
  return el
}
function download(post, raw) {
  const file = document.createElement('a')
  file.download = (post.slug || title(post)).slice(0, 80).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') + '.md'
  file.href = URL.createObjectURL(new Blob([raw ?? markdown(post)], { type: 'text/markdown;charset=utf-8' }))
  file.click()
  setTimeout(() => URL.revokeObjectURL(file.href), 30000)
}
function diffView(previous, next, labels) {
  const { start, removed, added } = differences(previous, next)
  const section = node('section', '', 'version-diff')
  if (!removed.length && !added.length) return node('p', '两份稿件的可编辑内容相同。')
  section.append(node('small', `从导出稿第 ${start + 1} 行起，以下为差异区间（含区间内未改动的行）`))
  for (const [idx, lines] of [removed, added].entries()) {
    section.append(node('strong', `${labels[idx]} · ${lines.length} 行`), node('pre', lines.length ? lines.join('\n') : '（空）'))
  }
  return section
}

export function setupHistory({ login, api, snapshot, openDraft, changed, save, run, toast, conflict, saving }) {
  let timer, pending = false, gitConflict = false, request = 0, warning = ''
  let baseline
  const strip = node('div', '', 'versions-strip')
  const hint = node('small')
  const store = journal(login, () => window.localStorage, message => { warning = hint.textContent = message })
  const dialog = node('dialog', '', 'versions-dialog')
  dialog.setAttribute('aria-label', '版本与恢复')
  const content = node('div', '', 'versions-content')
  const status = node('p')
  status.setAttribute('role', 'status')
  const close = () => { request++; dialog.close() }
  const controls = node('div', '', 'versions-bar')
  controls.append(node('strong', '版本与恢复'), button('关闭', close))
  dialog.append(controls, status, content)
  document.body.append(dialog)
  dialog.addEventListener('close', () => { request++; baseline = null; content.replaceChildren() })
  function summary() {
    const count = store.pendingCount()
    hint.textContent = warning || (!store.enabled() ? '本机留存已关闭' : count ? `本机有 ${count} 份未同步副本` : '已开启本机留存')
  }
  function flush() {
    clearTimeout(timer)
    if (!pending) return
    pending = false
    store.pending(snapshot())
    summary()
  }
  function start() {
    flush()
    status.textContent = ''
    content.replaceChildren()
    if (!dialog.open) dialog.showModal()
    return ++request
  }
  async function load(path, done) {
    const ticket = ++request
    status.textContent = '正在读取…'
    try {
      const result = await api(path)
      if (ticket !== request || !dialog.open) return
      status.textContent = ''
      done(result)
    } catch (error) {
      if (ticket === request) status.textContent = error.message
    }
  }
  function restore(post) {
    if (conflict() || saving()) {
      status.textContent = '请先处理版本冲突或等待保存完成，当前内容不会被替换。'
      return
    }
    if (!confirm('作为独立新草稿打开？不覆盖原稿，发布时会创建新文章。')) return
    close()
    run(async () => {
      if (!await save()) return
      openDraft(detached(post))
      changed()
      flush()
      if (await save()) toast('已恢复为独立新草稿，未发布')
    })
  }
  function inspect(post, raw, source, back) {
    start()
    content.append(button('← 返回列表', back), node('h3', source), button('导出 Markdown', () => download(post || {}, raw)))
    if (post) {
      content.append(button('恢复为新草稿', () => restore(post)), button('作为比较基准', () => {
        baseline = { post, source }
        back()
      }))
      if (baseline) {
        content.append(button('改与当前稿比较', () => { baseline = null; inspect(post, raw, source, back) }),
          diffView(baseline.post, post, [baseline.source, '此版本']))
      } else content.append(diffView(post, snapshot(), ['此版本', '当前编辑器']))
    } else content.append(node('p', '旧版文章格式不支持直接编辑，可导出原文。'))
    const details = node('details')
    details.append(node('summary', '查看全文'), node('pre', raw ?? markdown(post)))
    content.append(details)
  }
  function git(slug = '', page = 1) {
    start()
    const address = node('input')
    address.value = slug
    address.placeholder = '输入旧文 slug（不含 .md）'
    address.setAttribute('aria-label', '文章路径名')
    if (baseline) content.append(node('p', `比较基准：${baseline.source} · 再选一个版本`))
    content.append(button('本机历史', () => local()), button('下架记录', () => git()), address,
      button('查找文章版本', () => git(address.value.trim())),
      node('p', slug ? `Git 历史 · ${slug}` : '下架记录 · 每页检查 30 条文章提交，仅识别墨笺的删除记录；其他删除可按旧文 slug 查询。'))
    load(`history?page=${page}` + (slug ? `&slug=${encode(slug)}` : ''), ({ items, next }) => {
      if (!items.length) content.append(node('small', '本页没有匹配记录。'))
      for (const entry of items) {
        const label = `${date(entry.date)} · ${entry.removed ? `下架前：${entry.slug}` : entry.message}`
        const view = button(label, () => load(`history?slug=${encode(entry.slug)}&ref=${entry.ref}`, ({ post, raw }) => {
          inspect(post, raw, label, () => git(slug, page))
        }))
        view.className = 'version-row'
        content.append(view)
      }
      if (page > 1) content.append(button('上一页', () => git(slug, page - 1)))
      if (next) content.append(button('下一页', () => git(slug, next)))
    })
  }
  function local(mode = 'all') {
    start()
    const current = snapshot()
    if (baseline) content.append(node('p', `比较基准：${baseline.source} · 再选一个版本`))
    const options = node('div', '', 'version-options')
    for (const [filter, text] of [['all', '全部'], ['current', '当前稿'], ['pending', '未同步'], ['deleted', '回收站']]) {
      const pick = button(text, () => local(filter))
      pick.setAttribute('aria-pressed', filter === mode)
      options.append(pick)
    }
    content.append(options, button('Git 版本 / 下架记录', () => git(current.slug)),
      node('p', '仅保存在此浏览器，非加密存储。自动版本每分钟最多一次，与手动版本合计近期约 25 份，空间不足会淘汰旧版本。未同步副本、删除的草稿请单独清理。'))
    if (store.enabled()) content.append(button('手动快照', () => {
      if (store.manual(current)) local()
      else status.textContent = warning || '请先开启本机留存。'
    }))
    const records = store.list().filter(({ post, kind }) => mode === 'all' || mode === kind || (mode === 'current' && (post.id === current.id || (post.slug && post.slug === current.slug))))
    if (!records.length) content.append(node('small', '此浏览器暂无匹配记录。'))
    for (const entry of records) {
      const label = `${title(entry.post)} · ${date(entry.time)} · ${{ pending:'未同步', manual:'手动', auto:'自动', deleted:'已删除' }[entry.kind]}`
      const row = node('div', '', 'version-row')
      row.append(button(label, () => inspect(entry.post, undefined, label, () => local(mode))), button('移除', () => {
        if (confirm('仅删除这一份本机副本，无法撤销。确认？')) { store.remove(entry.key); summary(); local(mode) }
      }))
      content.append(row)
    }
    content.append(button(store.enabled() ? '关闭本机留存' : '开启本机留存', () => {
      warning = ''
      store.enable(!store.enabled()); summary(); local(mode)
    }), button('清空本机版本', () => {
      if (confirm('清空此账号在此浏览器的版本、回收站和未同步副本？不影响云端，无法撤销。')) {
        store.clear(); summary(); local()
      }
    }))
    if (warning) status.textContent = warning
  }
  function compareConflict() {
    start()
    const current = snapshot()
    const repository = gitConflict && current.slug
    content.append(node('h3', '版本冲突 · 仅对照，不覆盖'), button('导出当前稿', () => download(current)))
    load(repository ? 'posts/' + encode(current.slug) : 'drafts', result => {
      const other = repository ? result : result.items.find(p => p.id === current.id)
      if (!other) return content.append(node('p', '未找到对应的云端草稿，可能已删除。请导出或另存当前内容。'))
      content.append(diffView(other, current, [repository ? '仓库最新版本' : '云端草稿', '当前编辑器']), button('导出对方版本', () => download(other)))
    })
  }
  strip.append(button('版本与恢复', () => local()), button('导出 MD', () => download(snapshot())), hint)
  document.querySelector('#editor .actions').after(strip)
  document.getElementById('conflict').append(button('对比差异', compareConflict))
  window.addEventListener('pagehide', flush)
  window.addEventListener('offline', flush)
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })
  summary()
  return {
    changed() { pending = true; clearTimeout(timer); timer = setTimeout(flush, 240) },
    saved(post) { flush(); store.saved(post, snapshot()); summary() },
    deleted(post) { store.deleted(post); summary() },
    manual() { flush(); store.manual(snapshot()); summary() },
    conflict(published = false) { gitConflict = published; flush() },
    logout() {
      flush()
      if (store.list().length && confirm('是否同时清空本机历史？取消则保留在此浏览器中。')) store.clear()
    },
    postButton: item => button('Git 历史', () => git(item.slug))
  }
}
