import { Schematic } from './schematic.js'
import { setupLayout } from './layout.js'
import { resolveProject, variants, applyVariant, fromAdSelection } from './project.js'
import { Viewer } from './viewer.js'
import { demo } from './demo.js'
import { groups, progress, csv, compare } from './core.js'
import { loadPCB } from './importer.js'
import { download, pack, unpack, validateState } from './offline.js'

const $ = (id) => document.getElementById(id)
const raw = $('package').textContent.trim()
$('package').textContent = ''
const host = window.chrome?.webview
const original = '<!doctype html>\n' + document.documentElement.outerHTML
const icons = {
  open: 'M3 19V5h7l2 3h9v3M3 19h16l3-8H6z',
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.1',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  turn: 'M3 9a9 9 0 1 1 0 6M3 3v6h6',
  layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  expand: 'M8 3H3v5m0-5 6 6m7-6h5v5m0-5-6 6M3 16v5h5m-5 0 6-6m12 1v5h-5m5 0-6-6',
  layout: 'M3 4h18v16H3zM8 4v16m8-16v16',
  aim: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0m-8-11v5m0 12v5M1 12h5m12 0h5m-11 0v.01',
}
for (const i of document.querySelectorAll('i[data-icon]')) {
  i.innerHTML =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    icons[i.dataset.icon] +
    '"/></svg>'
}
function el(tag, text, css) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (css) node.className = css
  return node
}
let timer
function say(text, delay = 3500) {
  clearTimeout(timer)
  $('notice').textContent = text
  $('notice').hidden = false
  timer = setTimeout(() => ($('notice').hidden = true), delay)
}
function confirmAction(message, act) {
  const dlg = $('confirm')
  $('ask').textContent = message
  dlg.returnValue = ''
  dlg.onclose = () => {
    if (dlg.returnValue === 'yes') act()
  }
  dlg.showModal()
}
const filters = { status: '', group: true }
let board,
  key,
  done,
  assets,
  busy = false,
  operation,
  rows = [],
  rowMap = new Map(),
  active = [],
  family = [],
  undo = [],
  hoverRow
const sideText = (s) => (s === 'top' ? '顶面' : '底面')
const storage = () => 'solder-assistant/1/' + key
const state = () => ({ version: 1, board: key, done: [...done] })
const base = () =>
  board.name.replace(/\.pcbdoc$/i, '') +
  (board.variantIndex ? '-' + board.variants[board.variantIndex - 1].name : '')
