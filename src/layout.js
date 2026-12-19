const gap = 8
const clamp = (n, min, max) => Math.max(min, Math.min(max, Math.round(n)))
const size = (n, min, max) => ({ value: clamp(n, min, max), min, max })

// Work in unscaled CSS pixels. Keep the requested sizes intact when a
// temporary window resize or a higher UI zoom constrains either side.
export function paneSizes(width, height, sheet, list, prefs) {
  const stacked = list && width <= (sheet ? 1010 : 720)
  const available = Math.max(0, width - (sheet ? gap : 0) - (list && !stacked ? gap : 0))
  const minBoard = Math.min(380, Math.round(available * 0.55))
  const room = available - minBoard
  const minSheet = sheet ? Math.min(230, Math.floor(available * 0.36)) : 0
  const listWidth = sheet ? clamp(width * 0.23, 298, 440) : clamp(width * 0.28, 320, 435)
  const right = list && !stacked ? size(prefs.list ?? listWidth, 292, room - minSheet) : null
  const remaining = available - (right?.value || 0)
  const left = sheet ? size(prefs.sheet ?? remaining * 0.4, minSheet, remaining - minBoard) : null
  if (right) right.max = room - (left?.value || 0)
  const h = Math.max(0, height - gap)
  const bottom = stacked
    ? size(
        prefs.height ?? h * 0.38,
        Math.min(216, Math.floor(h * 0.36)),
        h - Math.min(300, Math.ceil(h / 2)),
      )
    : null
  return { stacked, sheet: left, list: bottom || right }
}

const key = 'solder-assistant/layout/1'
const $ = (id) => document.getElementById(id)

export function setupLayout(say) {
  const main = document.querySelector('main')
  const scale = $('uiScale')
  const prefs = {}
  let expanded = false
  let restore
  let sizes
  let hasSheet = false
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    for (const k of ['sheet', 'list', 'height'])
      if (Number.isFinite(saved?.[k]) && saved[k] > 0) prefs[k] = saved[k]
    if ([...scale.options].some((o) => o.value === saved?.scale)) scale.value = saved.scale
  } catch {
    // Layout preferences are optional, including on file:// pages.
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ ...prefs, scale: scale.value }))
    } catch {
      say('布局仅在当前页面生效')
    }
  }
  function resize() {
    const sheet = !$('schPanel').hidden
    const list = !$('partsPanel').hidden
    sizes = paneSizes(main.clientWidth, main.clientHeight, sheet, list, prefs)
    main.classList.toggle('stacked', sizes.stacked)
    for (const id of ['sheet', 'list']) {
      const pane = sizes[id]
      const grip = $(id + 'Grip')
      grip.hidden = !pane
      main.style.setProperty('--' + id + '-size', (pane?.value || 0) + 'px')
      main.style.setProperty('--' + id + '-gap', (pane ? gap : 0) + 'px')
      if (!pane) continue
      const horizontal = id === 'list' && sizes.stacked
      grip.setAttribute('aria-orientation', horizontal ? 'horizontal' : 'vertical')
      grip.setAttribute('aria-valuenow', pane.value)
      grip.setAttribute('aria-valuemin', pane.min)
      grip.setAttribute('aria-valuemax', pane.max)
      grip.setAttribute('aria-valuetext', pane.value + ' 像素')
    }
  }
  function render() {
    const sheet = hasSheet && $('switchSheet').checked
    $('schPanel').hidden = !sheet
    $('partsPanel').hidden = !$('switchList').checked
    expanded = !sheet && $('partsPanel').hidden
    main.classList.toggle('expanded', expanded)
    document.body.classList.toggle('with-sheet', sheet)
    document.body.style.setProperty('--ui-scale', Number(scale.value) / 100)
    $('layoutScale').textContent = scale.value + '%'
    $('expand').setAttribute('aria-pressed', expanded)
    $('expandText').textContent = expanded ? '还原布局' : '放大 PCB'
    $('expand').title = expanded ? '还原布局 (M / Esc)' : '放大 PCB 工作区 (M)'
    resize()
  }
  function expand(value = !expanded) {
    if (value) {
      restore = { sheet: $('switchSheet').checked, list: $('switchList').checked }
      $('switchSheet').checked = $('switchList').checked = false
    } else {
      $('switchSheet').checked = restore?.sheet ?? hasSheet
      $('switchList').checked = restore?.list ?? true
      restore = null
    }
    render()
  }
  for (const id of ['sheet', 'list']) {
    const grip = $(id + 'Grip')
    const property = () => (id === 'list' && sizes.stacked ? 'height' : id)
    const direction = id === 'sheet' ? 1 : -1
    let drag
    function adjust(value) {
      const { min, max } = sizes[id]
      if (!sizes.stacked && sizes.sheet && sizes.list) {
        // Hold the opposite divider in place as the board takes the delta.
        const other = id === 'sheet' ? 'list' : 'sheet'
        prefs[other] = sizes[other].value
      }
      prefs[property()] = clamp(value, min, max)
      resize()
    }
    grip.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return
      const axis = property() === 'height' ? 'clientY' : 'clientX'
      drag = { id: e.pointerId, axis, start: e[axis], value: sizes[id].value, property: property() }
      grip.setPointerCapture(e.pointerId)
      grip.classList.add('dragging')
    }
    grip.onpointermove = (e) => {
      if (drag?.id !== e.pointerId || !sizes[id] || drag.property !== property()) return
      adjust(drag.value + (direction * (e[drag.axis] - drag.start) * 100) / Number(scale.value))
    }
    grip.onlostpointercapture = (e) => {
      if (drag?.id !== e.pointerId) return
      drag = null
      grip.classList.remove('dragging')
      save()
    }
    grip.ondblclick = () => {
      delete prefs[property()]
      resize()
      save()
    }
    grip.onkeydown = (e) => {
      const pane = sizes[id]
      const arrows = property() === 'height' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
      const step = (e.shiftKey ? 40 : 10) * direction
      if (e.key === 'Escape') {
        e.stopPropagation()
        return grip.blur()
      }
      if (e.key === 'Home') adjust(pane.min)
      else if (e.key === 'End') adjust(pane.max)
      else if (arrows.includes(e.key)) adjust(pane.value + (e.key === arrows[0] ? -step : step))
      else if (e.key === ' ' || e.key.startsWith('Arrow')) return e.stopPropagation()
      else return
      e.stopPropagation()
      e.preventDefault()
      save()
    }
  }
  $('expand').onclick = () => expand()
  $('switchSheet').onchange = $('switchList').onchange = () => {
    restore = null
    render()
  }
  scale.onchange = () => {
    render()
    save()
  }
  $('resetLayout').onclick = () => {
    for (const name of Object.keys(prefs)) delete prefs[name]
    scale.value = '100'
    restore = null
    expand(false)
    save()
  }
  new ResizeObserver(resize).observe(main)
  render()
  return {
    load(available) {
      hasSheet = available
      $('switchSheet').disabled = !available
      restore = null
      expand(false)
    },
    expand,
    get zoom() {
      return Number(scale.value) / 100
    },
    get expanded() {
      return expanded
    },
    revealList() {
      if (expanded) expand(false)
      $('switchList').checked = true
      render()
    },
  }
}
