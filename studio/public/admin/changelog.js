// Shared by the public timeline and Studio. Never interpret stored HTML.
function safeHref(value) {
  if (!/^(?:https:\/\/|\/(?!\/))/i.test(value) || /[\\\s]/.test(value)) return ''
  try {
    const url = new URL(value, 'https://1trhez.github.io/')
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch { return '' }
}

function inline(parent, text) {
  const tokens = /`([^`]+)`|\[([^\[\]]+)\]\(([^()\s]+)\)|\*\*([^*]+)\*\*/g
  let offset = 0
  for (const match of text.matchAll(tokens)) {
    const [raw, code, label, href, bold] = match
    parent.append(text.slice(offset, match.index))
    offset = match.index + raw.length
    const part = document.createElement(code ? 'code' : label ? 'a' : 'b')
    if (label) {
      const url = safeHref(href)
      if (!url) { parent.append(raw); continue }
      part.setAttribute('href', url)
      part.rel = 'noopener noreferrer'
    }
    part.textContent = code || label || bold
    parent.append(part)
  }
  parent.append(text.slice(offset))
}

export function renderChange(item) {
  const entry = document.createElement('div')
  entry.className = 'change-entry'
  entry.style.cssText = 'margin-bottom:20px;position:relative;overflow-wrap:anywhere'
  const heading = document.createElement('strong')
  heading.style.color = '#49b1f5'
  const version = (item.title || '').trim()
  if (/^v\d+(?:\.\d+)+$/i.test(version)) heading.id = version.toLowerCase().replaceAll('.', '-')
  const date = new Date(item.publishAt + 28800000).toISOString().slice(0,10)
  heading.textContent = `${version || '版本号'} | ${date} ${item.period || ''}`.trim()
  const body = document.createElement('p')
  for (const line of (item.body || '').split(/\r?\n/)) {
    const text = line.trim().replace(/^(?:•\s*|[-*]\s+)/, '')
    if (!text) continue
    if (body.childNodes.length) body.append(document.createElement('br'))
    body.append('• ')
    // Ignore colons in code spans and link destinations.
    const split = [...text.matchAll(/`[^`]*`|\]\([^()]*\)|[：:](?!\/\/)/g)].find(m => m[0].length === 1)?.index
    if (split > 0) {
      const label = document.createElement('b')
      inline(label, text.slice(0, split).trim())
      body.append(label, '：')
      inline(body, text.slice(split + 1).trim())
    } else inline(body, text)
  }
  if (item.link && safeHref(item.link)) {
    const link = document.createElement('a')
    link.setAttribute('href', safeHref(item.link))
    link.textContent = '相关链接 ↗'
    link.rel = 'noopener noreferrer'
    if (body.childNodes.length) body.append(document.createElement('br'))
    body.append(link)
  }
  entry.append(heading, body)
  return entry
}
