import { fail, json, readJson } from './http.js'
import { countViews } from './dashboard.js'

const windowMs = 30 * 60 * 1000

export function articlePath(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) fail(400, '无效文章路径')
  let path
  try { path = decodeURIComponent(raw).normalize('NFC').replace(/\/index\.html$/, '/') }
  catch { fail(400, '无效文章路径') }
  if (!/^\/\d{4}\/\d{2}\/\d{2}\/[\p{L}\p{N}_-]{1,128}\/$/u.test(path)) fail(400, '无效文章路径')
  return path
}

// A short-lived, per-article key. Neither the address nor a cross-post identifier is stored.
export async function visitorKey(request, env, path) {
  const address = request.headers.get('CF-Connecting-IP')
  if (!address || !env.IP_SECRET) fail(503, '阅读统计暂不可用')
  const encode = text => new TextEncoder().encode(text)
  const key = await crypto.subtle.importKey('raw', encode(env.IP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, encode(`views:${path}:${address}`))
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
}

export async function views(request, env) {
  const db = env.DB
  if (request.method === 'GET') {
    const { results } = await db.prepare('SELECT path,total FROM article_views').all()
    return json({ views: Object.fromEntries(results.map(row => [row.path, row.total])) })
  }
  if (request.method !== 'POST') fail(405, '不支持此操作')
  const path = articlePath((await readJson(request)).path)
  const visitor = await visitorKey(request, env, path)
  // Only register a path after the public site has actually published it.
  if (!await db.prepare('SELECT 1 FROM article_views WHERE path=?').bind(path).first()) {
    const page = await fetch(new URL(path, env.BLOG_ORIGIN), { method: 'HEAD', redirect: 'manual' })
    if (!page.ok || !page.headers.get('Content-Type')?.startsWith('text/html')) fail(404, '文章不存在')
  }
  const now = Date.now(), event = crypto.randomUUID()
  // D1 batch is transactional. Only the request that claimed the window counts.
  const [, , , counts] = await countViews(db, now, visitor, {id: event, path}, [
    db.prepare('DELETE FROM view_windows WHERE expires_ms<=?').bind(now),
    db.prepare('INSERT OR IGNORE INTO view_windows(visitor,event_id,expires_ms) VALUES (?,?,?)').bind(visitor, event, now + windowMs),
    db.prepare(`INSERT INTO article_views(path,total)
      SELECT ?,1 WHERE EXISTS (SELECT 1 FROM view_windows WHERE visitor=? AND event_id=?)
      ON CONFLICT(path) DO UPDATE SET total=total+1`).bind(path, visitor, event),
    db.prepare('SELECT total FROM article_views WHERE path=?').bind(path)
  ])
  return json({ total: counts.results[0].total })
}
