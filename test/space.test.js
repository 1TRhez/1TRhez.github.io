import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {space} from '../studio/space.js'
import {comments} from '../studio/comments.js'

test('Space: public schedules, private moments, versioned edits, replies and reversible likes',async t=>{
  const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {}',d1Databases:['DB']}))
  t.after(()=>mf.dispose())
  const db=await mf.getD1Database('DB'), env={DB:db,IP_SECRET:'a'.repeat(32)}
  for(const migration of ['0008_article_views','0011_space'])for(const sql of readFileSync(`studio/migrations/${migration}.sql`,'utf8').split(';').filter(x=>x.trim()))await db.prepare(sql).run()
  const request=(query,method='GET',body)=>new Request('https://example.com/api/space?'+new URLSearchParams(query),{method,headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.2'},body:JSON.stringify(body)})
  const put=async data=>(await space(request({},'PUT',{kind:'moment',body:'demo',visible:true,version:0,...data}),env,true)).json()
  const list=async (query={},admin=false)=>(await space(request({kind:'moment',...query}),env,admin)).json()
  await assert.rejects(put({link:'http://example.com'}),/HTTPS/)
  await assert.rejects(put({images:Array(10).fill('https://example.com/')}),/图片/)
  await put({visible:false});await put({publishAt:Date.now()+100000})
  const {id}=await put({body:'public',images:['https://example.com/demo.webp']})
  assert.equal((await list({},true)).items.length,3)
  const {items}=await list();assert.equal(items.length,1);assert.equal(items[0].body,'public');assert.equal(items[0].version,undefined)
  const path=`/moments/${id}/`
  const like=async(liked,target=path)=>(await space(request({like:1},'POST',{path:target,liked}),env)).json()
  assert.deepEqual(await like(true),{liked:true,total:1});assert.deepEqual(await like(true),{liked:true,total:1});assert.deepEqual(await like(false),{liked:false,total:0})
  await put({version:1,id,visible:false})
  await assert.rejects(put({version:1,id}),/已变化/)
  assert.equal((await list({id})).items.length,0)
  await assert.rejects(like(true),/不可见/)
  assert.equal((await comments(new Request('https://example.com/api/comments?path='+path),env)).status,404)
  const article='/2026/03/01/post/'
  await db.prepare('INSERT INTO article_views VALUES(?,1)').bind(article).run()
  assert.deepEqual(await like(true,article),{liked:true,total:1})
  await put({kind:'site',accent:'#158894',social:'博客 https://example.com/'})
  await assert.rejects(put({kind:'site'}),/已变化/)
  assert.equal((await list({kind:'site'})).items[0].accent,'#158894')
})
