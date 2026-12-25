import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const root = import.meta.dirname
const blog = join(root, 'blog')
const generated = join(blog, 'public')
const dist = join(root, 'dist')

function commentsOrigin(value) {
  if (!value?.trim() || value.trim() === 'off') return ''
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.href !== `${url.origin}/`) {
    throw new Error('COMMENTS_API 必须为 HTTPS 源地址，例如 https://blog.example.com')
  }
  return url.origin
}

function hexo(script) {
  const npm = process.env.npm_execpath
  const options = {
    cwd: blog,
    stdio: 'inherit',
    env: { ...process.env, TZ: 'Asia/Shanghai' }
  }
  if (npm) execFileSync(process.execPath, [npm, 'run', script], options)
  else if (process.platform === 'win32') execFileSync('cmd.exe', ['/d', '/c', 'npm', 'run', script], options)
  else execFileSync('npm', ['run', script], options)
}

const api = commentsOrigin(process.env.COMMENTS_API)
// Never mix files left over from an older build (including deleted posts) into Pages.
hexo('clean')
hexo('build')
rmSync(dist, { recursive: true, force: true })
let posts = 0
for (const entry of readdirSync(generated, { recursive: true, withFileTypes: true })) {
  const source = join(entry.parentPath, entry.name)
  const path = relative(generated, source).replaceAll('\\', '/')
  if (entry.isSymbolicLink() || entry.name.startsWith('.') || entry.name === 'node_modules') {
    throw new Error(`不能发布：${path}`)
  }
  if (entry.isDirectory()) continue
  if (!/\.(html|xml|css|js|ico|png|jpe?g|gif|webp|avif|svg|woff2?|mp[34])$/i.test(path)) {
    throw new Error(`非站点资源：${path}`)
  }
  const target = join(dist, path)
  mkdirSync(dirname(target), { recursive: true })
  const post = /^\d{4}\/\d{2}\/\d{2}\/[^/]+\/index\.html$/.test(path)
  const feed = /^(?:page\/\d+\/)?index\.html$/.test(path)
  if (!path.endsWith('.html') || path.startsWith('offline/') || path.startsWith('projects/sparkharness/')) {
    copyFileSync(source, target)
    continue
  }
  // Keep the original Butterfly markup/scripts byte-for-byte outside the insertion.
  const page = readFileSync(source, 'utf8')
  const end = page.lastIndexOf('</body>')
  if (end < 0 || (post && !page.includes('id="post"'))) throw new Error(`页面模板不完整：${path}`)
  const script = name => `<script defer src="/${name}.js" data-api="${api}"></script>`
  let tag = feed ? script('js/feed') : ''
  if (api && post) tag += script('js/article-views')
  if (api && (post || ['about/index.html','questions/index.html','friends/index.html','moments/index.html','changes/index.html'].includes(path))) tag += script('comments')
  const features = ['reader','discover','luna','series','space','status']
  const head = features.map(name => `<link rel="stylesheet" href="/css/${name}.css">`).join('') +
    '<link rel="manifest" href="/site.webmanifest"><link rel="alternate" type="application/rss+xml" title="1TRhez RSS" href="/rss.xml">'
  tag += script('js/offline') + features.map(name => script('js/'+name)).join('')
  writeFileSync(target, page.slice(0, end).replace('</head>', head + '</head>') + tag + page.slice(end))
  if (post) posts++
}
if (!posts) throw new Error('未生成任何文章，请检查 Hexo permalink 和源稿')
// Keep old bookmarks and offline reading-list links after moving the changelog.
for (const prefix of ['', 'offline/']) {
  const dir = join(dist, prefix, '2026/04/18/My-First-Blog')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), '<!doctype html><meta charset="utf-8"><title>更新日志</title><link rel="canonical" href="/changes/"><meta http-equiv="refresh" content="0; url=/changes/"><a href="/changes/">更新日志已搬家，点这里继续阅读</a>')
}
if (api) copyFileSync(join(root, 'comments.js'), join(dist, 'comments.js'))
copyFileSync(join(blog,'node_modules/qrcode-generator/qrcode.js'), join(dist,'js/qrcode.js'))
copyFileSync(join(root,'studio/public/admin/changelog.js'), join(dist,'js/changelog.js'))
writeFileSync(join(dist,'site.webmanifest'), JSON.stringify({ name:'1TRhez · 个人空间', short_name:'1TRhez', start_url:'/', display:'standalone',
  theme_color:'#23262c', background_color:'#23262c', icons:[{src:'/moon.ico',sizes:'any',type:'image/x-icon'}] }))
console.log(`dist: ${posts} 篇文章，留言${api ? '已启用' : '未配置'}`)