let viewer
try {
  viewer = new Viewer($('view'), pick, hover)
} catch (e) {
  say('无法创建 WebGL 2 视图，请在支持硬件加速的新版 Edge 或 Chrome 中打开。' + e.message, 86400000)
  throw e
}
viewer.onSpin = (enabled) => {
  $('spin').setAttribute('aria-pressed', String(enabled))
  $('spin').textContent = enabled ? '停止旋转' : '自动旋转'
}
viewer.onDraw = (side, zoom) => {
  const scale = Math.round(100 * zoom) + '%'
  if ($('scale').textContent !== scale) $('scale').textContent = scale
  const normal =
    (viewer.camera.position.z - viewer.target.z) / viewer.camera.position.distanceTo(viewer.target)
  const angle = Math.round((Math.acos(Math.max(-1, Math.min(1, normal))) * 180) / Math.PI)
  const oblique = angle > 0 && angle < 180
  if ($('inclination').textContent === angle + '°') return
  $('face').textContent = angle === 90 ? '侧面' : sideText(side) + (oblique ? ' · 斜视' : '')
  $('inclination').textContent = angle + '°'
  document
    .querySelectorAll('[data-view]')
    .forEach((btn) => btn.classList.toggle('on', btn.dataset.view === (oblique ? 'iso' : side)))
}
const schematic = new Schematic((p) => {
  pick(p)
  viewer.focus([p])
}, say)
function setDoneStyle() {
  const style = $('doneStyle').value
  document.body.dataset.done = viewer.s.doneStyle = schematic.doneStyle = style
  if (board) {
    viewer.update()
    schematic.mark(active)
  }
}
const appearanceKey = 'solder-assistant/appearance/1'
try {
  const style = localStorage.getItem(appearanceKey)
  if ([...$('doneStyle').options].some((o) => o.value === style)) $('doneStyle').value = style
} catch {
  // File viewers may block local storage.
}
setDoneStyle()
$('doneStyle').onchange = () => {
  setDoneStyle()
  try {
    localStorage.setItem(appearanceKey, $('doneStyle').value)
  } catch {
    say('已焊外观仅在当前页面生效')
  }
}
const layout = setupLayout(say)
function readState(embedded) {
  let fallback = new Set()
  if (embedded) fallback = validateState(embedded, key, board.parts)
  try {
    const saved = localStorage.getItem(storage())
    if (saved) return validateState(JSON.parse(saved), key, board.parts)
  } catch {
    $('saved').textContent = '请导出 JSON 备份进度'
  }
  return fallback
}
function persist() {
  try {
    localStorage.setItem(storage(), JSON.stringify(state()))
    $('saved').textContent = '进度已保存在本机'
  } catch {
    $('saved').textContent = '请导出 JSON 备份进度'
  }
}
function setBoard(b, id, embedded) {
  $('startup').hidden = true
  board = b
  key = id
  assets = []
  undo = []
  active = []
  family = []
  b.baseKey ??= id
  $('variant').hidden = !b.variants?.length
  $('variant').replaceChildren(new Option('装配 · 基准板', 0))
  b.variants?.forEach((v, i) => $('variant').add(new Option(v.name, i + 1)))
  $('variant').value = b.variantIndex || 0
  $('saved').textContent = '进度仅保存在本机'
  done = readState(embedded)
  if (b.variants?.length && !embedded) say('检测到装配变体。请在顶部选择实际装配版本。', 6000)
  $('name').textContent = b.project ? b.project + '　/　' + b.name : b.name
  $('name').title = b.name
  document.title = b.name + ' · 焊点'
  $('size').textContent = [b.w, b.h].map((x) => +x.toFixed(2)).join(' × ') + ' mm'
  $('type').replaceChildren(new Option('全部分类', ''))
  const counts = new Map()
  for (const p of b.parts) counts.set(p.category, (counts.get(p.category) || 0) + 1)
  for (const [c, n] of [...counts].sort((a, b) => b[1] - a[1] || compare(a[0], b[0])))
    $('type').add(new Option(c + ' (' + n + ')', c))
  $('loading').hidden = true
  layout.load(!!b.sheets?.length)
  schematic.load(b, done, viewer.s.doneStyle)
  $('dual').hidden = !b.sheets?.length
  showMode('3d')
  viewer.load(b, done)
  const warnings = []
  if (b.omitted?.length) warnings.push('未能读取原理图 ' + b.omitted.join('、'))
  if (b.sheets?.length && !schematic.links.size)
    warnings.push('原理图未关联到板上元件，请核对工程和符号来源')
  $('sheetWarning').hidden = !warnings.length
  $('sheetWarning').textContent = warnings.join('。')
  if (warnings.length) say(warnings.join('。'), 8000)
  clearFilters()
  refreshModels()
}
function attach(i, meshes) {
  assets[i] = meshes
  viewer.addModel(i, meshes)
}
function refreshModels() {
  const actual = board.parts.filter((p) => viewer.modelInfo(p) === 'STEP 实体').length
  const solid = board.parts.filter((p) => viewer.modelInfo(p) === 'AD 实体轮廓').length
  const estimate = board.parts.filter((p) => viewer.modelInfo(p) === '估算封装').length
  $('modelStatus').textContent =
    (key === 'demo-v1' ? '模拟示例　' : '') +
    'STEP ' +
    actual +
    '　AD 轮廓 ' +
    solid +
    '　估算 ' +
    estimate +
    '　焊盘 ' +
    board.pads.length
  updateDetails()
}
function endOperation() {
  operation?.abort()
  $('loading').hidden = true
  busy = false
  $('html').disabled = false
  if (board) refreshModels()
}
$('variant').onchange = () => {
  const i = Number($('variant').value),
    variant = board.variants[i - 1]
  const missing = applyVariant(board, i)
  key = board.baseKey + (variant ? '@' + (variant.id || variant.name) : '')
  undo = []
  done = readState()
  viewer.done = schematic.done = done
  clearFilters()
  refreshModels()
  const swaps = board.parts.filter((p) => p.alternate).map((p) => p.ref)
  const messages = [variant ? variant.name : '基准板']
  if (missing.length) messages.push('未匹配 ' + missing.join('、'))
  if (swaps.length) messages.push('替代料 ' + swaps.join('、') + '，外形沿用基准板')
  say(messages.join(' · '), 6500)
}
async function openBoard(file, sheets = [], projectName = '', configs = [], focus) {
  if (!file) return
  if (!/\.pcbdoc$/i.test(file.name)) return say('请选择二进制 .PcbDoc 文件')
  endOperation()
  const controller = (operation = new AbortController())
  $('loading').hidden = false
  $('html').disabled = true
  busy = true
  try {
    let loaded = false
    await loadPCB(
      file,
      controller.signal,
      (b, k) => {
        b.project = projectName
        b.variants = configs
        setBoard(b, k)
        loaded = true
        if (projectName) $('name').textContent = projectName + '　/　' + b.name
        if (focus) {
          const part = fromAdSelection(b.parts, focus)
          if (part) {
            pick(part)
            if (part.side === 'bottom') viewer.preset('iso', 'bottom')
          } else say('所选元件没有唯一匹配，请核对当前板卡和位号。', 6000)
        }
      },
      attach,
      (n, total, fail) => {
        $('modelStatus').textContent = '加载 STEP 模型　' + n + ' / ' + total
        if (n === total && fail.length)
          say('以下模型转换失败，已保留封装定位。' + fail.slice(0, 3).join('、'), 9000)
      },
      sheets,
    )
    return loaded && !controller.signal.aborted
  } catch (e) {
    if (!controller.signal.aborted) {
      say('导入失败。' + e.message, 7500)
      if (!board) $('startStatus').textContent = '导入失败。' + e.message
    }
  } finally {
    if (operation === controller) endOperation()
  }
}
function clearFilters() {
  for (const k of ['side', 'type', 'search']) $(k).value = ''
  filters.status = ''
  renderList()
  select([], [])
}
function renderList() {
  Object.assign(filters, {
    side: $('side').value,
    query: $('search').value,
    type: $('type').value,
    group: $('group').checked,
  })
  rows = groups(board.parts, filters, done)
  $('summary').textContent = rows.length + ' 组 / ' + rows.flat().length + ' 件'
  const count = progress(board, done)
  for (const b of document.querySelectorAll('[data-status]')) {
    const s = b.dataset.status
    const [label, n] = {
      todo: ['待焊', count.total - count.n],
      done: ['已焊', count.n],
      skip: ['不装', board.parts.length - count.total],
      '': ['全部', board.parts.length],
    }[s]
    b.replaceChildren(label, el('span', n))
    b.classList.toggle('on', s === filters.status)
  }
  $('amount').textContent = count.n + ' / ' + count.total
  $('percent').textContent = count.percent + '%'
  $('bar').value = count.percent
  $('undo').disabled = !undo.length
  $('reset').disabled = !done.size
  const fragment = document.createDocumentFragment()
  rowMap.clear()
  for (const parts of rows) {
    const p = parts[0],
      refs = parts.map((t) => t.ref).join(', '),
      n = parts.filter((t) => done.has(t.ref)).length
    const row = el(
      'div',
      null,
      'item' + (n === parts.length ? ' finished' : '') + (p.skip ? ' skip' : ''),
    )
    row.tabIndex = 0
    row.dataset.ref = p.ref
    const check = el('input')
    check.type = 'checkbox'
    check.checked = n === parts.length
    check.indeterminate = n > 0 && n < parts.length
    check.disabled = p.skip
    check.setAttribute('aria-label', '勾选 ' + refs)
    check.onclick = (e) => e.stopPropagation()
    check.onchange = () => {
      select(parts, parts)
      toggle(parts, check.checked)
    }
    const mid = el('div'),
      info = el('div', null, 'info')
    info.append(el('b', p.value), el('span', p.category, 'cat'))
    const side = new Set(parts.map((t) => t.side)).size > 1 ? '双面' : sideText(p.side)
    mid.append(info, el('small', [p.foot, side].filter(Boolean).join(' · ')), el('span', refs, 'refs'))
    row.title = [p.value, p.mpn, p.foot, refs].filter(Boolean).join('\n')
    row.append(check, mid, el('div', p.skip ? '不装' : n + '/' + parts.length, 'qty'))
    row.onclick = () => select(parts, parts)
    row.onkeydown = (e) => {
      if (e.key === 'Enter') select(parts, parts)
    }
    row.ondblclick = (e) => {
      if (e.target !== check) viewer.focus(parts)
    }
    row.onmouseenter = () => preview(parts)
    row.onmouseleave = () => preview([])
    for (const t of parts) rowMap.set(t.ref, { row, parts })
    fragment.append(row)
  }
  if (!rows.length) fragment.append(el('div', '没有匹配的元件', 'empty'))
  $('list').replaceChildren(fragment)
  markRow()
}
function markRow(scroll = false) {
  $('list')
    .querySelectorAll('.selected')
    .forEach((x) => x.classList.remove('selected'))
  const row = rowMap.get(active[0]?.ref)?.row
  row?.classList.add('selected')
  if (scroll) row?.scrollIntoView({ block: 'nearest' })
}
function preview(parts) {
  if (viewer.preview === parts || (!parts.length && !viewer.preview.length)) return
  viewer.preview = parts
  viewer.update()
}
function hover(p, e) {
  hoverRow?.classList.remove('hover')
  hoverRow = rowMap.get(p?.ref)?.row
  hoverRow?.classList.add('hover')
  const tip = $('tip')
  tip.hidden = !p
  if (p) {
    tip.textContent = [p.ref, p.value, p.foot, viewer.modelInfo(p)].filter(Boolean).join(' · ')
    const view = $('view')
    const rect = view.getBoundingClientRect()
    tip.style.left =
      Math.max(
        3,
        Math.min(view.clientWidth - tip.offsetWidth - 5, (e.clientX - rect.left) / layout.zoom + 16),
      ) + 'px'
    tip.style.top =
      Math.max(
        3,
        Math.min(view.clientHeight - tip.offsetHeight - 5, (e.clientY - rect.top) / layout.zoom + 16),
      ) + 'px'
  }
  if (viewer.preview[0] !== p || !p) preview(p ? [p] : [])
}
function pick(p) {
  if (!p) return select([], [])
  if (!rowMap.has(p.ref)) clearFilters()
  select([p], rowMap.get(p.ref)?.parts || [p], true)
}
function select(parts, siblings, scroll = false) {
  viewer.spin(false)
  active = parts
  family = siblings
  schematic.follow(parts)
  viewer.active = parts
  viewer.preview = []
  if (parts.length && !parts.some((p) => p.side === viewer.side)) viewer.preset(parts[0].side)
  viewer.update()
  markRow(scroll)
  updateDetails()
}
function updateDetails() {
  const p = active[0],
    many = active.length > 1
  const all = active.every((x) => done.has(x.ref))
  $('partName').textContent = !p
    ? '选择元件'
    : (many ? active.length + ' 个位号' : p.ref) + '　' + p.value
  $('partStatus').textContent = !p
    ? ''
    : p.skip
      ? '不装'
      : all
        ? '已焊'
        : many
          ? active.filter((t) => done.has(t.ref)).length + '/' + active.length
          : '待焊'
  $('desc').textContent = !p
    ? '点击板上元件或清单定位。双击聚焦，按 F 查看整板。'
    : [
        p.alternate ? '替代料 · 基准封装' : '',
        p.category,
        p.foot,
        p.mpn !== p.value ? p.mpn : '',
        many
          ? [...new Set(active.map((t) => sideText(t.side)))].join(' / ')
          : sideText(p.side) + ' ' + +p.angle.toFixed(2) + '°',
        many ? '' : viewer.modelInfo(p),
      ]
        .filter(Boolean)
        .join('　·　')
  $('desc').title = $('desc').textContent
  $('toggle').disabled = !p || p.skip
  $('toggle').textContent = (!p || !all ? '标记已焊' : '撤销已焊') + (many ? ' ×' + active.length : '')
  $('pins').disabled = !p
  $('chips').replaceChildren()
  if (family.length > 1) {
    const group = el('button', '全组 ' + family.length)
    group.onclick = () => select(family, family)
    $('chips').append(group)
  }
  for (const t of family) {
    const btn = el('button', (done.has(t.ref) ? '✓ ' : '') + t.ref)
    btn.classList.toggle('active', active.includes(t))
    btn.classList.toggle('finished', done.has(t.ref))
    btn.onclick = () => select([t], family)
    btn.ondblclick = () => viewer.focus([t])
    btn.onmouseenter = () => preview([t])
    btn.onmouseleave = () => preview([])
    $('chips').append(btn)
  }
}
function applyDone(next, record = true) {
  if (record) {
    undo.push(done)
    if (undo.length > 60) undo.shift()
  }
  done = next
  viewer.done = schematic.done = done
  persist()
  renderList()
  const match = rowMap.get(active[0]?.ref)
  select(match ? active.filter((p) => rowMap.has(p.ref)) : [], match?.parts || [])
}
function toggle(parts = active, flag = !parts.every((p) => done.has(p.ref))) {
  if (!parts.length || parts[0].skip) return
  const next = new Set(done)
  for (const p of parts)
    if (!p.skip) {
      if (flag) next.add(p.ref)
      else next.delete(p.ref)
    }
  applyDone(next)
}
function step(dir) {
  if (!rows.length) return
  let i = rows.findIndex((r) => r.includes(active[0]))
  if (i < 0 && dir < 0) i = 0
  const next = rows[(i + dir + rows.length) % rows.length]
  select(next, next, true)
}
function changeFilter() {
  renderList()
  const parts = rows.length === 1 || $('search').value.trim() ? rows[0] || [] : []
  select(parts, parts, true)
  if (!parts.length) $('list').scrollTop = 0
}
$('group').onchange = changeFilter
$('side').onchange = () => {
  if ($('side').value) viewer.preset($('side').value)
  changeFilter()
}
$('type').onchange = changeFilter
$('search').oninput = changeFilter
$('clear').onclick = clearFilters
for (const btn of document.querySelectorAll('[data-status]'))
  btn.onclick = () => {
    filters.status = btn.dataset.status
    changeFilter()
  }
