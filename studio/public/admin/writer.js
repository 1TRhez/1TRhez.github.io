import { renderPreview, sourceBlocks } from '../vendor/preview.js'

const $ = id => document.getElementById(id)
const body = $('body')
let outlineTimer
let measure
let workspace

function outline() {
  const menu = $('outline')
  menu.hidden = true
  if (!window.markdownit || $('fields').hidden || body.hidden) return
  const titles = [new Option('大纲', '')]
  const tokens = window.markdownit({ html: false }).parse(body.value, {})
  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'heading_open') continue
    const indent = '　'.repeat(Number(token.tag[1]) - 1)
    titles.push(new Option(indent + tokens[index + 1].content.slice(0, 60), token.map[0]))
  }
  menu.replaceChildren(...titles)
  menu.hidden = titles.length === 1
}

function jump() {
  const menu = $('outline')
  if (!menu.value) return
  const line = Number(menu.value)
  menu.selectedIndex = 0
  const previous = body.value.split('\n').slice(0, line).join('\n')
  // Measure wrapped lines at the textarea's actual width without changing its value.
  const mirror = document.createElement('div')
  const css = getComputedStyle(body)
  Object.assign(mirror.style, { font: css.font, lineHeight: css.lineHeight, width: css.width,
    position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' })
  mirror.textContent = previous + '\n.'
  document.body.append(mirror)
  const offset = line ? mirror.offsetHeight - parseFloat(css.lineHeight) : 0
  mirror.remove()
  body.focus({ preventScroll: true })
  const start = previous.length + (line ? 1 : 0)
  body.setSelectionRange(start, start)
  window.scrollBy(0, body.getBoundingClientRect().top + offset - 70)
}

export function headline({ title, body }) {
  return title.trim() || Array.from(body.trim().split('\n')[0].replace(/^#{1,6}\s+/, '').trim()).slice(0, 48).join('')
}

export function fit() {
  const chars = Array.from(body.value.replace(/\s/g, '')).length
  $('count').textContent = `${chars} 字 · 约 ${Math.ceil(chars / 400)} 分钟`
  if (!body.offsetWidth) return
  // Collapsing the live field to measure it clamps the document's scroll
  // position to the top on long drafts. Older engines need an off-flow copy.
  if (!window.CSS?.supports('field-sizing', 'content')) {
    if (!measure) {
      measure = document.createElement('textarea')
      measure.className = 'writer-measure'
      measure.tabIndex = -1
      measure.setAttribute('aria-hidden', 'true')
      body.after(measure)
    }
    measure.style.width = `${body.clientWidth}px`
    measure.value = body.value
    body.style.height = `${measure.scrollHeight + 2}px`
    body.scrollTop = 0
  }
  window.clearTimeout(outlineTimer)
  outlineTimer = window.setTimeout(outline, 400)
}

function prepareFragment(source) {
  const fragment = renderPreview(source)
  for (const a of fragment.querySelectorAll('a')) {
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
  }
  for (const img of fragment.querySelectorAll('img')) {
    const src = img.getAttribute('src')
    if (src?.startsWith('/Blogimg/')) img.src = 'https://1trhez.github.io' + src
    img.loading = 'lazy'
  }
  return fragment
}

export function preview(show, post, mode = show ? 'desktop' : 'source') {
  toggleFormats(false)
  const rendered = $('rendered')
  if (show) {
    const title = document.createElement('h1')
    title.textContent = headline(post) || '未命名文章'
    rendered.replaceChildren(title, prepareFragment(post.body))
  } else rendered.replaceChildren()
  workspace?.switchMode(mode)
  rendered.hidden = !show
  $('outline').hidden = true
  $('fields').hidden = show
  $('tools').hidden = show || mode === 'blocks'
  $('preview').textContent = show ? '编辑' : '预览'
  $('preview').setAttribute('aria-pressed', show)
  fit()
}

const formats = [
  ['underline', '下划线'], ['strike', '删除线'], ['italic', '斜体'],
  ['task', '☐ 待办'], ['done', '☑ 已完成'], ['ordered', '有序列表'],
  ['rule', '分隔线'], ['highlight', '高亮'], ['subheading', '三级标题'],
  ['table', '表格'], ['formula', '∑ 公式'], ['details', '折叠内容'],
  ['h1', '一级标题'], ['note', '提示卡片'], ['fence', '代码块']
]

function toggleFormats(open) {
  $('formats').hidden = !open
  $('moreTools').setAttribute('aria-expanded', String(open))
}

function insert(field, change, selection, start = field.selectionStart, end = field.selectionEnd) {
  if (field.maxLength > 0 && field.value.length + change.length - (end - start) > field.maxLength) throw new Error('排版后超过正文字数上限')
  field.focus({ preventScroll: true })
  field.setRangeText(change, start, end)
  field.setSelectionRange(start + selection[0], start + selection[1])
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

function format(tool, field) {
  let start = field.selectionStart
  let end = field.selectionEnd
  const text = field.value.slice(start, end)
  const prefix = { h1: '# ', heading: '## ', subheading: '### ', quote: '> ', list: '- ', task: '- [ ] ', done: '- [x] ' }[tool]
  let change, selection
  if (prefix || tool === 'ordered') {
    if (text.endsWith('\n')) end--
    start = field.value.slice(0, start).lastIndexOf('\n') + 1
    const lineEnd = field.value.indexOf('\n', end)
    const tail = (lineEnd === -1 ? field.value.length : lineEnd) - end
    end += tail
    const lines = field.value.slice(start, end).split('\n')
    change = lines.map((line, index) => {
      if (tool === 'quote') return prefix + line
      const marker = prefix || `${index + 1}. `
      const old = marker.startsWith('#') ? /^#{1,6}\s+/ : /^(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/
      return marker + line.replace(old, '')
    }).join('\n')
    const caret = Math.max((prefix || '1. ').length, change.length - tail)
    selection = text ? [0, change.length] : [caret, caret]
  } else if (tool === 'rule') {
    // Separate the rule from prose to avoid turning it into a Setext title.
    const before = field.value.slice(0, start)
    const gap = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    change = gap + '---\n\n' + text
    selection = [change.length - text.length, change.length]
  } else if (['details', 'note', 'fence'].includes(tool)) {
    const [left, placeholder, right] = {
      details: ['<details>\n<summary>展开阅读</summary>\n\n', '折叠内容', '\n\n</details>'],
      note: ['> **提示**\n>\n> ', '提示内容', ''],
      fence: ['```\n', '代码', '\n```']
    }[tool]
    const content = tool === 'note' ? text.replaceAll('\n', '\n> ') : text
    return insertBlock(field, left + (content || placeholder) + right, left.length, (content || placeholder).length)
  } else if (tool === 'link') {
    const url = prompt('粘贴链接地址', 'https://')?.trim()
    if (!url) return
    if (!/^https?:\/\/[^\s<>]+$/i.test(url)) throw new Error('请输入完整的 HTTP 或 HTTPS 链接')
    const label = text || '链接文字'
    change = `[${label}](<${url}>)`
    selection = [1, 1 + label.length]
  } else {
    const code = text.includes('\n') ? '\n```\n' : '`'
    const [left, right = left] = {
      bold: ['**'], italic: ['*'], strike: ['~~'], underline: ['<u>', '</u>'],
      highlight: ['<mark>', '</mark>'], code: [code]
    }[tool]
    change = left + text + right
    selection = [left.length, left.length + text.length]
  }
  insert(field, change, selection, start, end)
}

export function setupEditor(getPost, toast, uploadImage) {
  workspace = createWorkspace(getPost, toast, uploadImage, apply)
  $('preview').onclick = () => {
    try { preview($('rendered').hidden, getPost()) }
    catch (error) { toast(error.message) }
  }
  for (const [tool, label] of formats) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.tool = tool
    button.textContent = label
    $('formats').append(button)
  }
  $('moreTools').onmousedown = event => event.preventDefault()
  $('moreTools').onclick = () => toggleFormats($('formats').hidden)
  document.addEventListener('pointerdown', event => {
    if (!$('tools').contains(event.target)) toggleFormats(false)
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('formats').hidden) {
      toggleFormats(false)
      if ($('tools').contains(document.activeElement)) $('moreTools').focus({ preventScroll: true })
    }
  })
  function apply(tool) {
    toggleFormats(false)
    try {
      const field = workspace.field()
      if (tool === 'table' || tool === 'formula') return editStructured(tool, field)
      if (tool === 'image') return $('image').click()
      format(tool, field)
    }
    catch (error) { toast(error.message) }
  }
  $('fields').addEventListener('keydown', event => {
    if (event.target !== workspace.field()) return
    if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    const tool = event.shiftKey ? key === 'x' && 'strike' : { b: 'bold', i: 'italic', u: 'underline' }[key]
    if (tool) {
      event.preventDefault()
      apply(tool)
    }
  }, true)
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.title = button.getAttribute('aria-label') || button.textContent
    button.onmousedown = event => event.preventDefault()
    button.onclick = () => apply(button.dataset.tool)
  }
  $('image').onclick = () => {
    toggleFormats(false)
    workspace.prepareImage()
    $('file').click()
  }
  $('outline').onchange = jump
  body.addEventListener('input', fit)
  window.addEventListener('resize', fit)
  const viewport = window.visualViewport
  if (viewport) {
    const pin = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      $('tools').style.setProperty('--keyboard', `${inset}px`)
    }
    viewport.addEventListener('resize', pin)
    viewport.addEventListener('scroll', pin)
  }
}

function node(tag, text, cls) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (cls) el.className = cls
  return el
}

