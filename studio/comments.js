import { publicMoment } from './space.js'
const error = (message, status = 400) => Response.json({ error: message }, { status })
const statuses = new Set(['approved', 'pending', 'spam'])
// pagePath always starts with '/': even pre-existing comments on the virtual
// URL cannot be mistaken for anonymous questions or exposed on the wall.
const questionKey = 'questions:about'
const questionPath = '/about/questions/'

function pagePath(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.length > 2048) return null
  let path
  try {
    path = decodeURIComponent(raw).normalize('NFC')
  } catch {
    return null
  }
  if (/[\\?#%\x00-\x1f\x7f]|\/\/|\/(?:\.|\.\.)(?:\/|$)/.test(path)) return null
  return path.replace(/\/index\.html$/, '/').replace(/\/?$/, '/')
}

function clean(value) {
  return typeof value === 'string' ? value.trim().replace(/\r\n?/g, '\n') : ''
}

// New records store only the region in `location`. Older records may still start
// with a masked IP prefix ("203.0.113.* · 上海"). Normalize the public value to
// the region and keep the old prefix only for the admin view (as legacyIp).
const legacyLocation = /^(\d{1,3}(?:\.\d{1,3}){2}\.\*|[0-9a-f:]+:\*)(?:\s+·\s+(.*))?$/i

function regionOnly(value) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  const legacy = text.match(legacyLocation)
  return legacy ? (legacy[2] || '').trim() : text
}

function legacyMask(value) {
  if (typeof value !== 'string') return ''
  const legacy = value.trim().match(legacyLocation)
  return legacy ? legacy[1] : ''
}

function ipv4(address) {
  const parts = address.split('.')
  if (parts.length !== 4 || parts.some(p => !/^\d{1,3}$/.test(p) || +p > 255)) return null
  return parts.map(Number)
}

// Canonicalize compressed IPv6 before hashing, including IPv4-mapped addresses.
function source(address) {
  if (!address) return null
  if (!address.includes(':')) {
    const bytes = ipv4(address)
    return bytes && { key: bytes.join('.') }
  }
  if (address.includes('.')) {
    const start = address.lastIndexOf(':') + 1
    const bytes = ipv4(address.slice(start))
    if (!bytes) return null
    address = address.slice(0, start) + (bytes[0] * 256 + bytes[1]).toString(16) + ':' +
      (bytes[2] * 256 + bytes[3]).toString(16)
  }
  const halves = address.split('::')
  if (halves.length > 2) return null
  const [left, right = []] = halves.map(half => half ? half.split(':') : [])
  const zeros = 8 - left.length - right.length
  if (halves.length === 2 ? zeros < 1 : zeros !== 0) return null
  const groups = [...left, ...Array(zeros).fill('0'), ...right]
  if (groups.some(g => !/^[\da-f]{1,4}$/i.test(g))) return null
  const words = groups.map(g => parseInt(g, 16))
  if (words.slice(0, 5).every(w => w === 0) && words[5] === 65535) {
    return source([words[6] >> 8, words[6] & 255, words[7] >> 8, words[7] & 255].join('.'))
  }
  const parts = words.map(w => w.toString(16))
  return { key: parts.join(':') }
}

