// Convert the original public archive into immutable defaults. D1 overrides are keyed by id.
import {readFileSync} from 'node:fs'
import {parse} from 'yaml'
import {load} from 'cheerio'
const read = path => readFileSync(new URL('../blog/source/'+path, import.meta.url),'utf8')
const absolute = path => path ? new URL(path,'https://1trhez.github.io/').href : ''
const seed = (id,kind,day,fields,hour='12') => ({id,kind,publishAt:Date.parse(`${day}T${hour}:00:00+08:00`),...fields})
export function archive() {
  const projects = parse(read('_data/projects.yml')).projects.map(p => {
    const [download,repo,detail] = p.links || []
    return seed('project:'+p.slug,'project',p.date,{title:p.title,subtitle:p.subtitle,body:p.desc,tags:p.tags.join('，'),cover:absolute(p.cover),link:absolute('/projects/'+p.slug+'/'),download:absolute(download?.url),repo:absolute(repo?.url),detail:absolute(detail?.url)},'00')
  })
  const friends = parse(read('_data/link.yml')).flatMap(group=>group.link_list.map(f=>seed('friend:'+f.name,'friend','2026-12-24',{title:f.name,avatar:absolute(f.avatar),link:f.link,body:f.descr})))
  const $=load(read('changes/index.md'))
  const changes=$('strong[style]').toArray().map(node=>{
    const [title,,day,period]=$(node).text().trim().split(' ')
    const p=$(node).next('p')
    for(const a of p.find('a')) $(a).replaceWith($('<span>').text(`[${$(a).text()}](${$(a).attr('href')})`))
    for(const c of p.find('code')) $(c).replaceWith($('<span>').text('`'+$(c).text()+'`'))
    for(const b of p.find('b')) if(!b.nextSibling?.nodeValue?.startsWith('：')) $(b).replaceWith($('<span>').text('**'+$(b).text()+'**'))
    const body=p.text().trim().split(/\s*•\s*/).filter(Boolean).map(s=>s.trim()).join('\n')
    return seed('change:'+title,'change',day,{title,period,body,link:''},{凌晨:'02',上午:'10',下午:'16',晚:'21'}[period])
  })
  return [...changes,...projects,...friends]
}
