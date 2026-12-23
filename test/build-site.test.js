import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import test from 'node:test'
import { load } from 'cheerio'
import { renderPost } from '../studio/posts.js'

const root = join(import.meta.dirname, '..')

test('Hexo publishes a new Shanghai-dated post, isolates private files and toggles comments', t => {
  // Do not touch the actual blog, caches or dist even if a build fails.
  const dir = mkdtempSync(join(tmpdir(), 'blog-build-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const file of ['build-site.mjs', 'comments.js', 'cjk-strong.cjs', 'blog']) {
    cpSync(join(root, file), join(dir, file), {
      recursive: true,
      filter: path => !['node_modules', 'db.json', 'public', '.deploy_git'].includes(basename(path))
    })
  }
  symlinkSync(join(root, 'blog/node_modules'), join(dir, 'blog/node_modules'), 'junction')
  const build = api => execFileSync(process.execPath, ['build-site.mjs'], {
    cwd: dir, env: { ...process.env, COMMENTS_API: api, TZ: 'UTC' }
  })
  const file = path => join(dir, 'dist', path)
  const html = path => load(readFileSync(file(path)))
  const source = join(dir, 'blog/source/_posts/build-example.md')
  writeFileSync(source, renderPost({}, {
    title: '测试文章', tags: ['测试标签'], categories: ['测试分类'],
    description: '测试摘要', body: '## 标题\n\n**新稿正文**\n\n我在**“墨笺studio”**写的'
  }, '2100-01-01 00:10:00'))
  writeFileSync(join(dir, '.dev.vars'), 'PRIVATE=1')
  build('https://comments.example.com/')
  const path = '/2100/01/01/build-example/'
  const post = html(`${path}index.html`)
  assert.deepEqual(post('#article-container strong').toArray().map(el => post(el).text()), ['新稿正文', '“墨笺studio”'])
  assert.equal(post('#post-meta time').first().attr('datetime'), '2099-12-31T16:10:00.000Z')
  for (const page of ['', 'archives/', 'archives/2100/01/', 'tags/测试标签/', 'categories/测试分类/']) {
    assert.ok(html(`${page}index.html`)(`main > :first-child a[href="${path}"]`).length, page)
  }
  const xml = load(readFileSync(file('search.xml')), { xml: true })
  const urls = xml('entry url').map((_, el) => xml(el).text()).get()
  assert.ok(urls.includes(path))
  assert.ok(urls.includes('/2026/12/20/guangxuan/'))
  for (const url of urls) {
    const script = html(`${decodeURIComponent(url)}index.html`)('script[defer][src="/comments.js"]')
    assert.equal(script.length, 1, url)
    assert.equal(script.attr('data-api'), 'https://comments.example.com')
  }
  for (const asset of ['comments.js', 'moon.ico', 'projects/index.html', 'projects/sparkharness/index.html']) {
    assert.ok(existsSync(file(asset)), asset)
  }
  for (const privatePath of ['blog', 'studio', 'source', '_posts', 'node_modules', '.dev.vars', 'db.json']) {
    assert.ok(!existsSync(file(privatePath)), privatePath)
  }
  assert.equal(html('projects/index.html')('script[src="/comments.js"]').length, 0)
  rmSync(source)
  build('')
  assert.ok(!existsSync(file(path)))
  assert.ok(!existsSync(file('comments.js')))
  assert.equal(html('2026/12/20/guangxuan/index.html')('script[src="/comments.js"]').length, 0)
})