// Reduce a browser User-Agent to short labels such as "Chrome155" and "Windows 10".
// Only these normalized labels are stored, never the raw User-Agent string.
function describeUserAgent(value) {
  const ua = typeof value === 'string' ? value.slice(0, 1024) : ''
  if (!ua.trim()) return { browser: '', device: '' }
  const major = version => version ? version.replace('_', '.').split('.')[0] : ''
  let browser = '其他浏览器'
  const browsers = [
    [/MicroMessenger\/(\d+(?:\.\d+)?)/i, '微信'],
    [/MQQBrowser\/(\d+)/i, 'QQ浏览器'],
    [/\bQQ\/(\d+)/i, 'QQ'],
    [/Weibo/i, '微博'],
    [/AlipayClient/i, '支付宝'],
    [/DingTalk/i, '钉钉'],
    [/\bEdg(?:e|A|iOS)?\/(\d+)/i, 'Edge'],
    [/OPR\/(\d+)/i, 'Opera'],
    [/OPiOS\/(\d+)/i, 'Opera'],
    [/FxiOS\/(\d+)/i, 'Firefox'],
    [/Firefox\/(\d+)/i, 'Firefox'],
    [/UCBrowser\/(\d+)/i, 'UC浏览器'],
    [/Quark\/(\d+)/i, '夸克'],
    [/SamsungBrowser\/(\d+)/i, '三星浏览器'],
    [/Vivaldi\/(\d+)/i, 'Vivaldi'],
    [/YaBrowser\/(\d+)/i, 'Yandex'],
    [/HuaweiBrowser\/(\d+)/i, '华为浏览器'],
    [/MiuiBrowser\/(\d+)/i, '小米浏览器'],
    [/VivoBrowser\/(\d+)/i, 'vivo浏览器'],
    [/HeyTapBrowser\/(\d+)/i, 'OPPO浏览器'],
    [/SogouMobileBrowser\/(\d+)/i, '搜狗浏览器'],
    [/DuckDuckGo\/(\d+)/i, 'DuckDuckGo'],
    [/baiduboxapp/i, '百度'],
    [/CriOS\/(\d+)/i, 'Chrome'],
    [/Chrome\/(\d+)/i, 'Chrome'],
    [/Version\/(\d+(?:\.\d+)?).*Safari\//i, 'Safari'],
    [/Safari\//i, 'Safari']
  ]
  for (const [pattern, label] of browsers) {
    const match = ua.match(pattern)
    if (match) {
      browser = label + major(match[1] || '')
      break
    }
  }
  let device = '其他设备'
  const windowsPhone = /Windows Phone(?: OS)? ([\d.]+)/i.exec(ua)
  const apple = /(iPad|iPhone|iPod).*? OS ([\d_]+)/.exec(ua)
  const harmony = /(?:Open)?HarmonyOS(?:\s+([\d.]+))?/i.exec(ua)
  const android = /Android(?:\s+([\d.]+))?/i.exec(ua)
  const windows = /Windows NT ([\d.]+)/.exec(ua)
  const mac = /Mac OS X ([\d_]+)/.exec(ua)
  if (windowsPhone) device = 'Windows Phone'
  else if (harmony) device = 'HarmonyOS' + (harmony[1] ? ' ' + major(harmony[1]) : '')
  else if (apple) {
    const version = major(apple[2])
    device = (apple[1] === 'iPad' ? 'iPadOS' : 'iOS') + (version ? ' ' + version : '')
  } else if (android) device = 'Android' + (android[1] ? ' ' + major(android[1]) : '')
  else if (windows) device = { '10.0': 'Windows 10', '6.3': 'Windows 8.1', '6.2': 'Windows 8', '6.1': 'Windows 7', '6.0': 'Windows Vista', '5.1': 'Windows XP' }[windows[1]] || 'Windows'
  else if (/CrOS/.test(ua)) device = 'ChromeOS'
  else if (mac) device = 'macOS' + (major(mac[1]) ? ' ' + major(mac[1]) : '')
  else if (/Linux/.test(ua)) device = 'Linux'
  return { browser, device }
}

async function fingerprint(secret, address) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(address))
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
}

import { capReady, consumeCap } from './cap.js'
async function verify(env, token) {
  if (token.startsWith('cap:')) return consumeCap(env, token.slice(4))
  if (!env.TURNSTILE_SECRET || !env.TURNSTILE_SITE_KEY) return false
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token }),
    signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) throw new Error('Turnstile unavailable')
  const result = await response.json()
  return result.success === true && result.action === 'comment' &&
    result.hostname === new URL(env.BLOG_ORIGIN).hostname
}

// Reserved private record, outside the public space kinds and UUID namespace.
async function reviewWebsite(db) {
  const row = await db.prepare("SELECT payload FROM space_entries WHERE kind='settings' AND id=?").bind('settings:reviewWebsite').first()
  return row?.payload === 'true'
}

function profileUrl(raw) {
  if (raw == null || raw === '') return ''
  if (typeof raw !== 'string' || raw.length > 1024) return null
  const value = raw.trim()
  if (!value) return ''
  if (/[\s\\\x00-\x1f\x7f]/.test(value)) return null
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value)
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port || url.href.length > 1024 ||
        !/\.[a-z][a-z0-9-]+$/i.test(url.hostname) || /\.(?:local|localhost|internal|lan|home|arpa)$/i.test(url.hostname)) return null
    return url.href
  } catch { return null }
}

