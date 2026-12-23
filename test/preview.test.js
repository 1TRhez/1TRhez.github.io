import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import test from 'node:test'

globalThis.window = new JSDOM('').window
const { renderPreview } = await import('../studio/preview.js')

test('preview renders the original changelog with safe timeline styles', () => {
  const source = readFileSync(new URL('../blog/source/_posts/My-First-Blog.md', import.meta.url), 'utf8')
  const fragment = renderPreview(source)
  assert.equal(fragment.querySelector('div').style.borderLeftWidth, '2px')
  assert.ok(fragment.querySelector('strong[style]').style.color)
  assert.ok(fragment.querySelector('br'))
  assert.ok(fragment.querySelector('code'))
})

test('preview keeps quoted Chinese bold, literal code, and strips active HTML', () => {
  const result = renderPreview('- 我在**“墨笺studio”**写的 `**“示例”**`\n\n<div id="tools" style="position:fixed;color:red"><script>0</script><img onerror="x()"><iframe></iframe></div>')
  assert.equal(result.querySelector('li strong').textContent, '“墨笺studio”')
  assert.equal(result.querySelector('code').textContent, '**“示例”**')
  assert.equal(result.querySelector('[id],script,iframe,[onerror]'), null)
  assert.equal(result.querySelector('div').style.position, '')
})