$('toggle').onclick = () => toggle()
$('next').onclick = () => step(1)
$('back').onclick = () => step(-1)
$('undo').onclick = () => {
  if (undo.length) applyDone(undo.pop(), false)
}
$('reset').onclick = () =>
  confirmAction('清空当前板卡的全部焊接进度？可用撤销恢复。', () => applyDone(new Set()))
async function choose(files) {
  if (files.length < 2) return files[0]
  return new Promise((resolve) => {
    const d = $('choices')
    $('choiceList').replaceChildren()
    for (const f of files) {
      const b = el('button', f.webkitRelativePath || f.name)
      b.onclick = () => {
        resolve(f)
        d.close()
      }
      $('choiceList').append(b)
    }
    d.onclose = () => resolve(null)
    d.showModal()
  })
}
async function openFiles(fileList, focus) {
  try {
    const files = Array.from(fileList)
    let configs = []
    const proj = await choose(files.filter((f) => /\.prjpcb$/i.test(f.name)))
    let boards = files.filter((f) => /\.pcbdoc$/i.test(f.name)),
      sheets = files.filter((f) => /\.schdoc$/i.test(f.name))
    if (proj) {
      if (proj.size > 8388608) throw Error('工程文件过大')
      const data = await proj.arrayBuffer()
      let text = new TextDecoder().decode(data)
      if (text.includes('\uFFFD')) text = new TextDecoder('gb18030').decode(data)
      const match = resolveProject(proj, files, text)
      configs = variants(text)
      boards = match.boards
      sheets = match.sheets
      if (!boards.length)
        throw Error('未读取到工程中的 PCB。网页请点“工程目录”，或同时选择 PrjPcb、PcbDoc、SchDoc。')
      if (match.missing.length) say('工程缺少或重名的文档有 ' + match.missing.length + ' 个', 5500)
    } else if (files.some((f) => /\.prjpcb$/i.test(f.name))) return
    if (!boards.length) throw Error('请打开 .PrjPcb 工程或 .PcbDoc')
    const pcb = await choose(boards)
    if (!pcb) {
      if (!board) $('startStatus').textContent = '已取消选择。请重新选择工程。'
      return
    }
    if (sheets.reduce((n, f) => n + f.size, pcb.size) > 300 * 1024 * 1024)
      throw Error('本次设计文档合计超出 300 MB')
    return await openBoard(pcb, sheets, proj?.name, configs, focus)
  } catch (e) {
    say(e.message, 8000)
    if (!board) $('startStatus').textContent = e.message
  }
}
$('open').onclick = () => (host ? host.postMessage('open') : $('file').click())
$('openFolder').onclick = () => $('folder').click()
$('folder').onchange = (e) => {
  openFiles(e.target.files)
  e.target.value = ''
}
if (host) {
  $('openFolder').hidden = true
  let queue = []
  host.addEventListener('message', async (e) => {
    const msg = e.data
    if (typeof msg === 'string') return
    if (msg.error) {
      say(msg.error, 12000)
      if (!board) $('startStatus').textContent = msg.error
      host.postMessage('error')
      return
    }
    if (msg.start) {
      queue = []
      return
    }
    if (msg.bytes) {
      const data = Uint8Array.from(atob(msg.bytes), (v) => v.charCodeAt(0))
      const file = new File([data], msg.name)
      Object.defineProperty(file, 'webkitRelativePath', { value: msg.relative || msg.name })
      queue.push(file)
      return
    }
    if (msg.end) {
      const batch = queue
      queue = []
      const loaded = await openFiles(batch, msg.focus)
      host.postMessage(
        JSON.stringify({
          title: board?.name || '未载入工程',
          parts: board?.parts.length || 0,
          sheets: board?.sheets?.length || 0,
          matched: schematic.links?.size || 0,
          models: $('modelStatus').textContent,
          loaded: !!loaded,
          omitted: board?.omitted?.length || 0,
          sheetRetries: board?.sheetRetries || 0,
          modelRetries: board?.modelRetries || 0,
          sheet: $('sheet').selectedIndex + 1,
          selectedMatches: schematic.sheet?.symbols.filter((s) => s.targets.length).length || 0,
          active: active.map((p) => p.ref),
        }),
      )
    }
  })
}