async function submit(request, env, data) {
  const path = pagePath(data.path)
  const question = path === questionPath
  if (question !== (data.question === true) || (question && data.parentId != null)) return error('无效的提问请求')
  const name = question ? '匿名' : clean(data.name)
  const body = clean(data.body)
  if (!path) return error('无效的文章地址')
  if (!name || name.length > 24 || /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)) {
    return error('请输入 1–24 个字符的单行昵称')
  }
  if (!body || body.length > 2000) return error('请输入 1–2000 个字符的留言')
  const text = `${name}\n${body}`.normalize('NFKC')
  const links = text.match(/(?:https?:\/\/)?(?:[\da-z-]+\.)+[a-z]{2,}\b|https?:\/\/|www\./gi) || []
  const website = question || path === '/friends/' ? '' : profileUrl(data.website)
  if (website === null) return error('请填写有效的公开网站或头像链接，例如 https://example.com')
  if (links.length + Number(Boolean(website)) > 2) return error('每条留言最多包含两个链接')
  const suspicious = links.length || /<\/?[a-z!]|加微|代刷|博彩|返利|刷单|兼职赚钱/i.test(text) ||
    /站主|站长|站長|博主|管理员|admin|1tr|trhez|(?:^|[^a-z0-9])tr(?:$|[^a-z0-9])/i.test(name.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, ''))
  const parent = data.parentId ?? null
  if (parent !== null && (!Number.isSafeInteger(parent) || parent <= 0)) return error('回复编号无效')
  const ip = source(request.headers.get('CF-Connecting-IP'))
  if (!ip || (!capReady(env) && !(env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY)) || !env.BLOG_ORIGIN ||
      !(env.IP_SECRET?.length >= 32)) return error('留言服务暂不可用', 503)
  if (typeof data.token !== 'string' || !data.token || data.token.length > 2048 ||
      !await verify(env, data.token)) return error('验证未通过，请重新验证', 403)

  const region = request.cf?.region || request.cf?.country
  const location = !question && typeof region === 'string' ? region.trim() : ''
  const userAgent = describeUserAgent(question ? '' : request.headers.get('User-Agent'))
  const hash = await fingerprint(env.IP_SECRET, ip.key)
  const recall = !question && validKey(data.recallKey) ? await fingerprint(env.IP_SECRET, 'recall:' + path + ':' + data.recallKey) : null
  const now = Date.now()
  // One write statement so simultaneous requests cannot both pass the check.
  const status = question || suspicious || path === '/friends/' || body.startsWith('【勘误】') ||
    (website && await reviewWebsite(env.DB)) ? 'pending' : 'approved'
  const row = await env.DB.prepare(`
    INSERT INTO comments (path, name, body, created_ms, location, ip_hash, status, parent_id, recall_hash, ip, browser, device, website)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13
    WHERE NOT EXISTS (SELECT 1 FROM comments WHERE ip_hash = ?6 AND created_ms > ?4 - 30000)
      AND (?8 IS NULL OR EXISTS (SELECT 1 FROM comments WHERE id=?8 AND path=?1 AND status='approved'))
      AND (SELECT count(*) FROM comments WHERE ip_hash = ?6 AND created_ms > ?4 - 3600000) < 10
    RETURNING id
  `).bind(question ? questionKey : path, name, body, now, location, hash, status, parent, recall,
    question ? '' : ip.key, userAgent.browser, userAgent.device, website).first()
  if (!row && parent && !await env.DB.prepare("SELECT id FROM comments WHERE id=? AND path=? AND status='approved'").bind(parent, path).first()) return error('原留言已不可见，请取消回复后重试', 409)
  if (!row) return error('留言过于频繁，每 30 秒限一条，每小时最多 10 条', 429)
  return Response.json(recall ? { status, id: row.id, expiresAt: now + 120000 } : { status }, { status: 201 })
}

