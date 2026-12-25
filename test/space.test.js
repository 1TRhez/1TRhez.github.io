import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {space} from '../studio/space.js'
import {comments} from '../studio/comments.js'
import {archive} from '../studio/legacy.js'
import defaults from '../studio/archive.json' with {type:'json'}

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
  assert.deepEqual(archive(),defaults)
  const move=async(item,method='DELETE')=>(await space(request({},method,item),env,true)).json()
  for(const [kind,count] of [['project',3],['friend',1],['change',9]]) {
    const query={kind,archive:1}
    const initial=(await list(query,true)).items
    assert.equal(initial.length,count)
    const [first,second]=initial
    assert.equal((await list(query)).items.length,count)
    await put({...first,title:'changed'})
    await assert.rejects(put(first),/已变化/)
    assert.equal((await list(query)).items[0].title,'changed')
    const target=second || {...first,version:2}
    await move(target)
    await assert.rejects(move(target),/已变化/)
    assert.equal((await list({...query,trash:1})).items.length,count-1)
    const [deleted]=(await list({...query,trash:1},true)).items
    assert.equal(deleted.id,target.id)
    await move(deleted,'POST')
    assert.equal((await list(query)).items.length,count-1)
    await put({...deleted,version:deleted.version+1,visible:true})
    assert.equal((await list(query)).items.length,count)
  }
  const now=await put({kind:'now',title:'old'})
  await put({...now,kind:'now',title:'new'})
  await assert.rejects(put({...now,kind:'now',title:'stale'}),/已变化/)
  assert.equal((await list({kind:'now'},true)).items.length,2)
  assert.equal((await list({kind:'now'})).items.length,1)
  await put({kind:'now',create:true,title:'future',publishAt:Date.now()+60000})
  assert.equal((await list({kind:'now',latest:1})).items[0].title,'new')
})
