import { fail, json, readJson } from './http.js'

// Only library metadata is mutable. /media/ objects are public, immutable and
// may be referenced outside Studio, including by drafts and article history.
const source = `FROM images AS i LEFT JOIN space_entries AS e
  ON e.id='library:' || i.id AND e.kind='library'`
const removed = `coalesce(json_extract(e.payload,'$.removed'),0)`
const pageSize = 24

async function list(url, db) {
  const offset = Number(url.searchParams.get('offset') || 0)
  const q = (url.searchParams.get('q') || '').trim()
  if (!Number.isSafeInteger(offset) || offset < 0 || q.length > 120) fail(400,'图片查询条件无效')
  const trash = url.searchParams.get('removed') === '1'
  const legacy = url.pathname === '/api/admin/images'
  const [summary, page] = await db.batch([
    db.prepare(`SELECT count(*) AS total, coalesce(sum(i.size),0) AS bytes,
      coalesce(sum(${removed}),0) AS removedCount ${source}`),
    db.prepare(`SELECT i.id,i.size,i.created_ms,e.version,e.payload ${source}
      WHERE ${removed}=?1 AND (?2='' OR instr(lower(i.id),lower(?2))
        OR instr(lower(json_extract(e.payload,'$.name')),lower(?2))
        OR instr(lower(json_extract(e.payload,'$.note')),lower(?2)))
      ORDER BY i.created_ms DESC,i.id LIMIT ?3 OFFSET ?4`)
      .bind(+trash,q,legacy ? -1 : pageSize+1,offset)
  ])
  const {total,bytes,removedCount} = summary.results[0]
  const next = !legacy && page.results.length > pageSize ? offset+pageSize : null
  if (next) page.results.pop()
  const items = page.results.map(row => {
    const meta = row.payload ? JSON.parse(row.payload) : {}
    const image = {url:`${url.origin}/media/${row.id}`, size:row.size, created:row.created_ms}
    if (legacy) return image
    return {...image, id:row.id, version:row.version || 0, name:meta.name || '', note:meta.note || '', removed:trash}
  })
  if (legacy) return json({items})
  return json({items,bytes,count:total-removedCount,removedCount,next,previous:Math.max(0,offset-pageSize)})
}

export async function library(request, env) {
  const db = env.DB
  if (request.method === 'GET') return list(new URL(request.url),db)
  if (request.method !== 'PUT') fail(405,'图片库不支持此操作')
  const {id,version,name,note,removed} = await readJson(request)
  if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(jpg|webp)$/.test(id)) fail(400,'图片编号无效')
  if (!Number.isSafeInteger(version) || version < 0 || typeof removed !== 'boolean') fail(400,'图片版本或状态无效')
  if (typeof name !== 'string' || name.length > 100 || typeof note !== 'string' || note.length > 500) fail(400,'名称最多 100 字，备注最多 500 字')
  const payload = JSON.stringify({name:name.trim(),note:note.trim(),removed})
  const now = Date.now()
  const result = version === 0
    ? await db.prepare(`INSERT OR IGNORE INTO space_entries (id,kind,version,visible,publish_ms,updated_ms,payload)
        SELECT 'library:' || id,'library',1,0,?1,?1,?2 FROM images WHERE id=?3`).bind(now,payload,id).run()
    : await db.prepare(`UPDATE space_entries SET version=version+1,updated_ms=?,payload=?
        WHERE id=? AND kind='library' AND version=?`).bind(now,payload,'library:'+id,version).run()
  if (!result.meta.changes) {
    if (!await db.prepare('SELECT 1 FROM images WHERE id=?').bind(id).first()) fail(404,'图片不存在')
    fail(409,'图片信息已变化，请刷新后重新编辑')
  }
  return json({id,version:version+1})
}