const validKey = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
async function recallComment(env, data) {
  const path = pagePath(data.path)
  if (!path || !validKey(data.recallKey) || !Number.isSafeInteger(data.id) || data.id <= 0 || !(env.IP_SECRET?.length >= 32)) return error('撤回凭证无效', 400)
  const hash = await fingerprint(env.IP_SECRET, 'recall:' + path + ':' + data.recallKey)
  // Keep only a hidden rate-limit record so withdrawing cannot reset the cooldown.
  const row = await env.DB.prepare(`UPDATE comments SET recalled=1, status='spam', name='', body='', location='', reply='', parent_id=NULL, ip='', browser='', device='', website=''
    WHERE id=?1 AND path=?2 AND recall_hash=?3 AND created_ms>?4 AND is_owner=0 AND recalled=0
      AND status IN ('approved','pending') AND id=(SELECT max(id) FROM comments WHERE recall_hash=?3 AND path=?2)
    RETURNING id`).bind(data.id, path, hash, Date.now() - 120000).first()
  if (row) {
    try { await env.DB.prepare('DELETE FROM comment_reactions WHERE comment_id = ?').bind(row.id).all() } catch {}
  }
  return row ? Response.json({ ok: true }) : error('只能撤回两分钟内自己最新的留言', 409)
}

function positiveId(value) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(+value)
}

async function reactionCounts(env, commentId) {
  const row = await env.DB.prepare(`SELECT
    coalesce(sum(CASE WHEN value = 1 THEN 1 ELSE 0 END), 0) AS likes,
    coalesce(sum(CASE WHEN value = -1 THEN 1 ELSE 0 END), 0) AS dislikes
    FROM comment_reactions WHERE comment_id = ?1`).bind(commentId).first()
  return { likes: Number(row?.likes) || 0, dislikes: Number(row?.dislikes) || 0 }
}

// Anonymous thumbs up/down: no token. Every IP keeps at most one vote (like OR
// dislike) per visible ordinary comment, and can cancel it or switch sides.
async function react(request, env, data) {
  const path = pagePath(data.path)
  if (!path || path === questionPath) return error('无效的点赞请求')
  if (data.value !== 1 && data.value !== -1 && data.value !== 0) return error('请选择点赞、点踩或取消')
  if (!Number.isSafeInteger(data.id) || data.id <= 0) return error('留言编号无效')
  const ip = source(request.headers.get('CF-Connecting-IP'))
  if (!ip || !(env.IP_SECRET?.length >= 32)) return error('留言服务暂不可用', 503)
  const target = await env.DB.prepare(
    "SELECT id, path FROM comments WHERE id = ?1 AND status = 'approved' AND recalled = 0 AND path <> ?2"
  ).bind(data.id, questionKey).first()
  if (!target || target.path !== path) return error('留言不存在或不可见', 404)
  const viewer = await fingerprint(env.IP_SECRET, 'reaction:' + ip.key)
  if (data.value === 0) {
    await env.DB.prepare('DELETE FROM comment_reactions WHERE comment_id = ?1 AND ip_hash = ?2')
      .bind(data.id, viewer).all()
    const counts = await reactionCounts(env, data.id)
    return Response.json({ ok: true, reaction: 0, ...counts })
  }
  const inserted = await env.DB.prepare(`INSERT INTO comment_reactions (comment_id, ip_hash, value, created_ms)
    VALUES (?1, ?2, ?3, ?4) ON CONFLICT(comment_id, ip_hash) DO NOTHING RETURNING value`)
    .bind(data.id, viewer, data.value, Date.now()).first()
  if (inserted) {
    const counts = await reactionCounts(env, data.id)
    return Response.json({ ok: true, reaction: inserted.value, ...counts }, { status: 201 })
  }
  const existing = await env.DB.prepare('SELECT value FROM comment_reactions WHERE comment_id = ?1 AND ip_hash = ?2')
    .bind(data.id, viewer).first()
  if (!existing) return error('操作失败，请稍后重试', 503)
  if (existing.value === data.value) {
    const counts = await reactionCounts(env, data.id)
    return Response.json({ ok: true, reaction: existing.value, ...counts })
  }
  // Switching sides replaces the existing row, so one IP never holds two votes.
  const changed = await env.DB.prepare('UPDATE comment_reactions SET value = ?3, created_ms = ?4 WHERE comment_id = ?1 AND ip_hash = ?2 RETURNING value')
    .bind(data.id, viewer, data.value, Date.now()).first()
  if (!changed) return error('操作失败，请稍后重试', 503)
  const counts = await reactionCounts(env, data.id)
  return Response.json({ ok: true, reaction: changed.value, ...counts })
}

