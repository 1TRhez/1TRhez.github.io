const $ = id => document.getElementById(id)
const body = $('body')
let outlineTimer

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
  body.style.height = 'auto'
  body.style.height = `${body.scrollHeight + 2}px`
  $('count').textContent = `${Array.from(body.value.replace(/\s/g, '')).length} 字`
  clearTimeout(outlineTimer)
  outlineTimer = setTimeout(outline, 400)
}

export function preview(show, post) {
  const rendered = $('rendered')
  if (show) {
    if (!window.markdownit) throw new Error('预览组件未加载，请先保存并刷新页面')
    const md = window.markdownit({ html: false, breaks: false })
    const title = document.createElement('h1')
    title.textContent = headline(post) || '未命名文章'
    rendered.innerHTML = md.render(post.body)
    rendered.prepend(title)
    for (const a of rendered.querySelectorAll('a')) {
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    }
    for (const img of rendered.querySelectorAll('img')) {
      const src = img.getAttribute('src')
      if (src.startsWith('/Blogimg/')) img.src = 'https://1trhez.github.io' + src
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

function format(tool) {
  let start = body.selectionStart
  const end = body.selectionEnd
  const text = body.value.slice(start, end)
  const prefix = { heading: '## ', quote: '> ', list: '- ' }[tool]
  let change, selection
  if (prefix) {
    start = body.value.slice(0, start).lastIndexOf('\n') + 1
    change = body.value.slice(start, end).split('\n').map(line => prefix + line).join('\n')
    selection = [change.length, change.length]
  } else if (tool === 'link') {
    const url = prompt('粘贴链接地址', 'https://')?.trim()
    if (!url) return
    if (!/^https?:\/\/[^\s<>]+$/i.test(url)) throw new Error('请输入完整的 HTTP 或 HTTPS 链接')
    const label = text || '链接文字'
    change = `[${label}](<${url}>)`
    selection = [1, 1 + label.length]
  } else {
    const fence = tool === 'bold' ? '**' : text.includes('\n') ? '\n```\n' : '`'
    change = fence + text + fence
    selection = [fence.length, fence.length + text.length]
  }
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
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.onmousedown = event => event.preventDefault()
    button.onclick = () => {
      try { format(button.dataset.tool) }
      catch (error) { toast(error.message) }
    }
  }
  $('image').onclick = () => $('file').click()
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
