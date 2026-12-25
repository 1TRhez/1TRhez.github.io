/* global hexo */
const { parseDocument, DomUtils } = require('htmlparser2')

const escape = value => String(value ?? '')
  .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Build from published post bodies only, never from the live DOM (comments, forms,
// visitor information). Reading copies are self-contained and make no requests.
const allowed = new Set('p div span strong b i em del u s mark small sup sub h1 h2 h3 h4 h5 h6 blockquote pre code ul ol li table thead tbody tr td th figure figcaption dl dt dd details summary'.split(' '))
const omit = new Set('script style iframe object embed template noscript form svg canvas audio video'.split(' '))
function readingCopy(node, link) {
  if (node.type === 'text') return escape(node.data)
  const name = node.name
  if (omit.has(name)) return ''
  if (name === 'hr' || name === 'br') return `<${name}>`
  if (name === 'img') return `<small>〔${escape(node.attribs.alt || '图片')} · 联网查看〕</small>`
  if (name === 'input' && node.attribs.type === 'checkbox') return 'checked' in node.attribs ? '☑ ' : '☐ '
  const body = (node.children || []).map(child => readingCopy(child, link)).join('')
  if (name === 'a' && node.attribs.href) {
    try {
      const url = new URL(node.attribs.href, link)
      if (/^https?:$/.test(url.protocol)) return `<a href="${escape(url.href)}" rel="noreferrer">${body}</a>`
    } catch { /* malformed links remain text */ }
  }
  return allowed.has(name) ? `<${name}>${body}</${name}>` : body
}

function page(title, body, canonical) {
  const shelf = !canonical
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';${shelf ? " script-src 'self'; worker-src 'self'; connect-src 'self'" : ''}">
<title>${escape(title)} · 离线阅读</title>${shelf ? '<script defer src="/js/offline.js"></script>' : `<link rel="canonical" href="${escape(canonical)}">`}
<style>html{color-scheme:light dark;background:#f6f8fb;color:#273549}body{font:1rem/1.9 system-ui,sans-serif;max-width:44rem;margin:6vh auto;padding:0 1.25rem;overflow-wrap:anywhere}h1,h2,h3{line-height:1.45}nav,small{font-size:.88rem;color:#58667b}a{color:#146998;text-underline-offset:.22em}pre,table{display:block;overflow:auto}pre,blockquote,#offline-list a{background:#e8eef5;padding:.7rem 1rem;border-radius:.7rem}figure,blockquote{margin-inline:0}td,th{padding:.3rem}ul#offline-list{list-style:none;padding:0}#offline-list a{display:block;margin:.65rem 0}@media(prefers-color-scheme:dark){html{background:#191b1f;color:#dce1e9}nav,small{color:#b6c0ce}a{color:#92d4ff}pre,blockquote,#offline-list a{background:#2c3038}}</style></head>
<body><nav>${shelf ? '<a href="/">返回首页</a>　·　<a href="/rss.xml">RSS 订阅</a>' : `<a href="/offline/">离线书架</a>　·　<a href="${escape(canonical)}">查看原文</a>`}</nav><main><h1>${escape(title)}</h1>${body}</main></body></html>`
}

hexo.extend.generator.register('orbit-feed', function (locals) {
  const site = new URL(hexo.config.url)
  const routes = [{ path: 'offline/index.html', data: page('离线书架', '<p>收藏文章后，可在此设备离线阅读文字版。图片、公式排版和互动请联网查看。清除网站数据或浏览器自动回收空间会移除离线副本。</p><p id="offline-status" role="status">正在读取本机缓存…</p><ul id="offline-list"></ul>') }]
  const items = []
  for (const post of locals.posts.sort('-date').toArray()) {
    if (post.published === false || post.hidden || post.unlisted || post.password || post.encrypt || post.private) continue
    const link = new URL(post.path, site)
    if (link.origin !== site.origin || !/^\/\d{4}\/\d{2}\/\d{2}\/[^/]+\/$/.test(link.pathname)) continue
    const title = post.title || '无标题'
    const doc = parseDocument(post.content || '')
    if (post.offline !== false) {
      routes.push({ path: `offline/${post.path}index.html`, data: page(title,
        `<small>离线文字版 · 图片及完整排版请联网查看原文</small><article>${readingCopy(doc, link)}</article>`, link.href) })
    }
    if (post.feed === false || items.length >= 30) continue
    const source = post.description ? parseDocument(String(post.description)) : doc
    const description = Array.from(DomUtils.innerText(source).replace(/\s+/g, ' ').trim()).slice(0, 220).join('')
    const href = escape(link.href)
    items.push(`<item><title>${escape(title)}</title><link>${href}</link><guid isPermaLink="true">${href}</guid><pubDate>${new Date(+post.date).toUTCString()}</pubDate><description>${escape(escape(description))}</description></item>`)
  }
  const home = escape(site.href)
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${escape(hexo.config.title)}</title><link>${home}</link><description>${escape(hexo.config.description || hexo.config.title)}</description><language>zh-CN</language>
<atom:link href="${home}rss.xml" rel="self" type="application/rss+xml"/>
${items.join('\n')}
</channel></rss>`
  return [...routes, { path: 'rss.xml', data: xml }]
})
