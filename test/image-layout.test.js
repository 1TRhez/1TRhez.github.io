import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../blog/source/css/appearance.css', import.meta.url), 'utf8')
const block = css.match(/#post > #article-container img\s*\{([^}]+)\}/)?.[1] ?? ''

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
