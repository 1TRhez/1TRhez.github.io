import { parse, stringify } from 'yaml'
import { fail, json, readJson } from './http.js'

const slugPattern = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,79}$/u
const shaPattern = /^[0-9a-f]{40}$/
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
const conflict = () => fail(409, '版本发生变化，请重新读取或另存副本')
const validSticky = value => Number.isSafeInteger(value) && value > 0
function text(value, max) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) fail(400, `请检查字段格式及字数（最多 ${max} 字）`)
  return value
}
function labels(values) {
  if (!Array.isArray(values) || values.length > 10) fail(400, '分类和标签各限 10 项')
  return [...new Set(values.map(value => {
    const label = text(value, 40).trim()
    if (!label || reserved.test(label) || /[\\/?#%<>:"|*\x00-\x1f]|\.$/.test(label)) fail(400, '分类或标签包含不支持的字符')
    return label
  }))]
}
function checkSlug(slug) {
  if (!slugPattern.test(slug) || reserved.test(slug)) fail(400, '文章路径无效')
  return slug
}
function draftFields(input) {
  const { id, version, slug, sha, date, sticky } = input
  if (sticky != null && !validSticky(sticky)) fail(400, '置顶权重须为正整数')
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || !Number.isSafeInteger(version) || version < 0) fail(400, '草稿编号或版本无效')
  if (slug) checkSlug(text(slug, 80))
  if (sha && (!slug || !shaPattern.test(text(sha, 40)))) fail(400, '文章版本无效')
  const publishDay = sha ? '' : text(input.publishDay ?? '', 10)
  const series = input.series === undefined ? undefined : text(input.series,60).trim()
  const chapter = input.chapter
  if (chapter != null && !validSticky(chapter)) fail(400, '章节序号须为正整数')
  return { id, version, slug: slug || '', sha: sha || '', date: text(date || '', 40), publishDay,
    title: text(input.title, 150), body: text(input.body, 200000), description: text(input.description, 500),
    tags: labels(input.tags), categories: labels(input.categories), sticky, series, chapter }
}

export async function drafts(request, env, id) {
  const db = env.DB, method = request.method
  if (!id && method === 'GET') {
    const { results } = await db.prepare('SELECT payload FROM drafts ORDER BY updated DESC').all()
    return json({ items: results.map(row => JSON.parse(row.payload)) })
  }
  if (id && method === 'DELETE') {
    const version = Number(new URL(request.url).searchParams.get('version'))
    if (!Number.isSafeInteger(version) || version <= 0) fail(400, '需要版本号')
    const result = await db.prepare('DELETE FROM drafts WHERE id=? AND version=?').bind(id, version).run()
    if (!result.meta.changes) conflict()
    return json({ ok: true })
  }
  if (!id || method !== 'PUT') fail(405, '不支持此操作')
  const data = draftFields(await readJson(request))
  if (data.id !== id) fail(400, '草稿编号不匹配')
  const previous = data.version++
  data.updatedAt = new Date().toISOString()
  const payload = JSON.stringify(data)
  const result = previous === 0
    ? await db.prepare('INSERT OR IGNORE INTO drafts VALUES (?,1,?,?)').bind(id, payload, data.updatedAt).run()
    : await db.prepare('UPDATE drafts SET version=version+1,payload=?,updated=? WHERE id=? AND version=?').bind(payload, data.updatedAt, id, previous).run()
  if (!result.meta.changes) conflict()
  return json(data)
}

async function github(env, path, body, method = body ? 'PUT' : 'GET') {
  if (!env.GITHUB_TOKEN) fail(503, '请先配置 GitHub 仓库凭据')
  const response = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/${path}`, {
    method, redirect: 'manual',
    headers: { 'User-Agent': 'trhez-studio', Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  })
  if (response.status === 409 || (body && response.status === 422)) conflict()
  if (!response.ok) fail(502, `GitHub 返回 ${response.status}，请检查仓库路径、文件及权限`)
  return response.json()
}
const directory = 'contents/blog/source/_posts'
const filePath = slug => `${directory}/${encodeURIComponent(checkSlug(slug))}.md`
const ref = env => `?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`
const list = input => input == null ? [] : Array.isArray(input) ? input : [input]
export function parsePost(source, slug, sha) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source)
  if (!match) fail(422, '无法读取文章头部，未修改原稿')
  const meta = parse(match[1], { maxAliasCount: 10 })
  const { title, date, description = '', tags, categories } = meta
  if (!/^\d{4}-\d\d-\d\d[ T]/.test(date) || !list(categories).every(v => typeof v === 'string')) fail(422, '此文章日期或分类结构需在仓库内编辑')
  const body = source.slice(match[0].length).replace(/^\r?\n/, '')
  const sticky = validSticky(meta.sticky) ? meta.sticky : meta.sticky == null ? null : undefined
  const series = typeof meta.series === 'string' ? meta.series : undefined
  const chapter = validSticky(meta.chapter) ? meta.chapter : undefined
  return { meta, post: { title, date, description, tags: list(tags), categories: list(categories), sticky, body, slug, sha, series, chapter } }
}
async function load(env, slug) {
  const file = await github(env, filePath(slug) + ref(env))
  if (file.type !== 'file' || file.encoding !== 'base64' || !file.content) fail(422, '文件过大或不是普通 Markdown 文件')
  const source = new TextDecoder().decode(Uint8Array.from(atob(file.content), c => c.charCodeAt(0)))
  return parsePost(source, slug, file.sha)
}
export async function posts(env, slug, offset = 0) {
  if (slug) return json((await load(env, slug)).post)
  if (!Number.isSafeInteger(offset) || offset < 0) fail(400, '分页参数无效')
  const files = (await github(env, directory + ref(env))).filter(f => f.type === 'file' && f.name.endsWith('.md'))
  const items = []
  for (let i = offset; i < Math.min(files.length, offset + 20); i += 4) {
    items.push(...await Promise.all(files.slice(i, i + 4).map(async file => {
      const slug = file.name.slice(0, -3)
      try {
        const { post } = await load(env, slug)
        return { slug, title: post.title, date: post.date, sha: post.sha, tags: post.tags, sticky: post.sticky, series: post.series, chapter: post.chapter }
      } catch { return { slug } }
    })))
  }
  return json({ items, next: offset + 20 < files.length ? offset + 20 : null })
}
export async function deletePost(request, env, slug) {
  const { sha, confirm } = await readJson(request)
  if (confirm !== slug || !shaPattern.test(sha)) fail(400, '请确认要删除的文章')
  const { post } = await load(env, slug)
  if (post.sha !== sha) conflict()
  const result = await github(env, filePath(slug), {
    message: `删除文章：${slug}`, branch: env.GITHUB_BRANCH, sha
  }, 'DELETE')
  return json({ commit: result.commit.sha })
}
function encode(source) {
  const bytes = new TextEncoder().encode(source)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}
export function renderPost(meta, data, date) {
  const fields = { ...meta, title: data.title.trim(), date, tags: data.tags, categories: data.categories, description: data.description }
  // Old drafts and clients omit sticky: preserve the repository value unless explicitly cleared.
  if (data.sticky === null) delete fields.sticky
  else if (data.sticky !== undefined) fields.sticky = data.sticky
  if (data.series !== undefined) fields.series = data.series
  if (data.chapter === null || data.series === '') delete fields.chapter
  else if (data.chapter !== undefined) fields.chapter = data.chapter
  // Quote strings (including YAML 1.1 booleans); Hexo expects local wall time for its date field.
  const header = stringify(fields, { defaultStringType: 'QUOTE_DOUBLE', defaultKeyType: 'PLAIN', lineWidth: 0 })
  return `---\n${header}---\n\n${data.body.trimEnd()}\n`
}
export async function publish(request, env) {
  const data = draftFields(await readJson(request))
  if (!data.title.trim() || !data.body.trim()) fail(400, '标题和正文不能为空')
  if (data.version) {
    const row = await env.DB.prepare('SELECT version FROM drafts WHERE id=?').bind(data.id).first()
    if (row?.version !== data.version) conflict()
  }
  const titleSlug = Array.from(data.title.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^[-_]+/, '')).slice(0, 64).join('').replace(/[-_]+$/, '')
  const slug = data.slug || (titleSlug && !reserved.test(titleSlug) ? titleSlug : `post-${data.id.slice(0, 8)}`)
  const meta = {}
  if (data.sha) {
    const old = await load(env, slug)
    if (old.post.sha !== data.sha) conflict()
    Object.assign(meta, old.meta)
  }
  const now = new Date(Date.now() + 28800000).toISOString()
  const day = data.publishDay || now.slice(0, 10)
  const parsed = new Date(day + 'T00:00:00Z')
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== day || day > now.slice(0, 10)) {
    fail(400, '请选择有效的发布日期，不能晚于今天（北京时间）')
  }
  const date = meta.date || `${day} ${now.slice(11, 19)}`
  const result = await github(env, filePath(slug), {
    message: `${data.sha ? '更新' : '发布'}：${data.title.trim()}`, branch: env.GITHUB_BRANCH,
    content: encode(renderPost(meta, data, date)), sha: data.sha || undefined
  })
  return json({ slug, date, sha: result.content.sha, commit: result.commit.sha,
    url: `${env.BLOG_ORIGIN}/${date.slice(0, 10).replaceAll('-', '/')}/${encodeURIComponent(slug)}/` })
}
export async function status(env, commit) {
  if (!shaPattern.test(commit)) fail(400, '提交编号无效')
  const result = await github(env, `actions/workflows/pages.yml/runs?head_sha=${commit}&per_page=1`)
  const run = result.workflow_runs[0]
  const state = !run ? 'waiting' : run.status !== 'completed' ? 'building' : run.conclusion === 'success' ? 'success' : 'failure'
  return json({ state, url: run?.html_url || `https://github.com/${env.GITHUB_REPO}/actions` })
}
export { github, checkSlug }