function action(text, handler, id) {
  const button = node('button', text)
  button.type = 'button'
  if (id) button.id = id
  button.onclick = handler
  return button
}

function insertBlock(field, value, offset, size) {
  const gap = (s, left) => !s ? '' : '\n'.repeat(2 - Math.min(2, (left ? /\n*$/ : /^\n*/).exec(s)[0].length))
  const left = gap(field.value.slice(0, field.selectionStart), true)
  const right = gap(field.value.slice(field.selectionEnd), false) || (field.selectionEnd === field.value.length ? '\n\n' : '')
  const start = left.length + offset
  insert(field, left + value + right, [start, start + size])
}

// Small, explicit GFM grid. Do not reinterpret unsupported table syntax.
function tableRows(source) {
  const rows = source.trim().split('\n').map(row => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|')))
  if (rows.length < 2 || !rows[1].every(cell => /^:?-+:?$/.test(cell)) || rows.some(row => row.length !== rows[0].length)) return null
  return { headers: rows.splice(1, 1)[0], rows }
}

function makeGrid(parent, source) {
  const parsed = tableRows(source)
  if (source && !parsed) throw new Error('请先选中一张完整的 Markdown 表格，或取消选择后新建')
  const cells = parsed?.rows || [['列一', '列二', '列三'], ['', '', ''], ['', '', '']]
  if (cells.length > 50 || cells[0].length > 12) throw new Error('超过 50 行或 12 列，请在源码模式编辑')
  const controls = node('div', '', 'row')
  const scroll = node('div', '', 'grid-scroll')
  const grid = node('table')
  const size = node('small')
  function paint() {
    size.textContent = `${cells.length} 行 × ${cells[0].length} 列（首行为表头）`
    grid.replaceChildren()
    cells.forEach((row, y) => {
      const tr = grid.insertRow()
      row.forEach((value, x) => {
        const field = node('input')
        field.value = value
        field.setAttribute('aria-label', `第 ${y + 1} 行第 ${x + 1} 列`)
        field.oninput = () => { row[x] = field.value }
        tr.insertCell().append(field)
      })
    })
  }
  function resize(horizontal, delta) {
    const count = horizontal ? cells[0].length : cells.length
    const next = count + delta
    if (next < 1 || next > (horizontal ? 12 : 50)) return
    const lost = horizontal ? cells.some(row => row.at(-1)) : cells.at(-1).some(Boolean)
    if (delta < 0 && lost && !confirm(`移除末${horizontal ? '列' : '行'}的内容？`)) return
    if (horizontal) cells.forEach(row => delta > 0 ? row.push('') : row.pop())
    else if (delta > 0) cells.push(Array(cells[0].length).fill(''))
    else cells.pop()
    paint()
  }
  controls.append(action('＋行', () => resize(false, 1)), action('−行', () => resize(false, -1)),
    action('＋列', () => resize(true, 1)), action('−列', () => resize(true, -1)))
  paint()
  scroll.append(grid)
  parent.append(size, controls, scroll)
  return () => {
    const rows = cells.map(row => row.map(value => value.replaceAll('|', '\\|')))
    rows.splice(1, 0, cells[0].map((_, i) => parsed?.headers[i] || '---'))
    return rows.map(row => `| ${row.join(' | ')} |`).join('\n')
  }
}

function makeFormula(parent, source) {
  const tex = node('textarea')
  tex.rows = 4
  tex.setAttribute('aria-label', 'LaTeX 公式')
  tex.value = source.replace(/^\$\$?([\s\S]+?)\$\$?$/, '$1').trim() || 'y = \\frac{x^2}{2}'
  const display = node('select')
  display.setAttribute('aria-label', '公式布局')
  display.append(node('option', '独立公式'), node('option', '行内公式'))
  if (source.startsWith('$') && !source.startsWith('$$')) display.selectedIndex = 1
  const sample = node('div', '', 'formula-sample')
  const code = () => display.selectedIndex ? `$${tex.value.trim()}$` : `$$\n${tex.value.trim()}\n$$`
  tex.oninput = display.onchange = () => sample.replaceChildren(renderPreview(code()))
  parent.append(display, tex, sample, node('small', '无需手写美元符号。预览使用 KaTeX，发布使用 MathJax。'))
  tex.oninput()
  return () => {
    if (!tex.value.trim() || tex.value.length > 4096 || (display.selectedIndex && tex.value.includes('\n'))) throw new Error('公式限 1–4096 字，行内公式不能换行')
    return code()
  }
}

function editStructured(tool, field) {
  const table = tool === 'table'
  const source = field.value.slice(field.selectionStart, field.selectionEnd)
  const before = field.value
  const dialog = node('dialog', '', 'writer-dialog')
  dialog.setAttribute('aria-label', table ? '编辑表格' : '编辑公式')
  dialog.append(node('h2', dialog.getAttribute('aria-label')))
  const read = table ? makeGrid(dialog, source) : makeFormula(dialog, source)
  const err = node('p')
  err.setAttribute('role', 'alert')
  const footer = node('div', '', 'row')
  const confirm = action(source ? '替换选中内容' : '插入正文', () => {
    try {
      if (!field.isConnected || field.value !== before) throw new Error('原文已变化，请取消并重新选择')
      const value = read()
      if (source || (!table && !value.startsWith('$$'))) insert(field, value, [0, value.length])
      else insertBlock(field, value, 0, value.length)
      dialog.close()
      field.focus({ preventScroll: true })
    } catch (error) { err.textContent = error.message }
  }, 'writer-insert')
  confirm.className = 'primary'
  footer.append(action('取消', () => dialog.close()), confirm)
  dialog.append(err, footer)
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
  dialog.querySelector('input,textarea')?.select()
}

// One textarea remains the canonical draft. The active block editor patches only
// its original source range, so untouched sections never round-trip through HTML.
function createWorkspace(getPost, toast, uploadImage, apply) {
  const editor = $('editor')
  const modes = node('div', '', 'writer-modes')
  const blocks = node('div', '', 'writer-blocks')
  const append = action('＋ 新段落', () => {
    const gap = body.value.endsWith('\n\n') || !body.value ? '' : body.value.endsWith('\n') ? '\n' : '\n\n'
    if (body.value.length + gap.length >= body.maxLength) return toast('超过正文字数上限')
    const start = body.value.length + gap.length
    preview(false)
    insert(body, gap, [gap.length, gap.length], body.value.length, body.value.length)
    body.setSelectionRange(start, start)
    body.scrollIntoView?.({ block: 'end' })
  }, 'writer-append')
  const modeNames = { source: '源码', blocks: '可视化', desktop: '桌面预览', mobile: '手机预览' }
  let selected, moving, mode = 'source'
  function buildBlocks() {
    const raw = sourceBlocks(body.value)
    // Bound the number of independent preview surfaces on very long drafts.
    const stride = Math.ceil(raw.length / 450)
    const parts = []
    for (let i = 0; i < raw.length; i += stride) parts.push(raw.slice(i, i + stride).join(''))
    $('tools').hidden = true
    blocks.replaceChildren()
    selected = null
    function move(from, to) {
      if (!Number.isInteger(from) || !parts[from] || from === to || parts.join('') !== body.value) return
      const contents = parts.map(p => p.replace(/\n+$/, ''))
      const gaps = parts.map((p, i) => p.slice(contents[i].length))
      contents.splice(to, 0, contents.splice(from, 1)[0])
      const updated = contents.map((v, i) => v + (i < parts.length - 1 && !gaps[i] ? '\n\n' : gaps[i])).join('')
      if (body.maxLength > 0 && updated.length > body.maxLength) return toast('超过正文字数上限')
      body.value = updated
      body.dispatchEvent(new Event('input', { bubbles: true }))
      blocks.children[to]?.scrollIntoView?.({ block: 'nearest' })
    }
    for (const [index, part] of parts.entries()) {
      const row = node('div', '', 'writer-block')
      const content = node('div', '', 'block-preview')
      const handle = node('div', '', 'block-controls')
      const input = node('textarea', '', 'block-input')
      input.hidden = true
      input.value = part.replace(/\n+$/, '')
      input.rows = Math.min(14, input.value.split('\n').length + 1)
      input.setAttribute('aria-label', `编辑第 ${index + 1} 段`)
      function paint() {
        content.replaceChildren(prepareFragment(input.value))
        if (!content.childElementCount) content.append(node('small', '空白段落 · 点击输入'))
      }
      function activate() {
        if (selected) selected.hidden = true
        selected = input
        input.hidden = false
        $('tools').hidden = false
        input.maxLength = body.maxLength - body.value.length + input.value.length
        input.focus({ preventScroll: true })
        input.scrollIntoView?.({ block: 'nearest' })
      }
      content.onclick = event => {
        if (!event.target.closest('a,summary')) activate()
      }
      const edit = action('编辑', activate)
      handle.append(edit)
      if (index) handle.append(action('↑', () => move(index, index - 1)))
      if (index < parts.length - 1) handle.append(action('↓', () => move(index, index + 1)))
      for (const button of handle.children) button.title = { '↑': '上移此段', '↓': '下移此段' }[button.textContent] || '编辑本段源码'
      row.ondragstart = event => {
        if (!event.target.closest('img')) return
        moving = index
        event.dataTransfer.setData('application/x-writer-block', String(index))
        event.dataTransfer.effectAllowed = 'move'
      }
      row.ondragend = () => { moving = undefined }
      row.ondragover = event => { if (moving != null) event.preventDefault() }
      row.ondrop = event => {
        if (moving == null) return
        event.preventDefault()
        move(moving, index)
        moving = undefined
      }
      const suffix = part.slice(input.value.length)
      let redraw
      input.oninput = event => {
        event.stopPropagation()
        if (parts.join('') !== body.value) return buildBlocks()
        parts[index] = input.value + suffix
        body.value = parts.join('')
        body.dispatchEvent(new window.CustomEvent('input', { bubbles: true, detail: 'block' }))
        window.clearTimeout(redraw)
        redraw = window.setTimeout(paint, 120)
      }
      input.sourceStart = () => parts.slice(0, index).join('').length
      paint()
      row.append(handle, content, input)
      blocks.append(row)
    }
  }
  function field() { return mode === 'blocks' && selected ? selected : body }
  function switchMode(next) {
    toggleFormats(false)
    mode = next
    const visual = next === 'blocks'
    for (const item of modes.children) if (item.dataset.mode) item.setAttribute('aria-pressed', String(item.dataset.mode === next))
    $('rendered').classList.toggle('writer-phone', next === 'mobile')
    body.hidden = visual
    blocks.hidden = append.hidden = !visual
    if (visual) buildBlocks()
    else { blocks.replaceChildren(); selected = null }
    $('outline').hidden = true
    hideSlash()
  }
  function prepareImage() {
    if (mode !== 'blocks') return
    const start = selected?.sourceStart() || 0
    const range = selected ? [start + selected.selectionStart, start + selected.selectionEnd] : [body.value.length, body.value.length]
    preview(false)
    body.setSelectionRange(...range)
  }
  for (const [key, label] of Object.entries(modeNames)) {
    const trigger = action(label, () => {
      try { preview(['desktop', 'mobile'].includes(key), getPost(), key) }
      catch (error) { toast(error.message) }
    })
    trigger.dataset.mode = key
    modes.append(trigger)
  }
  modes.append(action('专注', event => {
    const on = document.body.classList.toggle('writer-focus')
    event.currentTarget.setAttribute('aria-pressed', String(on))
    event.currentTarget.textContent = on ? '退出专注' : '专注'
    fit()
  }, 'writer-focus'))
  $('fields').before(modes)
  body.after(blocks, append)
  body.placeholder = '从这里开始写… 在行首输入 / 打开命令菜单'
  const desc = $('description')
  desc.closest('label').after(action('从正文提取摘要', () => {
    const fragment = renderPreview(body.value)
    for (const el of fragment.querySelectorAll('pre,table,h1,h2,h3,h4,h5,h6,math')) el.remove()
    const text = fragment.textContent.trim().replace(/\s+/g, ' ')
    if (!text) return toast('请先写一点正文')
    if (desc.value.trim() && !confirm('用正文开头替换已有摘要？')) return
    const letters = Array.from(text)
    desc.value = letters.length > 140 ? letters.slice(0, 139).join('') + '…' : text
    desc.dispatchEvent(new Event('input', { bubbles: true }))
  }, 'writer-summary'))

  const slash = node('div')
  slash.id = 'writer-slash'
  slash.setAttribute('role', 'group')
  slash.setAttribute('aria-label', '插入命令')
  $('tools').append(slash)
  const commands = [['h1', '一级标题'], ['heading', '二级标题'], ['subheading', '三级标题'], ['list', '无序列表'],
    ['ordered', '有序列表'], ['task', '待办'], ['quote', '引用'], ['fence', '代码块'], ['table', '表格'], ['formula', '公式'],
    ['image', '上传图片'], ['details', '折叠内容'], ['note', '提示卡片'], ['rule', '分隔线']]
  let active = 0, request
  function hideSlash() { slash.hidden = true; request = null }
  function choose(tool) {
    if (!request) return
    const { input, start, end, value } = request
    hideSlash()
    if (input.value !== value || !input.isConnected) return
    input.setSelectionRange(start, end)
    input.setRangeText('', start, end, 'end')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    apply(tool)
  }
  function highlight(index) {
    const size = slash.children.length
    active = (index + size) % size
    for (const item of slash.children) item.classList.toggle('chosen', item === slash.children[active])
    const item = slash.children[active]
    if (item.offsetTop < slash.scrollTop) slash.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > slash.scrollTop + slash.clientHeight) slash.scrollTop = item.offsetTop + item.offsetHeight - slash.clientHeight
  }
  function offer(input) {
    hideSlash()
    const end = input.selectionStart
    const match = /(?:^|\n)[ \t]*\/([\w\u4e00-\u9fff]*)$/.exec(input.value.slice(0, end))
    if (!match || input.selectionEnd !== end) return
    const query = match[1].toLowerCase()
    const hits = commands.filter(([name, label]) => name.startsWith(query) || label.includes(query))
    if (!hits.length) return
    request = { input, end, start: end - query.length - 1, value: input.value }
    slash.replaceChildren(...hits.map(([name, label]) => {
      const item = action(label, () => choose(name))
      item.dataset.command = name
      item.onmousedown = event => event.preventDefault()
      return item
    }))
    toggleFormats(false)
    slash.hidden = false
    highlight(0)
  }
  hideSlash()
  $('fields').addEventListener('input', event => {
    if (event.target === field() && !event.isComposing) offer(event.target)
  }, true)
  body.addEventListener('input', event => {
    if (mode === 'blocks' && event.detail !== 'block') buildBlocks()
  })
  $('fields').addEventListener('keydown', event => {
    if (!request || event.isComposing) return
    if (event.key === 'Enter') choose(slash.children[active].dataset.command)
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') highlight(active + (event.key === 'ArrowDown' ? 1 : -1))
    else if (event.key === 'Escape') hideSlash()
    else {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(event.key)) hideSlash()
      return
    }
    event.preventDefault()
  })
  document.addEventListener('pointerdown', event => { if (!slash.contains(event.target)) hideSlash() })
  document.addEventListener('keydown', event => {
    if (!event.defaultPrevented && event.key === 'Escape' && document.body.classList.contains('writer-focus') && !document.querySelector('.writer-dialog[open]')) $('writer-focus').click()
  })
  for (const kind of ['paste', 'drop']) $('fields').addEventListener(kind, event => {
    if (event.target !== field()) return
    const files = Array.from((event.clipboardData || event.dataTransfer)?.files || [])
    if (!files.length) return
    event.preventDefault()
    if (files.length > 1 || !files[0].type.startsWith('image/')) return toast('请一次插入一张图片')
    prepareImage()
    uploadImage?.(files[0])
  })
  switchMode('source')
  return { field, prepareImage, switchMode }
}

// Canvas re-encoding deliberately drops camera metadata; never upload the original.
export async function compress(file, maxSide = 2048) {
  if (!Number.isInteger(maxSide) || maxSide < 1) throw new Error('请指定有效的图片尺寸')
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw new Error('请选择照片或位图')
  const img = new Image()
  img.src = URL.createObjectURL(file)
  try {
    await img.decode()
    const canvas = document.createElement('canvas')
    for (const edge of new Set([2048, 1600, 1280, 960, 640].map(n => Math.min(n, maxSide)))) {
      const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight))
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const encode = (type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality))
      const webp = await encode('image/webp', .84)
      if (webp?.type === 'image/webp' && webp.size <= 524288) return webp
      if (webp?.type === 'image/webp' && edge > 640) continue
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      const jpeg = await encode('image/jpeg', .78)
      if (jpeg?.type === 'image/jpeg' && jpeg.size <= 524288) return jpeg
    }
    throw new Error('无法压缩到 512 KiB 内，请换一张图片')
  } finally { URL.revokeObjectURL(img.src) }
}
