import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import imageRows from '../article-image-rows.cjs'

const css = readFileSync(new URL('../blog/source/css/appearance.css', import.meta.url), 'utf8')
const block = css.match(/#post > #article-container img\s*\{([^}]+)\}/)?.[1] ?? ''
const { layoutArticleImageRows, ROW_CLASS } = imageRows

function declarations(property) {
  return [...block.matchAll(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+);`, 'gm'))].map(match => match[1].trim())
}

test('article images stay proportional and capped across viewport and authored sizes', () => {
  assert.ok(block, 'article image rule should exist in appearance.css')
  assert.deepEqual(declarations('width'), ['auto'])
  assert.deepEqual(declarations('height'), ['auto'])

  // The plain cap is the fallback for engines without typed attr(); the enhanced
  // declaration must come second and still respect 90% and 30rem.
  const widths = declarations('max-width')
  assert.equal(widths.length, 2)
  assert.match(widths[0], /^min\(90%,\s*30rem\)$/)
  assert.match(widths[1], /^min\(90%,\s*30rem,\s*calc\(attr\(width type\(<number>\),\s*10000\) \* 1px\)\)$/)

  // Tall screenshots are bounded by the visible viewport; svh follows vh as a
  // fallback for mobile browser chrome.
  const heights = declarations('max-height')
  assert.equal(heights.length, 2)
  assert.match(heights[0], /^min\(60vh,\s*30rem\)$/)
  assert.match(heights[1], /^min\(60svh,\s*30rem\)$/)
  assert.deepEqual(declarations('object-fit'), ['contain'])
})

test('only a run of adjacent images becomes a wrapping flex row', () => {
  const row = css.match(new RegExp(`#post > #article-container \\.${ROW_CLASS} \\{([^}]+)\\}`))?.[1] ?? ''
  assert.match(row, /display:\s*flex;/)
  assert.match(row, /flex-wrap:\s*wrap;/)
  assert.match(row, /align-items:\s*flex-start;/)
  assert.match(row, /justify-content:\s*center;/)
  assert.match(row, /row-gap:\s*20px;/)
  assert.match(row, /margin-bottom:\s*20px;/)

  const item = css.match(new RegExp(`#post > #article-container \\.${ROW_CLASS} > img \\{([^}]+)\\}`))?.[1] ?? ''
  assert.match(item, /margin:\s*0 5px;/)
  assert.match(css, /@supports \(display: flex\)\s*\{\s*#post > #article-container \.article-image-row\s*\{/)
  // The original proportional/tall-image cap must stay outside the enhancement
  // so a browser without flex (or typed attr) keeps its old block layout.
  assert.ok(css.indexOf('#post > #article-container img {') < css.indexOf('@supports (display: flex)'))
})

test('adjacent images share a wrapper without moving or rewriting surrounding content', () => {
  const two = '<img src="a.webp" alt="一个 > 两个"><img src="b.webp">'
  const input = `<p>前文${two}后文</p>`
  assert.equal(
    layoutArticleImageRows(input),
    `<p>前文<span class="${ROW_CLASS}">${two}</span>后文</p>`
  )

  // Markdown can leave line breaks or a comment between two images. Keep that
  // original gap inside the group, and leave trailing space after the group.
  const spaced = '<p><img src="a.webp"> \n <!-- gap -->\n <img src="b.webp" />\n</p>'
  assert.equal(
    layoutArticleImageRows(spaced),
    `<p><span class="${ROW_CLASS}"><img src="a.webp"> \n <!-- gap -->\n <img src="b.webp" /></span>\n</p>`
  )

  const three = '<img src="a.webp"><img src="b.webp"><img src="c.webp">'
  assert.equal(layoutArticleImageRows(three), `<span class="${ROW_CLASS}">${three}</span>`)
})

test('isolated images, prose boundaries and code-like text are not grouped', () => {
  for (const html of [
    '<p><img src="only.webp"></p>',
    '<p><img src="a.webp">中间的文字<img src="b.webp"></p>',
    '<p><img src="a.webp"></p><p><img src="b.webp"></p>',
    '<li>说明<br><img src="a.webp"></li><li>下一项<img src="b.webp"></li>',
    '<div><img src="a.webp"></div><div><img src="b.webp"></div>',
    '<pre><code>&lt;img src="a.webp"&gt;&lt;img src="b.webp"&gt;</code></pre>',
    '<script>const example = "<img src=a><img src=b>"</script>'
  ]) {
    assert.equal(layoutArticleImageRows(html), html)
  }
  assert.equal(layoutArticleImageRows('纯文本 & < 符号'), '纯文本 & < 符号')
  assert.equal(layoutArticleImageRows(''), '')
})

test('an existing row is left alone so rendering the article again is idempotent', () => {
  const once = layoutArticleImageRows('<p>文字<img src="a.webp"><img src="b.webp"></p>')
  assert.equal(layoutArticleImageRows(once), once)

  const authored = `<p><span class="${ROW_CLASS} custom"><img src="a.webp"><img src="b.webp"></span></p>`
  assert.equal(layoutArticleImageRows(authored), authored)
})
