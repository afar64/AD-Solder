import { linkSheets } from './project.js'
const ns = 'http://www.w3.org/2000/svg'
const $ = (id) => document.getElementById(id)
const elements = new Set(
  'svg g defs clipPath marker path line circle ellipse rect text tspan polyline polygon use image pattern title'.split(
    ' ',
  ),
)
const attrs = new Set(
  'id class viewBox x y width height x1 x2 y1 y2 d rx ry r cx cy points transform fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity opacity fill-opacity fill-rule vector-effect clip-path clip-rule font-family font-size font-weight font-style text-anchor dominant-baseline text-decoration preserveAspectRatio marker-start marker-mid marker-end markerWidth markerHeight refX refY orient href'.split(
    ' ',
  ),
)

// Build a fresh SVG tree from a strict drawing-only subset. No event handlers,
// external references, stylesheets, scripts or HTML from project data.
export function drawing(markup) {
  const xml = markup.replace(
    /^<svg /,
    '<svg xmlns="' + ns + '" xmlns:xlink="http://www.w3.org/1999/xlink" ',
  )
  const source = new DOMParser().parseFromString(xml, 'image/svg+xml')
  if (source.documentElement.localName !== 'svg') throw Error('原理图矢量数据不完整')
  function safe(node) {
    if (node.nodeType === 3) return document.createTextNode(node.textContent)
    if (!elements.has(node.localName)) return null
    const clone = document.createElementNS(ns, node.localName)
    for (const a of node.attributes) {
      const name = a.localName,
        v = a.value
      if (!attrs.has(name)) continue
      if (
        name === 'href' &&
        !/^#[\w-]+$/.test(v) &&
        !(
          node.localName === 'image' &&
          /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(v)
        )
      )
        continue
      if (/url\s*\(|\\|\/\*/i.test(v) && !/^url\(#[\w-]+\)$/.test(v)) continue
      clone.setAttribute(name, v)
    }
    for (const child of node.childNodes) {
      const next = safe(child)
      if (next) clone.append(next)
    }
    return clone
  }
  return safe(source.documentElement)
}
export class Schematic {
  constructor(pick, say) {
    this.host = $('schematic')
    this.observer = new ResizeObserver(() => {
      if (!this.svg || !this.host.clientWidth || !this.host.clientHeight) return
      if (this.tracking) this.frame(this.tracking)
      else this.draw()
    })
    this.observer.observe(this.host)
    this.pick = pick
    this.say = say
    this.host.addEventListener(
      'wheel',
      (e) => {
        if (!this.svg) return
        e.preventDefault()
        const p = this.point(e)
        this.zoom(e.deltaY < 0 ? 1.25 : 0.8, p)
      },
      { passive: false },
    )
    this.host.onpointerdown = (e) => {
      if (!this.svg) return
      this.drag = { x: e.clientX, y: e.clientY, cx: this.x, cy: this.y }
      this.host.setPointerCapture(e.pointerId)
    }
    this.host.onpointermove = (e) => {
      if (!this.svg) return
      const d = this.drag
      if (!d) {
        const sym = this.at(this.point(e))
        this.host.style.cursor = sym ? 'pointer' : 'grab'
        this.host.title = sym ? [sym.ref, sym.value].join(' · ') : ''
        return
      }
      const scale = this.svg.getScreenCTM().a
      this.tracking = null
      this.x = d.cx - (e.clientX - d.x) / scale
      this.y = d.cy - (e.clientY - d.y) / scale
      this.draw()
    }
    this.host.onpointerup = (e) => {
      const d = this.drag
      this.drag = null
      if (!this.svg || !d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
      const sym = this.at(this.point(e))
      if (!sym) return
      if (sym.targets.length !== 1)
        return this.say(
          sym.ref +
            (sym.targets.length ? ' 指向多个物理元件，请按 PCB 位号定位' : ' 没有唯一对应的 PCB 元件'),
        )
      const p = this.parts.get(sym.targets[0])
      if (p) this.pick(p)
    }
    this.host.onpointercancel = () => (this.drag = null)
    $('sheet').onchange = () => this.open(Number($('sheet').value))
    $('schFit').onclick = () => this.fit()
    $('schPlus').onclick = () => this.zoom(1.4)
    $('schMinus').onclick = () => this.zoom(1 / 1.4)
    $('schLink').onclick = () => this.follow(this.active || [], true)
  }
  load(b, done, doneStyle) {
    this.board = b
    this.done = done
    this.doneStyle = doneStyle
    this.parts = new Map(b.parts.map((p) => [p.ref, p]))
    this.active = []
    this.links = linkSheets(b)
    this.sheet = null
    this.svg = null
    this.host.replaceChildren()
    $('sheet').replaceChildren()
    if (!b.sheets?.length) return
    let best = 0,
      score = -1
    b.sheets.forEach((s, i) => {
      const n = s.symbols.filter((x) => x.targets.length).length
      if (n > score) {
        best = i
        score = n
      }
      $('sheet').add(new Option(s.name + ' · ' + n + ' 个匹配', i))
    })
    this.open(best)
  }
  open(i) {
    const sheet = this.board.sheets[i]
    if (!sheet) return
    try {
      this.svg = drawing(sheet.svg)
      this.host.replaceChildren(this.svg)
      this.overlay = document.createElementNS(ns, 'g')
      this.svg.append(this.overlay)
      this.sheet = sheet
      $('sheet').value = i
      this.fit()
      this.mark(this.active)
    } catch (e) {
      this.svg = null
      this.host.textContent = e.message
      this.say(e.message)
    }
  }
  fit() {
    if (!this.svg) return
    this.tracking = null
    this.x = this.sheet.w / 2
    this.y = this.sheet.h / 2
    this.k = 1
    this.draw()
  }
  viewport() {
    const width = this.host.clientWidth || this.sheet.w
    const height = this.host.clientHeight || this.sheet.h
    return { width, height, scale: Math.min(width / this.sheet.w, height / this.sheet.h) }
  }
  draw() {
    // Record the full visible extent so a landscape PNG also contains the
    // top and bottom of a tall on-screen viewport.
    const { width, height, scale } = this.viewport()
    const w = width / (scale * this.k)
    const h = height / (scale * this.k)
    this.svg.setAttribute('viewBox', [this.x - w / 2, this.y - h / 2, w, h].join(' '))
  }
  point(e) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(this.svg.getScreenCTM().inverse())
  }
  zoom(f, p = { x: this.x, y: this.y }) {
    if (!this.svg) return
    this.tracking = null
    const n = Math.max(0.75, Math.min(120, this.k * f))
    this.x = p.x + ((this.x - p.x) * this.k) / n
    this.y = p.y + ((this.y - p.y) * this.k) / n
    this.k = n
    this.draw()
  }
  at(p) {
    return this.sheet.symbols
      .filter((s) => Math.abs(p.x - s.x) <= s.w / 2 + 5 && Math.abs(p.y - s.y) <= s.h / 2 + 5)
      .sort((a, b) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(p.x - b.x, p.y - b.y))[0]
  }
  follow(parts, focus = true) {
    this.active = parts
    if (!this.svg) return
    const hits = parts.flatMap((p) => this.links.get(p.ref) || [])
    if (hits.length && !hits.some((x) => x.sheet === this.sheet))
      this.open(this.board.sheets.indexOf(hits[0].sheet))
    const local = this.mark(parts)
    this.tracking = local.length && focus ? local : null
    if (this.tracking) this.frame(local)
  }
  frame(local) {
    const l = Math.min(...local.map((s) => s.x - s.w / 2)),
      r = Math.max(...local.map((s) => s.x + s.w / 2))
    const t = Math.min(...local.map((s) => s.y - s.h / 2)),
      b = Math.max(...local.map((s) => s.y + s.h / 2))
    this.x = (l + r) / 2
    this.y = (t + b) / 2
    // SVG fits the sheet into the panel. Use the actual panel aspect ratio
    // when framing groups spread vertically across a landscape sheet.
    const { width, height, scale } = this.viewport()
    const focusScale = 0.75 * Math.min(width / (r - l + 120), height / (b - t + 120))
    this.k = Math.max(1, Math.min(25, focusScale / scale))
    this.draw()
  }
  mark(parts) {
    if (!this.svg) return []
    const refs = new Set(parts.map((p) => p.ref))
    const local = []
    this.overlay.replaceChildren()
    for (const s of this.sheet.symbols) {
      const selected = s.targets.some((r) => refs.has(r))
      // A shared symbol is not proof that every physical part was soldered.
      const finished =
        s.targets.length === 1 && this.done.has(s.targets[0]) && this.doneStyle !== 'original'
      if (!selected && !finished) continue
      if (selected) local.push(s)
      const ink = this.doneStyle === 'dim' ? '#334155' : '#029269'
      const rect = document.createElementNS(ns, 'rect')
      const at = {
        x: s.x - s.w / 2 - 3,
        y: s.y - s.h / 2 - 3,
        width: s.w + 6,
        height: s.h + 6,
        rx: 3,
        stroke: selected ? '#fa6705' : ink,
        'stroke-width': selected ? 2.8 : 1.3,
        'vector-effect': 'non-scaling-stroke',
        fill: finished ? ink : '#ffb300',
        'fill-opacity': finished ? 0.3 : 0.22,
      }
      if (selected) at['data-ref'] = s.ref
      if (finished) at['data-done-ref'] = s.targets[0]
      for (const [k, v] of Object.entries(at)) rect.setAttribute(k, v)
      if (selected) this.overlay.append(rect)
      else this.overlay.prepend(rect)
    }
    $('schCount').textContent = refs.size
      ? local.length
        ? '已定位 ' + local.length + ' 个符号'
        : '本页无匹配'
      : '已关联 ' + this.links.size + ' / ' + this.board.parts.length + ' 件'
    return local
  }
  async composite(blob, parts) {
    if (!this.svg) throw Error('没有原理图')
    const canvas = document.createElement('canvas')
    canvas.width = 1800
    canvas.height = 920
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#f3f6fb'
    ctx.fillRect(0, 0, 1800, 920)
    ctx.fillStyle = '#1b3455'
    ctx.font = 'bold 24px Microsoft YaHei, sans-serif'
    ctx.fillText(this.sheet.name, 28, 45, 810)
    ctx.fillText(this.board.name, 920, 45, 830)
    ctx.fillStyle = '#fffef7'
    ctx.fillRect(20, 70, 855, 780)
    const svg = this.svg.cloneNode(true)
    const style = getComputedStyle(this.svg)
    for (const el of svg.querySelectorAll('*')) {
      for (const key of ['fill', 'stroke']) {
        const v = el.getAttribute(key)
        if (v?.startsWith('var('))
          el.setAttribute(key, style.getPropertyValue(v.slice(4, -1)).trim() || '#1f3266')
      }
    }
    svg.querySelector('.sheet-backdrop')?.setAttribute('fill', '#fffef7')
    svg.querySelectorAll('.sheet-frame,.sheet-zone-separator').forEach((e) => {
      e.setAttribute('stroke', '#826734')
      e.setAttribute('fill', 'none')
    })
    svg.setAttribute('width', 1710)
    svg.setAttribute('height', 1560)
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }),
    )
    const img = new Image()
    try {
      img.src = url
      await img.decode()
      ctx.drawImage(img, 20, 70, 855, 780)
    } finally {
      URL.revokeObjectURL(url)
    }
    const pcb = await createImageBitmap(blob),
      k = Math.min(885 / pcb.width, 780 / pcb.height)
    ctx.fillStyle = '#172536'
    ctx.fillRect(895, 70, 885, 780)
    ctx.drawImage(
      pcb,
      895 + (885 - pcb.width * k) / 2,
      70 + (780 - pcb.height * k) / 2,
      pcb.width * k,
      pcb.height * k,
    )
    pcb.close()
    ctx.fillStyle = '#304768'
    ctx.font = '20px Microsoft YaHei, sans-serif'
    ctx.fillText(
      parts.length
        ? '已选   ' + parts.map((p) => p.ref).join(' · ') + '    /    ' + parts[0].value
        : '整板',
      28,
      891,
      940,
    )
    ctx.fillText($('modelStatus').textContent, 1020, 891, 745)
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  }
}
