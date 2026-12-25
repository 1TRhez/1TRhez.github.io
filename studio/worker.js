import { auth, logout, requireOwner } from './auth.js'
import { cap } from './cap.js'
import { views } from './views.js'
import { space } from './space.js'
import { history } from './history.js'
import { dashboard } from './dashboard.js'
import { comments } from './comments.js'
import { bounded, fail, HttpError, json } from './http.js'
import { deletePost, drafts, posts, publish, status } from './posts.js'

const publicRoute = path => ['/api/space', '/api/views', '/api/comments', '/api/cap/challenge', '/api/cap/redeem'].includes(path)

async function upload(request, env, origin) {
  const bytes = new Uint8Array(await request.arrayBuffer())
  if (!env.IMAGES && bytes.length > 524288) fail(413, '图片不能超过 512 KiB')
  const type = request.headers.get('Content-Type')
  const four = i => String.fromCharCode(...bytes.subarray(i, i + 4))
  const jpeg = type === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  const webp = type === 'image/webp' && four(0) === 'RIFF' && four(8) === 'WEBP'
  if (!jpeg && !webp) fail(415, '仅接受 JPEG 或 WebP 图片')
  const key = `${crypto.randomUUID()}.${jpeg ? 'jpg' : 'webp'}`
  if (env.IMAGES) {
    await env.IMAGES.put(key, bytes, { httpMetadata: { contentType: type } })
  } else {
    // Reserve most of the D1 space for text. Check and insert atomically.
    const result = await env.DB.prepare(`INSERT INTO images(id,size,data,created_ms)
      SELECT ?1,?2,?3,?4 WHERE (SELECT coalesce(sum(size),0) FROM images) + ?2 <= 104857600`)
      .bind(key, bytes.length, bytes.buffer, Date.now()).run()
    if (!result.meta.changes) fail(507, '图片空间已满（100 MiB），请改用外链或启用 R2')
  }
  return json({ url: `${origin}/media/${key}` })
}
async function media(env, key, method) {
  if (!/^[a-f0-9-]{36}\.(jpg|webp)$/.test(key)) fail(404, '图片不存在')
  let object = env.IMAGES && (method === 'HEAD' ? await env.IMAGES.head(key) : await env.IMAGES.get(key))
  if (!object) {
    const row = await env.DB.prepare(method === 'HEAD' ? 'SELECT size FROM images WHERE id=?' : 'SELECT data FROM images WHERE id=?').bind(key).first()
    if (row) object = { body: row.data && new Uint8Array(row.data), httpEtag: `"${key}"` }
  }
  if (!object) fail(404, '图片不存在')
  return new Response(object.body || null, { headers: {
    'Content-Type': key.endsWith('.jpg') ? 'image/jpeg' : 'image/webp',
    'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", ETag: object.httpEtag
  } })
}
async function route(request, env, url) {
  const { pathname, origin } = url, { method } = request
  const from = request.headers.get('Origin')
  if (publicRoute(pathname)) {
    if (!from || from !== env.BLOG_ORIGIN) fail(403, '来源不允许')
    if (method === 'OPTIONS') return new Response(null, { status: 204 })
    if (pathname === '/api/space') {
      if (method === 'POST' && !isJson(request)) fail(415, '需要 JSON 请求')
      return space(await bounded(request,4096),env)
    }
    if (pathname === '/api/views') {
      if (method === 'POST' && !isJson(request)) fail(415, '需要 JSON 请求')
      return views(await bounded(request, 4096), env)
    }
    if (pathname !== '/api/comments') return cap(await bounded(request, 131072), env, pathname)
    if (method === 'POST' && !isJson(request)) fail(415, '需要 JSON 请求')
    return comments(await bounded(request, 32768), env)
  }
  if (method === 'GET' && pathname === '/auth/status') {
    return json({ ready: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && /^\d+$/.test(env.GITHUB_OWNER_ID)) })
  }
  if (method === 'GET' && pathname.startsWith('/auth/')) return auth(request, env)
  if (!pathname.startsWith('/api/admin/')) fail(404, '接口不存在')
  if ((from || method !== 'GET') && from !== origin) fail(403, '请在后台同源操作')
  const user = await requireOwner(request, env)
  const [, section, param] = pathname.match(/^\/api\/admin\/([a-z]+)(?:\/([^/]+))?$/) || []
  if (section === 'images' && method === 'POST' && !param) return upload(await bounded(request, 5 * 1024 ** 2), env, origin)
  const req = await bounded(request, section === 'comments' ? 32768 : 1024 ** 2)
  // Pages can represent a bodyless DELETE or logout as a zero-byte stream.
  if (req.body && !isJson(req)) {
    const bodyless = method === 'DELETE' || (section === 'logout' && method === 'POST')
    if (!bodyless || (await req.arrayBuffer()).byteLength !== 0) fail(415, '需要 JSON 请求')
  }
  if (section === 'me' && method === 'GET') return json({ login: user.login })
  if (section === 'space' && !param) return space(req,env,true)
  if (section === 'history' && method === 'GET' && !param) return history(req,env)
  if (section === 'dashboard' && method === 'GET' && !param) return dashboard(req,env)
  if (section === 'images' && method === 'GET' && !param) {
    const {results} = await env.DB.prepare('SELECT id,size,created_ms FROM images ORDER BY created_ms DESC').all()
    return json({items:results.map(row => ({url:`${origin}/media/${row.id}`,size:row.size,created:row.created_ms}))})
  }
  if (section === 'logout' && method === 'POST') return logout(env, user.key)
  if (section === 'comments') return comments(req, env)
  if (section === 'drafts') return drafts(req, env, param)
  if (section === 'posts' && (method === 'GET' || (param && method === 'DELETE'))) {
    let slug
    try { slug = param && decodeURIComponent(param) } catch { fail(400, '路径无效') }
    if (method === 'DELETE') return deletePost(req, env, slug)
    return posts(env, slug, Number(url.searchParams.get('offset')))
  }
  if (section === 'publish' && method === 'POST' && !param) return publish(req, env)
  if (section === 'status' && method === 'GET') return status(env, param)
  fail(404, '接口不存在')
}
const isJson = req => /^application\/json(?:;|$)/i.test(req.headers.get('Content-Type'))

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    let response
    try {
      if (url.pathname.startsWith('/media/') && ['HEAD', 'GET'].includes(request.method)) {
        return await media(env, url.pathname.slice(7), request.method)
      }
      if (url.pathname === '/') return Response.redirect(url.origin + '/admin/', 302)
      response = await route(request, env, url)
    } catch (error) {
      const known = error instanceof HttpError
      response = Response.json({ error: known ? error.message : '服务暂不可用，请检查配置或稍后再试' }, { status: known ? error.status : 500 })
    }
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('X-Content-Type-Options', 'nosniff')
    if (publicRoute(url.pathname) && request.headers.get('Origin') === env.BLOG_ORIGIN) {
      response.headers.set('Vary', 'Origin')
      response.headers.set('Access-Control-Allow-Origin', env.BLOG_ORIGIN)
      response.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      response.headers.set('Access-Control-Allow-Headers', 'Content-Type')
    }
    return response
  }
}
