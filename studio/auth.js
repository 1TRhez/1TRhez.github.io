import { fail, json } from './http.js'

const cookie = (key, value, age) => `__Host-${key}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${age}`
const readCookie = (request, key) => (request.headers.get('Cookie') || '').split(/;\s*/)
  .find(item => item.startsWith(`__Host-${key}=`))?.split('=')[1]
const base64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)))
const digest = async text => base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
const week = 7 * 86400

export async function auth(request, env) {
  const { pathname, origin, searchParams } = new URL(request.url)
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !/^\d+$/.test(env.GITHUB_OWNER_ID)) fail(503, '请先配置 GitHub 登录与站主 ID')
  const redirect_uri = origin + '/auth/callback'
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
  if (pathname === '/auth/login') {
    const state = random(), verifier = random()
    const query = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri, state,
      code_challenge: await digest(verifier), code_challenge_method: 'S256' })
    headers.set('Location', `https://github.com/login/oauth/authorize?${query}`)
    headers.append('Set-Cookie', cookie('oauth', `${state}.${verifier}`, 600))
  } else if (pathname === '/auth/callback') {
    const [state, code_verifier] = (readCookie(request, 'oauth') || '').split('.')
    const code = searchParams.get('code')
    if (!code || !code_verifier || !state || state !== searchParams.get('state')) fail(403, '登录已失效，请重新登录')
    const apiHeaders = { Accept: 'application/json', 'User-Agent': 'trhez-studio' }
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST', headers: apiHeaders, redirect: 'manual',
      body: new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, code_verifier, redirect_uri })
    })
    const token = response.ok && (await response.json()).access_token
    if (!token) fail(403, 'GitHub 授权失败，请重新登录')
    const user = await fetch('https://api.github.com/user', { redirect: 'manual', headers: { ...apiHeaders, Authorization: `Bearer ${token}` } })
    if (!user.ok) fail(502, '无法确认 GitHub 身份')
    const { id, login } = await user.json()
    if (String(id) !== env.GITHUB_OWNER_ID) fail(403, '只有站主可以登录')
    const session = random(), now = Date.now()
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now),
      env.DB.prepare('INSERT INTO sessions VALUES (?,?,?,?)').bind(await digest(session), String(id), login, now + week * 1000)
    ])
    headers.append('Set-Cookie', cookie('oauth', '', 0))
    headers.append('Set-Cookie', cookie('session', session, week))
    headers.set('Location', '/admin/')
  } else fail(404, '页面不存在')
  return new Response(null, { status: 302, headers })
}

export async function requireOwner(request, env) {
  const session = readCookie(request, 'session')
  if (!session || !env.GITHUB_OWNER_ID) fail(401, '请先登录')
  const key = await digest(session)
  const row = await env.DB.prepare('SELECT login FROM sessions WHERE digest=? AND owner=? AND expires>?')
    .bind(key, env.GITHUB_OWNER_ID, Date.now()).first()
  if (!row) fail(401, '登录已过期，请重新登录')
  return { key, login: row.login }
}

export async function logout(env, key) {
  await env.DB.prepare('DELETE FROM sessions WHERE digest=?').bind(key).run()
  return json({ ok: true }, { 'Set-Cookie': cookie('session', '', 0) })
}