$('file').onchange = (e) => {
  openFiles(e.target.files)
  e.target.value = ''
}
$('cancel').onclick = endOperation
document.ondragover = (e) => {
  e.preventDefault()
  $('drop').hidden = false
}
document.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').hidden = true
}
document.ondrop = (e) => {
  e.preventDefault()
  $('drop').hidden = true
  openFiles(e.dataTransfer.files)
}
$('demo').onclick = () => {
  endOperation()
  $('helpDialog').close()
  setBoard(demo(), 'demo-v1')
}
$('help').onclick = () => $('helpDialog').showModal()
for (const btn of document.querySelectorAll('[data-close]'))
  btn.onclick = () => btn.closest('dialog').close()
function details(title, ...nodes) {
  $('detailTitle').textContent = title
  $('detailsBody').replaceChildren(...nodes)
  $('details').showModal()
}
$('licenses').onclick = () => details('开源组件', el('pre', $('copyright').textContent))
$('pins').onclick = () => {
  const table = el('table')
  const row = (items, tag = 'td') => {
    const tr = el('tr')
    for (const item of items) tr.append(el(tag, item))
    table.append(tr)
  }
  row(['位号', '引脚', '网络', '孔径 mm', '几何'], 'th')
  for (const p of active) {
    if (!p.pads.length) row([p.ref, '—', '无焊盘', '—', viewer.modelInfo(p)])
    for (const pad of p.pads)
      row([
        p.ref,
        pad.pin || '—',
        pad.net || '—',
        pad.hole ? +pad.hole.toFixed(3) : '贴片',
        viewer.modelInfo(p),
      ])
  }
  details('焊盘与模型', el('p', active[0].desc || active[0].value), table)
}
function showMode(mode) {
  viewer.spin(false)
  viewer.s.mode = mode
  $('two').classList.toggle('on', mode === '2d')
  $('three').classList.toggle('on', mode === '3d')
  $('orbit').hidden = $('inclination').hidden = mode === '2d'
  $('hint').textContent = mode === '2d' ? '拖动平移 · 滚轮缩放' : '左键拖动旋转 · 右键平移 · 滚轮缩放'
}
function mode(mode) {
  showMode(mode)
  if (mode === '2d') viewer.preset(viewer.side)
  viewer.update(true)
}
$('three').onclick = () => {
  mode('3d')
  viewer.preset('iso')
}
$('two').onclick = () => mode('2d')
$('spin').onclick = () => viewer.spin(!viewer.spinning)
for (const btn of document.querySelectorAll('[data-orbit]')) {
  btn.onclick = () => {
    viewer.spin(false)
    const [dx, dy] = btn.dataset.orbit.split(',').map((v) => (Number(v) * Math.PI) / 12)
    viewer.turn(dx, dy)
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) viewer.spin(false)
})
for (const btn of document.querySelectorAll('[data-view]'))
  btn.onclick = () => {
    if (btn.dataset.view === 'iso') mode('3d')
    viewer.preset(btn.dataset.view)
  }
