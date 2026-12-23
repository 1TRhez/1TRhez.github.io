export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
export function fail(status, message) { throw new HttpError(status, message) }
export function json(value, headers) { return Response.json(value, { headers }) }

// Bound chunked requests as well as requests with a Content-Length.
export async function bounded(request, limit) {
  if (!request.body) return request
  if (Number(request.headers.get('Content-Length')) > limit) fail(413, '请求内容过大')
  const reader = request.body.getReader(), chunks = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > limit) {
      await reader.cancel()
      fail(413, '请求内容过大')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  // Preserve Cloudflare's request.cf geolocation when replacing the body.
  return new Request(request, { body: bytes, cf: request.cf })
}

export async function readJson(request) {
  const data = await request.json().catch(() => null)
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, '请求格式错误')
  return data
}
