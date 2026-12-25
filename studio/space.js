import { fail, json, readJson } from './http.js'
import { articlePath, visitorKey } from './views.js'

const fields = {
  moment: ['body','mood','weather','tags','link'],
  photo: ['body','title','location','tags','camera','taken'],
  now: ['title','body','study','work','game','music'],
  site: ['title','subtitle','avatar','background','intro','notice','accent','menu','social','effects','holidays'],
  friend: ['title','body','link','avatar'], project: ['title','body','link','cover','tags'],
  change: ['title','body','link']
}
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
function https(value) {
  let url
  try { url = new URL(value) } catch { fail(400,'请填写完整的 HTTPS 地址') }
  if (url.protocol !== 'https:' || url.username || url.password) fail(400,'只支持 HTTPS 地址')
  return url.href
}
function sanitize(kind, data) {
  const out = {}
  for (const name of fields[kind]) {
    let value = data[name] ?? ''
    const limit = ['body','social'].includes(name) ? 2000 : ['avatar','link','cover','background'].includes(name) ? 1024 : 200
    if (typeof value !== 'string' || value.length > limit) fail(400,`${name} 最多 ${limit} 字`)
    value = value.trim()
    if (value && ['avatar','link','cover','background'].includes(name)) value = https(value)
    if (value && name === 'accent' && !/^#[\da-f]{6}$/i.test(value)) fail(400,'请使用六位十六进制颜色')
    if (value && name === 'social') for (const line of value.split('\n')) https(line.slice(line.indexOf(' ')+1))
    out[name] = value
  }
  if (kind === 'moment' || kind === 'photo') {
    const images = data.images ?? []
    if (!Array.isArray(images) || images.length > (kind === 'photo' ? 1 : 9)) fail(400,'图片数量不正确')
    out.images = images.map(src => {
      if (typeof src !== 'string' || src.length > 1024) fail(400,'图片链接无效')
      return https(src)
    })
    if (!images.length && (kind === 'photo' || !(out.body || out.link))) fail(400,'请添加内容或图片')
    if (kind === 'photo' && data.thumb) {
      if (typeof data.thumb !== 'string' || data.thumb.length > 1024) fail(400,'缩略图无效')
      out.thumb = https(data.thumb)
    }
  } else if (kind !== 'site' && !out.title) fail(400,'请填写名称或状态')
  if (['friend','project'].includes(kind) && !out.link) fail(400,'请填写链接')
  return out
}
async function store(request, db) {
  const data = await readJson(request), {kind,version,visible} = data
  if (typeof kind !== 'string' || !Object.hasOwn(fields,kind) || !Number.isSafeInteger(version) || version < 0 || typeof visible !== 'boolean') fail(400,'内容类型、版本或公开状态不正确')
  const now = Date.now(), time = data.publishAt ?? now
  if (!Number.isSafeInteger(time) || time < 0 || time > 4102444800000) fail(400,'发布时间无效')
  const singleton = ['now','site'].includes(kind)
  const id = singleton ? kind : version ? data.id : crypto.randomUUID()
  if (!singleton && (typeof id !== 'string' || !uuid.test(id))) fail(400,'内容编号无效')
  const payload = JSON.stringify(sanitize(kind,data))
  const result = version === 0
    ? await db.prepare('INSERT OR IGNORE INTO space_entries VALUES(?,?,1,?,?,?,?)').bind(id,kind,+visible,time,now,payload).run()
    : await db.prepare(`UPDATE space_entries SET version=version+1,visible=?,publish_ms=?,updated_ms=?,payload=? WHERE id=? AND kind=? AND version=?`).bind(+visible,time,now,payload,id,kind,version).run()
  if (!result.meta.changes) fail(409,'内容已变化，请刷新后重新编辑')
  return json({id, version:version+1})
}
export async function publicMoment(db,id) {
  return uuid.test(id) && await db.prepare("SELECT 1 FROM space_entries WHERE kind='moment' AND id=? AND visible=1 AND publish_ms<=?").bind(id,Date.now()).first()
}
async function like(request,env,params) {
  const write = request.method === 'POST', data = write ? await readJson(request) : {}
  const path = write ? data.path : params.get('path')
  if (typeof path !== 'string') fail(400,'目标无效')
  const id = path.match(/^\/moments\/([a-f0-9-]+)\/$/)?.[1]
  const target = id ? path : articlePath(path)
  const db = env.DB
  if (id && !await publicMoment(db,id)) fail(404,'片刻不可见')
  const visitor = await visitorKey(request,env,'likes:'+target)
  if (write) {
    if (typeof data.liked !== 'boolean') fail(400,'点赞状态无效')
    if (!id && !await db.prepare('SELECT 1 FROM article_views WHERE path=?').bind(target).first()) fail(404,'文章尚未完成阅读登记')
    await db.prepare(data.liked ? 'INSERT OR IGNORE INTO space_likes VALUES(?,?)' : 'DELETE FROM space_likes WHERE target=? AND visitor=?').bind(target,visitor).run()
  }
  const row = await db.prepare('SELECT count(*) AS total,max(visitor=?) AS mine FROM space_likes WHERE target=?').bind(visitor,target).first()
  return json({total:row.total,liked:Boolean(row.mine)})
}
export async function space(request,env,admin=false) {
  const params = new URL(request.url).searchParams, db = env.DB
  if (admin && request.method === 'PUT') return store(request,db)
  if (!admin && params.has('like') && ['GET','POST'].includes(request.method)) return like(request,env,params)
  if (request.method !== 'GET') fail(405,'不支持此操作')
  const kind = params.get('kind'), offset = Number(params.get('offset') || 0)
  if (!Object.hasOwn(fields,kind) || !Number.isSafeInteger(offset) || offset < 0) fail(400,'无效的列表')
  const id = params.get('id')
  const limit = params.has('latest') ? 1 : 24
  const {results} = await db.prepare(`SELECT * FROM space_entries WHERE kind=? AND (?=1 OR (visible=1 AND publish_ms<=?)) AND (? IS NULL OR id=?) ORDER BY publish_ms DESC,id LIMIT ? OFFSET ?`)
    .bind(kind,+admin,Date.now(),id,id,limit+1,offset).all()
  return json({items:results.slice(0,limit).map(row => ({...JSON.parse(row.payload),id:row.id,kind,publishAt:row.publish_ms,updated:row.updated_ms,
    ...(admin ? {visible:Boolean(row.visible),version:row.version} : {})})),next:results.length>limit ? offset+limit : null})
}