$('rotate').onclick = () => viewer.rotate()
$('fit').onclick = () => viewer.fit()
$('plus').onclick = () => viewer.zoom(1.3)
$('minus').onclick = () => viewer.zoom(1 / 1.3)
$('aim').onclick = () => (active.length ? viewer.focus(active) : say('请先选择元件'))
for (const id of ['display', 'silk', 'copper', 'mask', 'tags', 'showSkip', 'ghost'])
  $(id).onchange = () => {
    viewer.s[id] = $(id).type === 'checkbox' ? $(id).checked : $(id).value
    viewer.update(['silk', 'copper', 'mask'].includes(id))
  }
const panels = [
  ['layers', 'layerPanel'],
  ['export', 'exportPanel'],
  ['layout', 'layoutPanel'],
]
function hidePanels() {
  for (const [trigger, panel] of panels) {
    $(panel).hidden = true
    $(trigger).setAttribute('aria-expanded', 'false')
  }
}
function positionPanels() {
  for (const [trigger, panel] of panels) {
    const node = $(panel)
    if (node.hidden) continue
    const rect = $(trigger).getBoundingClientRect()
    const top = rect.bottom / layout.zoom + 5
    const right = Math.min(innerWidth - rect.right, innerWidth - node.offsetWidth * layout.zoom - 8)
    node.style.right = Math.max(5, right / layout.zoom) + 'px'
    node.style.top = top + 'px'
    node.style.maxHeight = Math.max(60, innerHeight / layout.zoom - top - 6) + 'px'
  }
}
for (const [trigger, panel] of panels) {
  $(trigger).onclick = (e) => {
    e.stopPropagation()
    const was = $(panel).hidden
    hidePanels()
    if (!was) return
    $(panel).hidden = false
    $(trigger).setAttribute('aria-expanded', 'true')
    positionPanels()
  }
}
new ResizeObserver(positionPanels).observe(document.body)
document.addEventListener('click', (e) => {
  if (!e.target.closest('#layerPanel, #layoutPanel') || e.target.id === 'resetLayout') hidePanels()
})
$('csv').onclick = () => download(base() + '-BOM.csv', csv(board, done), 'text/csv;charset=utf-8')
$('save').onclick = () =>
  download(
    base() + '-进度.json',
    JSON.stringify(
      {
        ...state(),
        name: board.name,
        project: board.project,
        exportedAt: new Date().toISOString(),
        progress: progress(board, done),
      },
      null,
      2,
    ),
    'application/json',
  )
