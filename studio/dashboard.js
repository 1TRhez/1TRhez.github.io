import { fail, json } from './http.js'

const dayMs = 86400000
const shanghaiDay = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10)
const questionKey = 'questions:about'
const dailyAvailable = db => db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='daily_views'").first()

// Append to the same atomic batch as article_views, using the exact same winning
// event. An installation without migration 0010 keeps its existing counter.
export async function countViews(db, now, visitor, event, statements) {
  if (!await dailyAvailable(db)) return db.batch(statements)
  const daily = db.prepare(`INSERT INTO daily_views(day,path,total)
    SELECT ?,?,1 WHERE EXISTS (SELECT 1 FROM view_windows WHERE visitor=? AND event_id=?)
    ON CONFLICT(day,path) DO UPDATE SET total=total+1`)
  return db.batch([...statements, daily.bind(shanghaiDay(now), event.path, visitor, event.id)])
}

// No message, IP, user agent or draft content is returned by the polling route.
async function alerts(db, since) {
  if (!/^\d+$/.test(since) || !Number.isSafeInteger(+since)) fail(400, '通知游标无效')
  return db.prepare(`SELECT coalesce(max(id),0) AS latest, count(*) AS unread,
    count(CASE WHEN path=? THEN 1 END) AS questions
    FROM comments WHERE id>? AND recalled=0 AND is_owner=0 AND status<>'spam'`)
    .bind(questionKey, +since).first()
}

async function buildStatus(env) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return null
  const url = new URL(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/pages.yml/runs`)
  url.searchParams.set('branch', env.GITHUB_BRANCH || 'main')
  url.searchParams.set('per_page', '1')
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: {
    'User-Agent': 'trhez-studio', Accept: 'application/vnd.github+json', Authorization: `Bearer ${env.GITHUB_TOKEN}`
  } })
  if (!response.ok) return null
  const run = (await response.json()).workflow_runs?.[0]
  if (!run) return null
  return {
    state: run.status === 'completed' ? run.conclusion : run.status,
    time: run.updated_at,
    url: `https://github.com/${env.GITHUB_REPO}/actions/runs/${run.id}`
  }
}

// Called only after requireOwner in worker.js. All dates are China civil days.
export async function dashboard(request, env) {
  if (request.method !== 'GET') fail(405, '仅支持查询')
  const params = new URL(request.url).searchParams
  const db = env.DB
  if (params.has('alerts')) return json(await alerts(db, params.get('since') ?? '0'))
  if (params.has('build')) return json({ build: await buildStatus(env).catch(() => null) })
  const now = Date.now(), today = shanghaiDay(now), midnight = Date.parse(today + 'T00:00:00+08:00')
  const daily = await dailyAvailable(db)
  const queries = [
    db.prepare(`SELECT coalesce(sum(total),0) AS views,
      (SELECT count(*) FROM drafts) AS drafts,
      (SELECT coalesce(sum(size),0) FROM images) AS bytes FROM article_views`),
    db.prepare(`SELECT count(CASE WHEN path=?1 AND status='pending' THEN 1 END) AS questions,
      count(CASE WHEN path<>?1 AND status='pending' THEN 1 END) AS pending,
      count(CASE WHEN path<>?1 AND created_ms>=?2 THEN 1 END) AS commentsToday,
      coalesce(max(id),0) AS latest FROM comments WHERE recalled=0 AND is_owner=0 AND status<>'spam'`)
      .bind(questionKey, midnight),
    db.prepare('SELECT path,total FROM article_views ORDER BY total DESC,path LIMIT 8'),
    db.prepare(`SELECT id,created_ms AS time,status,path=? AS question,substr(body,1,100) AS preview
      FROM comments WHERE recalled=0 AND is_owner=0 AND status<>'spam' ORDER BY id DESC LIMIT 5`)
      .bind(questionKey)
  ]
  if (daily) queries.push(
    db.prepare('SELECT min(day) AS start FROM daily_views'),
    db.prepare(`SELECT day,sum(total) AS total FROM daily_views WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day`)
      .bind(shanghaiDay(now - 364 * dayMs), today),
    db.prepare(`SELECT path, sum(CASE WHEN day>=?1 THEN total ELSE 0 END) AS recent,
      sum(CASE WHEN day<?1 THEN total ELSE 0 END) AS previous FROM daily_views
      WHERE day BETWEEN ?2 AND ?3 AND path<>'' GROUP BY path HAVING recent>previous
      ORDER BY (recent-previous) DESC,path LIMIT 5`).bind(shanghaiDay(now - 6 * dayMs), shanghaiDay(now - 13 * dayMs), today)
  )
  const [stats, inbox, popular, activity, first, days, rising] = await db.batch(queries)
  return json({
    ...stats.results[0], ...inbox.results[0], today, blog: env.BLOG_ORIGIN,
    storage: env.IMAGES ? 'R2' : 'D1', popular: popular.results, activity: activity.results,
    daily: daily ? { start: first.results[0].start, days: days.results, rising: rising.results } : null
  })
}