async function list(env, params, admin, request) {
  const before = params.get('before')
  const status = admin ? params.get('status') : 'approved'
  const path = pagePath(params.get('path'))
  const filter = admin ? params.get('questions') : null
  const wall = !admin && path === questionPath
  if ((!statuses.has(status) && !(filter === '1' && status === null)) ||
      ![null, '0', '1'].includes(filter) || (!admin && !path) || (before !== null && !positiveId(before))) {
    return error('无效的查询条件')
  }
  const conditions = ['c.recalled=0', 'c.id < ?']
  const args = [before === null ? Number.MAX_SAFE_INTEGER : +before]
  if (status) {
    conditions.push('c.status = ?')
    args.push(status)
  }
  if (!admin || filter !== null) {
    conditions.push(filter === '0' ? 'c.path <> ?' : 'c.path = ?')
    args.push(admin || wall ? questionKey : path)
  }
  if (wall) conditions.push("trim(c.reply) <> ''")
  if (!admin && path === '/friends/') conditions.push('0=1')
  const { results } = await env.DB.prepare(`
    SELECT c.id, c.path, c.name, c.body, c.created_ms, c.location, c.ip, c.browser, c.device, c.reply, c.is_owner,
      c.status, c.website, c.parent_id, p.name AS parent_name, substr(p.body,1,60) AS excerpt
    FROM comments c LEFT JOIN comments p ON p.id=c.parent_id AND p.path=c.path AND p.status='approved'
    WHERE ${conditions.join(' AND ')} ORDER BY c.id DESC LIMIT 30
  `).bind(...args).all()
  const items = results.map(({ created_ms, is_owner, parent_id, parent_name, excerpt, location, ip, browser, device, status, website, ...item }) => item.path === questionKey ? {
    id: item.id, question: true, path: questionPath, body: item.body, reply: item.reply,
    ...(admin ? { status, createdAt: new Date(created_ms).toISOString() } : {
      askedOn: new Date(created_ms).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
    })
  } : ({
    ...(parent_id ? { parentId: parent_id, parentName: parent_name, excerpt } : {}),
    ...item,
    ...(website && !is_owner ? { website } : {}),
    location: regionOnly(location),
    browser: typeof browser === 'string' ? browser : '',
    device: typeof device === 'string' ? device : '',
    ...(admin ? { ip: typeof ip === 'string' ? ip : '', legacyIp: legacyMask(location) } : {}),
    ...(is_owner ? { owner: true } : {}),
    createdAt: new Date(created_ms).toISOString()
  }))
  if (!admin && !wall && items.length) {
    const ids = items.map(item => item.id)
    const totals = (await env.DB.prepare(`SELECT comment_id,
      coalesce(sum(CASE WHEN value = 1 THEN 1 ELSE 0 END), 0) AS likes,
      coalesce(sum(CASE WHEN value = -1 THEN 1 ELSE 0 END), 0) AS dislikes
      FROM comment_reactions WHERE comment_id IN (${ids.map((_, i) => '?' + (i + 1)).join(',')})
      GROUP BY comment_id`).bind(...ids).all()).results
    const counts = new Map(totals.map(row => [row.comment_id, { likes: Number(row.likes) || 0, dislikes: Number(row.dislikes) || 0 }]))
    const viewer = source(request?.headers.get('CF-Connecting-IP'))
    let votes = new Map()
    if (viewer && env.IP_SECRET?.length >= 32) {
      const hash = await fingerprint(env.IP_SECRET, 'reaction:' + viewer.key)
      const rows = (await env.DB.prepare(`SELECT comment_id, value FROM comment_reactions
        WHERE ip_hash = ?1 AND comment_id IN (${ids.map((_, i) => '?' + (i + 2)).join(',')})`)
        .bind(hash, ...ids).all()).results
      votes = new Map(rows.map(row => [row.comment_id, row.value]))
    }
    for (const item of items) {
      const count = counts.get(item.id) || { likes: 0, dislikes: 0 }
      item.likes = count.likes
      item.dislikes = count.dislikes
      item.reaction = votes.get(item.id) === 1 || votes.get(item.id) === -1 ? votes.get(item.id) : 0
    }
  }
  const ready = env.TURNSTILE_SECRET && env.IP_SECRET?.length >= 32 && env.BLOG_ORIGIN
  if (admin) return Response.json({ items, ...(filter === '0' ? { reviewWebsite: await reviewWebsite(env.DB) } : {}) })
  return Response.json({ items, ...(wall ? { questions: true } : {}), siteKey: ready && env.TURNSTILE_SITE_KEY || '',
    cap: Boolean(capReady(env) && env.IP_SECRET?.length >= 32 && env.BLOG_ORIGIN) })
}

