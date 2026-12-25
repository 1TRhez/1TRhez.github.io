import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {JSDOM} from 'jsdom'
import {library} from '../studio/library.js'
import {showLibrary} from '../studio/public/admin/library.js'
import worker from '../studio/worker.js'

const origin='https://studio.example.org'
const key=()=>crypto.randomUUID()+'.webp'

test('Library metadata stays private, versioned and reversible without breaking media URLs',async t=>{
  const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {}',d1Databases:['DB']}))
  t.after(()=>mf.dispose())
  const db=await mf.getD1Database('DB'),env={DB:db}
  for (const file of ['0003_images','0011_space']) {
    for (const sql of readFileSync(`studio/migrations/${file}.sql`,'utf8').split(';').filter(s=>s.trim())) await db.prepare(sql).run()
  }
  const request=(path,method='GET',data)=>new Request(origin+'/api/admin/'+path,{method,body:JSON.stringify(data)})
  const list=async (query='',path='library')=>(await library(request(path+query),env)).json()
  const put=async data=>(await library(request('library','PUT',data),env)).json()
  assert.equal((await list()).bytes,0)
  const ids=Array.from({length:25},key)
  await db.batch(ids.map((id,i)=>db.prepare("INSERT INTO images VALUES(?,3,x'010203',?)").bind(id,i)))
  const page=await list()
  assert.equal(page.count,25);assert.equal(page.next,24);assert.equal(page.items.length,24)
  assert.equal((await list('?offset=24')).items[0].id,ids[0])
  const item=page.items[0]
  const meta={...item,name:'封面',note:'100% Private',visible:true}
  await assert.rejects(put({...meta,id:key()}),{status:404})
  await assert.rejects(put({...meta,name:'a'.repeat(101)}),{status:400})
  await assert.rejects(put({...meta,id:'site'}),{status:400})
  assert.equal((await put(meta)).version,1)
  await assert.rejects(put(meta),{status:409})
  const found=await list('?q=%25+private')
  assert.equal(found.items.length,1);assert.equal(found.items[0].name,'封面')
  assert.equal((await db.prepare("SELECT visible FROM space_entries WHERE kind='library'").first()).visible,0)
  await put({...found.items[0],removed:true})
  const removed=await list('?removed=1')
  assert.equal(removed.removedCount,1);assert.equal(removed.bytes,75);assert.equal(removed.count,24)
  assert.ok(!(await list('','images')).items.some(x=>x.url===item.url))
  assert.equal(removed.items[0].url,item.url)
  const media=await worker.fetch(new Request(item.url),env)
  assert.deepEqual([...new Uint8Array(await media.arrayBuffer())],[1,2,3])
  await put({...removed.items[0],removed:false})
  assert.equal((await list()).items[0].version,3)
  assert.equal((await list()).items[0].url,item.url)
})

test('Library UI: text-only metadata, cancel removal, restore, replacement gets a new URL',async t=>{
  const dom=new JSDOM('<main></main>')
  globalThis.document=dom.window.document
  let accept=false
  globalThis.confirm=()=>accept
  t.after(()=>{delete globalThis.document;delete globalThis.confirm;dom.window.close()})
  const list=document.querySelector('main'),id=key(),next=key(),writes=[]
  let pending,dirty
  const image={id,url:`${origin}/media/${id}`,created:100,size:20,name:'<em>abc</em>',note:'abc',removed:false,version:0}
  const api=async(path,method,data)=>{
    if (method==='PUT') { writes.push(data);return {} }
    if (method==='POST') return {url:`${origin}/media/${next}`}
    return {items:[{...image,removed:path.includes('removed=1')}],count:1,removedCount:1,bytes:20,next:null}
  }
  await showLibrary({list,api,run:f=>pending=f(),toast:()=>{},compress:async()=>new Blob(),setDirty:b=>dirty=b})
  const click=async text=>{[...list.querySelectorAll('button')].find(b=>b.textContent===text).click();await pending}
  assert.ok(!list.querySelector('em'))
  await click('从库移除');assert.equal(writes.length,0)
  accept=true;await click('从库移除');assert.equal(writes.at(-1).removed,true)
  await click('已移除 · 1');await click('恢复');assert.equal(writes.at(-1).removed,false)
  await click('图片库 · 1');await click('编辑')
  const file=list.querySelector('[type=file]')
  Object.defineProperty(file,'files',{value:[{}]})
  file.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(dirty,true)
  file.dispatchEvent(new dom.window.Event('change'))
  await click('上传并保存');assert.equal(writes.at(-1).id,next);assert.equal(dirty,false)
})
