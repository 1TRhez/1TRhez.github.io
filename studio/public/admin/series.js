const lessons = ['history', 'intro', 'data-and-features', 'linear-regression']

export function inferSeries({ series, chapter, slug }) {
  const lesson = lessons.findIndex(name => slug === 'machine-learning-' + name) + 1
  if (series == null && lesson) return { series: '从零开始学习机器学习', chapter: chapter ?? lesson }
  return { series: series ?? '', chapter: chapter ?? null }
}

export function setupSeries() {
  const meta = document.getElementById('meta')
  const name = document.createElement('input')
  name.id = 'series'
  name.maxLength = 60
  name.placeholder = '选择已有专栏，或输入新名称'
  const list = document.createElement('datalist')
  list.id = 'seriesChoices'
  name.setAttribute('list', list.id)
  const number = document.createElement('input')
  number.id = 'chapter'
  number.inputMode = 'numeric'
  number.placeholder = '正整数，留空则按日期排在编号章节之后'
  const label = document.createElement('label')
  label.append('专栏（选填）', name, list)
  const order = document.createElement('label')
  order.append('章节顺序', number)
  const note = document.createElement('small')
  order.append(note)
  meta.append(label, order)

  let currentSlug, entries = []
  function update() {
    const title = name.value.trim()
    order.hidden = !title
    const other = entries.filter(item => item.series === title && item.slug !== currentSlug)
    const duplicate = other.some(item => item.chapter === Number(number.value))
    const message = number.value && !valid() ? '请填写正整数，或留空' : duplicate ? '已有相同序号，将按日期先后排列' : ''
    note.textContent = message || (other.length ? `已有 ${other.length} 篇，建议序号 ${Math.max(...other.map(item => item.chapter || 0)) + 1}` : '')
  }
  const valid = () => /^\d+$/.test(number.value) && Number.isSafeInteger(Number(number.value)) && Number(number.value) > 0
  name.addEventListener('input', update)
  number.addEventListener('input', update)
  return {
    load(draft) {
      const info = inferSeries(draft)
      currentSlug = draft.slug
      name.value = info.series
      number.value = info.chapter ?? ''
      update()
    },
    suggest(items) {
      entries = items.map(item => ({ slug: item.slug, ...inferSeries(item) }))
      const names = new Set(entries.map(item => item.series).filter(Boolean))
      list.replaceChildren(...Array.from(names).sort((a, b) => a.localeCompare(b, 'zh-CN')).map(value => {
        const option = document.createElement('option')
        option.value = value
        return option
      }))
      update()
    },
    snapshot(relaxed = false) {
      const series = name.value.trim()
      if (relaxed && !valid()) return { series, chapter: null }
      if (series && number.value && !valid()) throw new Error('章节顺序须为正整数，或留空')
      return { series, chapter: series && number.value ? Number(number.value) : null }
    }
  }
}
