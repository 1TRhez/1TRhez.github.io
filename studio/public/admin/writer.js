import { renderPreview } from '../vendor/preview.js'

const $ = id => document.getElementById(id)
const body = $('body')
let outlineTimer
let measure

function outline() {
  const menu = $('outline')
  menu.hidden = true
  if (!window.markdownit || $('fields').hidden) return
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
  $('count').textContent = `${Array.from(body.value.replace(/\s/g, '')).length} 字`
  window.clearTimeout(outlineTimer)
  outlineTimer = window.setTimeout(outline, 400)
}

export function preview(show, post) {
  toggleFormats(false)
  const rendered = $('rendered')
  if (show) {
    const title = document.createElement('h1')
    title.textContent = headline(post) || '未命名文章'
    rendered.replaceChildren(title, renderPreview(post.body))
    for (const a of rendered.querySelectorAll('a')) {
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    }
    for (const img of rendered.querySelectorAll('img')) {
      const src = img.getAttribute('src')
      if (src?.startsWith('/Blogimg/')) img.src = 'https://1trhez.github.io' + src
      img.loading = 'lazy'
    }
  } else rendered.replaceChildren()
  rendered.hidden = !show
  $('outline').hidden = true
  $('fields').hidden = $('tools').hidden = show
  $('preview').textContent = show ? '编辑' : '预览'
  $('preview').setAttribute('aria-pressed', show)
  fit()
}

const formats = [
  ['underline', '下划线'], ['strike', '删除线'], ['italic', '斜体'],
  ['task', '☐ 待办'], ['done', '☑ 已完成'], ['ordered', '有序列表'],
  ['rule', '分隔线'], ['highlight', '高亮'], ['subheading', '三级标题']
]

function toggleFormats(open) {
  $('formats').hidden = !open
  $('moreTools').setAttribute('aria-expanded', String(open))
}

function format(tool) {
  let start = body.selectionStart
  let end = body.selectionEnd
  const text = body.value.slice(start, end)
  const prefix = { heading: '## ', subheading: '### ', quote: '> ', list: '- ', task: '- [ ] ', done: '- [x] ' }[tool]
  let change, selection
  if (prefix || tool === 'ordered') {
    if (text.endsWith('\n')) end--
    start = body.value.slice(0, start).lastIndexOf('\n') + 1
    const lineEnd = body.value.indexOf('\n', end)
    const tail = (lineEnd === -1 ? body.value.length : lineEnd) - end
    end += tail
    const lines = body.value.slice(start, end).split('\n')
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
    const before = body.value.slice(0, start)
    const gap = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    change = gap + '---\n\n' + text
    selection = [change.length - text.length, change.length]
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
  if (body.maxLength > 0 && body.value.length + change.length - (end - start) > body.maxLength) throw new Error('排版后超过正文字数上限')
  body.focus({ preventScroll: true })
  body.setRangeText(change, start, end)
  body.setSelectionRange(start + selection[0], start + selection[1])
  body.dispatchEvent(new Event('input', { bubbles: true }))
}

export function setupEditor(getPost, toast) {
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
    try { format(tool) }
    catch (error) { toast(error.message) }
  }
  body.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    const tool = event.shiftKey ? key === 'x' && 'strike' : { b: 'bold', i: 'italic', u: 'underline' }[key]
    if (tool) {
      event.preventDefault()
      apply(tool)
    }
  })
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.title = button.getAttribute('aria-label') || button.textContent
    button.onmousedown = event => event.preventDefault()
    button.onclick = () => apply(button.dataset.tool)
  }
  $('image').onclick = () => { toggleFormats(false); $('file').click() }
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

// Canvas re-encoding deliberately drops camera metadata; never upload the original.
export async function compress(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw new Error('请选择照片或位图')
  const img = new Image()
  img.src = URL.createObjectURL(file)
  try {
    await img.decode()
    const canvas = document.createElement('canvas')
    for (const edge of [2048, 1600, 1280, 960, 640]) {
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
