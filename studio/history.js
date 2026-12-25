import { github, checkSlug, parsePost } from './posts.js'
import { fail, json } from './http.js'

const path = 'blog/source/_posts'
const commitId = /^[a-f\d]{40}$/

// Called only after requireOwner. Never expose arbitrary repo paths or write to Git.
export async function history(request, env) {
  if (request.method !== 'GET') fail(405, '仅支持查看历史')
  const params = new URL(request.url).searchParams
  const slug = params.has('slug') ? checkSlug(params.get('slug')) : ''
  const page = Number(params.get('page') ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) fail(400, '页码无效')
  if (params.has('ref')) {
    const ref = params.get('ref')
    if (!slug || !commitId.test(ref)) fail(400, '需要文章路径和提交编号')
    const file = await github(env, `contents/${path}/${encodeURIComponent(slug)}.md?ref=${ref}`)
    if (file.type !== 'file' || file.encoding !== 'base64' || !file.content) fail(422, '未能读取此版本的 Markdown')
    const raw = new TextDecoder().decode(Uint8Array.from(atob(file.content), s => s.charCodeAt(0)))
    // The editable copy is detached from both the repository and any existing draft.
    try {
      const { post } = parsePost(raw, slug, '')
      return json({ raw, post })
    } catch {
      // Older formats can still be downloaded without parsing or reserializing them.
      return json({ raw, post: null })
    }
  }
  const query = new URLSearchParams({ sha: env.GITHUB_BRANCH, path: slug ? `${path}/${slug}.md` : path, per_page: '30', page })
  const commits = await github(env, `commits?${query}`)
  if (!Array.isArray(commits)) fail(502, '无法获取文章历史')
  // Studio's deletion commit no longer contains the file; read its first parent.
  // Other clients' deletions can be recovered by browsing a slug's older versions.
  const items = []
  for (const entry of commits) {
    const message = entry.commit?.message?.split('\n')[0] ?? ''
    const deleted = /^删除文章：([\p{L}\p{N}][\p{L}\p{N}_-]{0,79})$/u.exec(message)?.[1]
    if (!slug && !deleted) continue
    const removed = Boolean(deleted && (!slug || slug === deleted))
    const ref = removed ? entry.parents?.[0]?.sha : entry.sha
    if (!commitId.test(ref)) continue
    items.push({ slug: slug || deleted, ref, removed, date: entry.commit.committer?.date, message: message.slice(0, 150) })
  }
  return json({ items, next: commits.length === 30 ? page + 1 : null })
}