// The outer router authenticates every /api/admin/* request before dispatch.
export async function comments(request, env) {
  const { pathname, searchParams } = new URL(request.url)
  const admin = pathname === '/api/admin/comments'
  const item = pathname.match(/^\/api\/admin\/comments\/(\d+)$/)
  const { method } = request
  try {
    if (pathname === '/api/admin/comments/settings' && method === 'PATCH') {
      const data = await request.json().catch(() => null)
      if (typeof data?.reviewWebsite !== 'boolean') return error('请选择是否审核网站链接')
      const row = await env.DB.prepare(`INSERT INTO space_entries(id,kind,version,visible,publish_ms,updated_ms,payload)
        VALUES ('settings:reviewWebsite','settings',1,0,0,?,?) ON CONFLICT(id) DO UPDATE SET
        version=version+1,updated_ms=excluded.updated_ms,payload=excluded.payload WHERE kind='settings' RETURNING payload`)
        .bind(Date.now(), String(data.reviewWebsite)).first()
      return Response.json({ reviewWebsite: row.payload === 'true' })
    }
    if (method === 'GET' && (admin || pathname === '/api/comments')) {
      const path = pagePath(searchParams.get('path'))
      if (!admin && path?.startsWith('/moments/') && !await publicMoment(env.DB,path.slice(9,-1))) return error('片刻不可见',404)
      return await list(env, searchParams, admin, request)
    }
    if (item && !positiveId(item[1])) return error('无效的留言编号')
    if (item && method === 'DELETE') {
      const row = await env.DB.prepare('DELETE FROM comments WHERE id = ? RETURNING id').bind(+item[1]).first()
      if (!row) return error('留言不存在', 404)
      try { await env.DB.prepare('DELETE FROM comment_reactions WHERE comment_id = ?').bind(+item[1]).all() } catch {}
      return Response.json(row)
    }
    if (!(method === 'POST' && (admin || pathname === '/api/comments')) && !(item && method === 'PATCH')) {
      return error('不支持的留言操作', 405)
    }
    const data = await request.json().catch(() => null)
    if (!data || typeof data !== 'object' || Array.isArray(data)) return error('无效的请求数据')
    if (admin) {
      const path = pagePath(data.path), body = clean(data.body)
      if (!path || path === questionPath || !body || body.length > 2000) return error('请检查文章地址和留言内容（1 至 2000 字）')
      const row = await env.DB.prepare(`INSERT INTO comments(path,name,body,created_ms,location,ip_hash,status,is_owner)
        VALUES (?, '1TRhez', ?, ?, '', '', 'approved', 1) RETURNING id`).bind(path, body, Date.now()).first()
      return Response.json(row, { status: 201 })
    }
    if (!item && data.action === 'recall') return await recallComment(env, data)
    const target = pagePath(data.path)
    if (!item && target?.startsWith('/moments/') && !await publicMoment(env.DB,target.slice(9,-1))) return error('片刻不可见',404)
    if (!item && data.action === 'react') return await react(request, env, data)
    if (!item) return await submit(request, env, data)
    const fields = Object.keys(data)
    const field = fields[0]
    if (fields.length !== 1 || !['status', 'reply'].includes(field)) return error('请选择一项操作')
    if (field === 'status' && !statuses.has(data.status)) return error('无效的审核状态')
    if (field === 'reply' && (typeof data.reply !== 'string' || clean(data.reply).length > 2000)) {
      return error('回复不能超过 2000 个字符')
    }
    // Publish the question and its answer atomically. Removing an answer hides it.
    const update = field === 'reply'
      ? `reply = ?1, status = CASE WHEN path <> ?2 THEN status WHEN ?1 = '' THEN 'pending' ELSE 'approved' END`
      : `status = CASE WHEN ?1 = 'approved' AND (path = '/friends/' OR (path = ?2 AND trim(reply) = '')) THEN status ELSE ?1 END`
    const row = await env.DB.prepare(`UPDATE comments SET ${update} WHERE id = ?3 AND recalled=0 RETURNING id, status`)
      .bind(clean(data[field]), questionKey, +item[1]).first()
    if (!row) return error('留言不存在', 404)
    if (field === 'status' && data.status !== row.status) return error('请先回答问题', 409)
    return Response.json({ id: row.id })
  } catch {
    return error('留言服务暂不可用，请稍后再试', 503)
  }
}
