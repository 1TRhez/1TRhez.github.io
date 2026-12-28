'use strict'

// Markdown writes adjacent images as consecutive <img> children. The browser
// used to treat every image as its own centered block, even when two narrow
// screenshots would fit side by side. Wrap each real run (two or more images,
// with only whitespace/comments between them) without changing the images or
// their surrounding prose.

const ROW_CLASS = 'article-image-row'
const RAW_TEXT = new Set(['script', 'style', 'textarea'])
const VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr'
])

function tokenize(html) {
  const tokens = []
  let at = 0
  while (at < html.length) {
    const start = html.indexOf('<', at)
    if (start < 0) {
      tokens.push({ type: 'raw', kind: 'text', raw: html.slice(at) })
      break
    }
    if (start > at) tokens.push({ type: 'raw', kind: 'text', raw: html.slice(at, start) })

    if (html.startsWith('<!--', start)) {
      const end = html.indexOf('-->', start + 4)
      if (end < 0) {
        tokens.push({ type: 'raw', kind: 'text', raw: html.slice(start) })
        break
      }
      tokens.push({ type: 'raw', kind: 'comment', raw: html.slice(start, end + 3) })
      at = end + 3
      continue
    }
    if (html.startsWith('<![CDATA[', start)) {
      const end = html.indexOf(']]>', start + 9)
      const stop = end < 0 ? html.length : end + 3
      tokens.push({ type: 'raw', kind: 'text', raw: html.slice(start, stop) })
      at = stop
      continue
    }
    if (html[start + 1] === '!' || html[start + 1] === '?') {
      const end = html.indexOf('>', start + 2)
      const stop = end < 0 ? html.length : end + 1
      tokens.push({ type: 'raw', kind: 'text', raw: html.slice(start, stop) })
      at = stop
      continue
    }

    const head = /^<(\/?)([A-Za-z][A-Za-z0-9:-]*)/.exec(html.slice(start))
    if (!head) {
      tokens.push({ type: 'raw', kind: 'text', raw: '<' })
      at = start + 1
      continue
    }

    // Attribute values may contain '>' (for example alt text). Find the actual
    // end of the tag while respecting both quote styles.
    let end = start + head[0].length
    let quote = ''
    for (; end < html.length; end++) {
      const char = html[end]
      if (quote) {
        if (char === quote) quote = ''
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '>') {
        break
      }
    }
    if (end >= html.length) {
      tokens.push({ type: 'raw', kind: 'text', raw: html.slice(start) })
      break
    }

    const raw = html.slice(start, end + 1)
    const name = head[2].toLowerCase()
    const closing = Boolean(head[1])
    at = end + 1
    if (closing) {
      tokens.push({ type: 'close', name, raw })
      continue
    }

    const selfClosing = /\/\s*>$/.test(raw) || VOID.has(name)
    if (!selfClosing && RAW_TEXT.has(name)) {
      const close = new RegExp(`</${name}\\s*>`, 'gi')
      close.lastIndex = at
      const found = close.exec(html)
      const stop = found ? found.index + found[0].length : html.length
      tokens.push({ type: 'raw', kind: 'text', raw: html.slice(start, stop) })
      at = stop
      continue
    }
    tokens.push({ type: 'open', name, raw, void: selfClosing })
  }
  return tokens
}

function parse(html) {
  const root = { name: '#root', children: [] }
  const stack = [root]
  for (const token of tokenize(html)) {
    if (token.type === 'raw') {
      stack.at(-1).children.push(token)
    } else if (token.type === 'open') {
      const node = { type: 'element', name: token.name, open: token.raw, close: '', children: [] }
      stack.at(-1).children.push(node)
      if (!token.void) stack.push(node)
    } else {
      let match = stack.length - 1
      while (match > 0 && stack[match].name !== token.name) match--
      if (match === 0) {
        stack.at(-1).children.push({ type: 'raw', kind: 'text', raw: token.raw })
      } else {
        stack[match].close = token.raw
        stack.length = match
      }
    }
  }
  return root
}

function isImage(node) {
  return node.type === 'element' && node.name === 'img'
}

function isGap(node) {
  return node.type === 'raw' && (node.kind === 'comment' || (node.kind === 'text' && /^\s*$/.test(node.raw)))
}

function isRow(node) {
  if (node.type !== 'element' || node.name !== 'span') return false
  const classes = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(node.open)
  return Boolean(classes && (classes[1] || classes[2] || classes[3] || '').split(/\s+/).includes(ROW_CLASS))
}

function serializeChildren(children, insideRow = false) {
  let out = ''
  for (let i = 0; i < children.length; i++) {
    const node = children[i]
    if (!insideRow && isImage(node)) {
      // A comment or whitespace between two images is still the same visual
      // run. Stop at the last image so trailing spacing stays where it was.
      let scan = i + 1
      let count = 1
      let last = i
      while (scan < children.length) {
        if (isImage(children[scan])) {
          count++
          last = scan
        } else if (!isGap(children[scan])) {
          break
        }
        scan++
      }
      if (count > 1) {
        out += `<span class="${ROW_CLASS}">` +
          children.slice(i, last + 1).map(child => serializeNode(child, true)).join('') +
          '</span>'
        i = last
        continue
      }
    }
    out += serializeNode(node, insideRow)
  }
  return out
}

function serializeNode(node, insideRow = false) {
  if (node.type === 'raw') return node.raw
  if (node.name === '#root') return serializeChildren(node.children)
  return node.open + serializeChildren(node.children, insideRow || isRow(node)) + node.close
}

function layoutArticleImageRows(html) {
  if (!html || !/<img(?:\s|\/?>)/i.test(html)) return html
  return serializeNode(parse(html))
}

module.exports = { layoutArticleImageRows, ROW_CLASS }
