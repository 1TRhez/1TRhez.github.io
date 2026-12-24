import { generateChallenge, validateChallenge } from 'capjs-core'
import { createHash } from 'node:crypto'
import { readJson, fail, json } from './http.js'

export const capReady = env => !!env.CAP_DB && env.CAP_SECRET?.length >= 32

export async function consumeCap(env, token) {
  if (!capReady(env)) return false
  const parts = token.split(':')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false
  const key = 't:' + parts[0] + ':' + createHash('sha256').update(parts[1]).digest('hex')
  return !!await env.CAP_DB.prepare('DELETE FROM cap_entries WHERE key=? AND expires>? RETURNING key').bind(key, Date.now()).first()
}

export async function cap(request, env, pathname) {
  if (!capReady(env)) fail(503, '验证暂不可用')
  if (request.method !== 'POST') fail(405, '需要 POST')
  const scope = env.BLOG_ORIGIN + ':comment'
  if (pathname === '/api/cap/challenge') {
    return json(await generateChallenge(env.CAP_SECRET, { scope, format: 2,
      protocols: ['sha256-pow', 'instrumentation'], instrumentation: { obfuscationLevel: 2, blockAutomatedBrowsers: true } }))
  }
  const db = env.CAP_DB
  const result = await validateChallenge(env.CAP_SECRET, await readJson(request), {
    scope, tokenTtlMs: 300000,
    async consumeNonce(sig, ttl) {
      return !!await db.prepare('INSERT OR IGNORE INTO cap_entries VALUES (?,?) RETURNING key')
        .bind('n:' + sig, Date.now() + ttl).first()
    }
  })
  if (!result.success) fail(403, '验证失败，请重试')
  const { token, expires, tokenKey } = result
  await db.batch([
    db.prepare('DELETE FROM cap_entries WHERE key IN (SELECT key FROM cap_entries WHERE expires<=? LIMIT 64)').bind(Date.now()),
    db.prepare('INSERT INTO cap_entries VALUES (?,?)').bind('t:' + tokenKey, expires)
  ])
  return json({ success: true, token, expires })
}
