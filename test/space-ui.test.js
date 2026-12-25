import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {setupSpace} from '../studio/public/admin/space.js'
import {renderChange} from '../studio/public/admin/changelog.js'

function setup(t) {
  const {window} = new JSDOM('<div id="items"></div>', {url:'https://test.local/admin/'})
  Object.assign(globalThis,{window,document:window.document,Option:window.Option,location:window.location,confirm:()=>true})
  t.after(()=>{window.close();for(const key of ['window','document','Option','location','confirm'])delete globalThis[key]})
  let work
  const requests=[]
  async function api(path,method,data) {
    requests.push({path,method,data})
    if(path==='images') return {url:'https://test.local/media/upload.webp'}
    if(method) return {}
    const params=new URLSearchParams(path.split('?')[1]),kind=params.get('kind'),offset=Number(params.get('offset'))
    const items=[{id:kind+'-old'+offset,version:3,title:'往期',publishAt:Date.parse('2026-12-24T16:01:33Z'),visible:false,repo:'https://example.org/repo',period:'凌晨'}]
    return {items,next:offset?null:1}
  }
  const space=setupSpace({api,run:task=>{work=task()},toast:()=>{},compress:async()=>new Blob(['compressed'])})
  const click=async label=>{
    const btn=[...document.querySelectorAll('button')].find(el=>el.textContent===label)
    assert.ok(btn,label);btn.click();await work
  }
  return {space,click,requests,wait:()=>work,field:name=>document.querySelector(`[name="${name}"]`)}
}

test('all space groups can edit paginated history, move to trash and restore privately',async t=>{
  const {space,click,requests,field}=setup(t)
  await space.show()
  for(const [name,kind] of Object.entries({片刻:'moment',近况:'now',相册:'photo',项目:'project',友链:'friend',外观:'site',日志:'change'})) {
    await click(name);await click('加载更多')
    assert.equal(document.querySelectorAll('.space-record').length,2)
    await click('编辑');assert.equal(field('time').value,'2026-12-25T00:01')
    if(kind==='project')assert.equal(field('repo').value,'https://example.org/repo')
    await click('保存'+name)
    const save=requests.at(-2)
    assert.equal(save.method,'PUT');assert.equal(save.data.version,3);assert.equal(save.data.id,kind+'-old0')
    assert.equal(save.data.publishAt,Date.parse('2026-12-24T16:01:33Z'))
    await click('删除')
    assert.deepEqual(requests.at(-2),{path:'space',method:'DELETE',data:{kind,id:kind+'-old0',version:3}})
    await click('回收站');assert.match(requests.at(-1).path,/trash=1/)
    await click('还原');assert.equal(requests.at(-2).method,'POST')
  }
})

test('new entries use create flag, preview formats a timeline, and upload populates project cover',async t=>{
  const {space,click,requests,field,wait}=setup(t)
  await space.show();await click('近况');await click('＋ 新建近况');field('title').value='学习';await click('保存近况')
  assert.equal(requests.at(-2).data.create,true);assert.equal(requests.at(-2).data.version,0)
  await click('日志');await click('＋ 新增时间线')
  field('title').value='v1.0.0';field('period').value='下午';field('time').value='2026-12-24T17:30';field('body').value='小标题：修复 `BUG`\n[链接](/test/)：**内容**'
  field('body').dispatchEvent(new window.Event('input',{bubbles:true}))
  const preview=document.querySelector('form .change-entry')
  assert.equal(preview.querySelector('#v1-0-0').textContent,'v1.0.0 | 2026-12-24 下午')
  assert.equal(preview.querySelector('code').textContent,'BUG');assert.equal(preview.querySelector('a').href,'https://1trhez.github.io/test/')
  globalThis.confirm=()=>false;await click('项目');assert.ok(field('period'))
  globalThis.confirm=()=>true;await click('项目');await click('＋ 新建项目')
  const picker=document.querySelector('input[type=file]');Object.defineProperty(picker,'files',{value:[new Blob()]});picker.dispatchEvent(new window.Event('change'));await wait()
  assert.equal(field('cover').value,'https://test.local/media/upload.webp')
  assert.equal(requests.at(-1).path,'images')
})

test('timeline renders user content as text and accepts only HTTPS or local links',t=>{
  setup(t)
  const entry=renderChange({title:'<img>',publishAt:0,body:'<script>bad</script>： [bad](javascript:x) [bad](//evil) [ok](https://example.org/)',link:'data:text/html,test'})
  assert.equal(entry.querySelectorAll('a').length,1);assert.equal(entry.querySelector('a').hostname,'example.org')
  assert.equal(entry.querySelector('script,img'),null)
})
