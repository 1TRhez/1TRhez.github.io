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
  for (const file of ['build-site.mjs', 'comments.js', 'cjk-strong.cjs', 'article-image-rows.cjs', 'blog', 'studio/public/admin/changelog.js']) {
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
  const pinned = join(dir, 'blog/source/_posts/pinned-example.md')
  writeFileSync(pinned, renderPost({}, {
    title: '置顶旧文', tags: ['置顶标签'], categories: [], sticky: 1000,
    description: '', body: '<u>下划线</u>和~~删除~~\n\n---\n\n- [ ] 待办\n- [x] 完成'
  }, '2001-01-01 09:10:00'))
  writeFileSync(source, renderPost({}, {
    title: '测试文章', tags: ['测试标签'], categories: ['测试分类'],
    description: '测试摘要', body: '## 标题\n\n**新稿正文**\n\n我在**“墨笺studio”**写的\n\n'
      + '前文\n![甲](https://example.com/a.webp)![乙](https://example.com/b.webp)\n后文\n\n'
      + '![丙](https://example.com/c.webp)'
  }, '2100-01-01 00:10:00'))
  writeFileSync(join(dir, '.dev.vars'), 'PRIVATE=1')
  build('https://comments.example.com/')
  const path = '/2100/01/01/build-example/'
  const post = html(`${path}index.html`)
  const homepage = html('index.html')
  const first = homepage('.recent-post-item').first()
  assert.equal(first.attr('data-path'), '/2001/01/01/pinned-example/')
  assert.equal(first.attr('data-sticky'), '1000')
  assert.equal(first.find('.feed-count').length, 1)
  assert.equal(first.find('.article-meta__tags').text(), '置顶标签')
  const body = html('2001/01/01/pinned-example/index.html')('#article-container')
  assert.equal(body.find('u').text(), '下划线')
  assert.equal(body.find('del').text(), '删除')
  assert.equal(body.find('hr').length, 1)
  assert.equal(body.find('input[type=checkbox][disabled]').length, 2)
  assert.equal(body.find('input[checked]').length, 1)
  assert.equal(post('#post-meta .meta-secondline').length, 1)
  assert.equal(post('#post-meta .meta-firstline').length, 1)
  assert.equal(post('#busuanzi_value_page_pv').length, 0)
  assert.equal(post('script[src="/js/article-views.js"]').attr('data-api'), 'https://comments.example.com')
  const styles = post('link[rel="stylesheet"]').toArray().map(el => post(el).attr('href'))
  const themeIndex = styles.findIndex(href => /^\/css\/index\.css(?:\?|$)/.test(href))
  assert.ok(themeIndex >= 0)
  assert.ok(styles.indexOf('/css/appearance.css') > themeIndex, 'article image overrides load after the theme stylesheet')
  assert.match(readFileSync(file('css/appearance.css'), 'utf8'), /#post > #article-container img/)
  for (const listing of ['index.html', 'page/2/index.html']) {
    assert.equal(html(listing)('script[src="/js/feed.js"]').attr('data-api'), 'https://comments.example.com')
    assert.equal(html(listing)('script[src="/js/article-views.js"]').length, 0)
  }
  assert.equal(html('about/index.html')('script[src="/comments.js"]').length, 1)
  assert.equal(html('about/index.html')('#about-discussion').length, 1)
  const questions = html('questions/index.html')
  assert.equal(questions('#anonymous-questions').length, 1)
  assert.equal(questions('script[src="/comments.js"]').attr('data-api'), 'https://comments.example.com')
  assert.ok(html('index.html')('.menus_item:contains("生活") a[href="/questions/"]:contains("匿名提问")').length >= 2)
  assert.deepEqual(post('#article-container strong').toArray().map(el => post(el).text()), ['新稿正文', '“墨笺studio”'])
  const rows = post('#article-container .article-image-row')
  assert.equal(rows.length, 1, 'a real render wraps only the adjacent pair')
  assert.deepEqual(rows.children('img').toArray().map(el => post(el).attr('src')), ['https://example.com/a.webp', 'https://example.com/b.webp'])
  assert.match(rows.parent('p').text(), /前文[\s\S]*后文/)
  assert.equal(post('#article-container img').length, 3)
  assert.equal(post('#article-container img').last().parent('p').find('.article-image-row').length, 0)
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
  rmSync(pinned)
  build('')
  assert.ok(!existsSync(file(path)))
  assert.ok(!existsSync(file('comments.js')))
  assert.equal(html('about/index.html')('script[src="/comments.js"]').length, 0)
  assert.equal(html('questions/index.html')('script[src="/comments.js"]').length, 0)
  assert.equal(html('index.html')('script[src="/js/feed.js"]').attr('data-api'), '')
  assert.equal(html('2026/12/20/guangxuan/index.html')('script[src="/comments.js"]').length, 0)
})