$('restore').onclick = () => $('backup').click()
$('backup').onchange = async (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  try {
    if (f.size > 5000000) throw Error('进度文件过大')
    const next = validateState(JSON.parse(await f.text()), key, board.parts)
    confirmAction('将本板的焊接进度替换为备份中的 ' + next.size + ' 个已焊位号？', () => applyDone(next))
  } catch (err) {
    say(err.message)
  }
}
$('dual').onclick = async () => {
  try {
    download(
      base() + '-图板.png',
      await schematic.composite(await viewer.exportImage(), active),
      'image/png',
    )
  } catch (e) {
    say(e.message)
  }
}
$('png').onclick = async () => download(base() + '.png', await viewer.exportImage(), 'image/png')
$('html').onclick = async () => {
  if (busy) return
  say('正在打包离线焊接页…', 60000)
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  try {
    const encoded = pack(board, assets, state())
    const html = original.replace(/(<script id="package"[^>]*>)/, (_, tag) => tag + encoded)
    download(base() + '-焊接.html', html, 'text/html;charset=utf-8')
    say('离线页已生成，包含当前板卡和进度')
  } catch (e) {
    say('打包失败。' + e.message)
  }
}
document.addEventListener('keydown', (e) => {
  if (!board) return
  if (document.querySelector('dialog[open]')) return
  if (e.key === 'Escape') {
    if (panels.some(([, id]) => !$(id).hidden)) hidePanels()
    else if (layout.expanded) layout.expand(false)
    else select([], [])
    return
  }
  const keyName = e.key.toLowerCase()
  if (
    /INPUT|TEXTAREA/.test(e.target.tagName) ||
    (e.target.tagName === 'SELECT' && !['m', '/'].includes(keyName))
  )
    return
  if (e.ctrlKey && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    $('undo').click()
    return
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return
  const actions = {
    '/': () => {
      hidePanels()
      layout.revealList()
      $('search').focus()
      $('search').select()
    },
    ' ': () => toggle(),
    arrowleft: () => step(-1),
    arrowright: () => step(1),
    f: () => viewer.fit(),
    m: () => {
      hidePanels()
      if (!e.repeat) layout.expand()
    },
    z: () => viewer.focus(active),
  }
  const act = actions[keyName]
  if (act) {
    e.preventDefault()
    act()
  }
})
if (raw) {
  const bundle = unpack(raw)
  setBoard(bundle.board, bundle.state.board, bundle.state)
  bundle.assets.forEach((meshes, i) => {
    if (meshes) attach(i, meshes)
  })
  refreshModels()
} else if (host && window.loadingDesign) {
  $('startup').hidden = false
  $('startOpen').onclick = () => host.postMessage('open')
} else setBoard(demo(), 'demo-v1')
if (host) host.postMessage('ready')
