import * as T from 'three'
import { rad } from './core.js'

function surface(b, side, settings) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(65, 4096 / Math.max(b.w, b.h))
  canvas.width = Math.ceil(b.w * scale)
  canvas.height = Math.ceil(b.h * scale)
  const ctx = canvas.getContext('2d')
  const color = b.colors[side === 'top' ? 0 : 1]
  const mask =
    settings.mask || '#' + (Number.isFinite(color) ? color : 0x146345).toString(16).padStart(6, '0')
  ctx.fillStyle = mask
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.scale(canvas.width / b.w, -canvas.height / b.h)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const line = (t) => {
    ctx.lineWidth = Math.max(0.035, t.width)
    ctx.beginPath()
    ctx.moveTo(t.x1, t.y1)
    ctx.lineTo(t.x2, t.y2)
    ctx.stroke()
  }
  const arc = (t) => {
    if (!(t.r > 0)) return
    ctx.lineWidth = Math.max(0.035, t.width)
    ctx.beginPath()
    ctx.arc(t.x, t.y, t.r, t.a, t.a === t.b ? t.a + Math.PI * 2 : t.b)
    ctx.stroke()
  }
  if (settings.copper) {
    ctx.strokeStyle = settings.mode === '2d' ? '#d896548f' : '#d4eed62c'
    for (const t of b.tracks) if (t.side === side) line(t)
    for (const t of b.arcs) if (t.side === side) arc(t)
  }
  const circle = (x, y, r, col) => {
    if (!(r > 0)) return
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const v of b.vias) {
    circle(v.x, v.y, v.diam / 2, '#d2e3b15e')
    circle(v.x, v.y, v.hole / 2, '#0b1a1d')
  }
  const silk = b.silk[side]
  if (settings.silk) {
    ctx.strokeStyle = ctx.fillStyle = '#f1f4e8'
    silk.lines.forEach(line)
    silk.arcs.forEach(arc)
    for (const f of silk.fills) ctx.fillRect(f.x1, f.y1, f.x2 - f.x1, f.y2 - f.y1)
    for (const points of silk.regions) {
      ctx.beginPath()
      for (const p of points) ctx.lineTo(p.x, p.y)
      ctx.closePath()
      ctx.fill()
    }
    for (const t of silk.texts) {
      if (!t.text || !t.h) continue
      ctx.save()
      ctx.translate(t.x, t.y)
      ctx.rotate(t.angle * rad)
      ctx.scale(t.mirror ? -1 : 1, -1)
      // Draw at a large nominal size to avoid rounding sub-mm font sizes.
      ctx.scale(t.h / 72, t.h / 72)
      ctx.font = '600 96px Arial, sans-serif'
      ctx.fillText(t.text, 0, 0)
      ctx.restore()
    }
  }
  for (const p of b.pads) {
    if ((p.side !== side && p.side !== 'both') || !(p.w > 0 && p.h > 0)) continue
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(p.angle * rad)
    ctx.beginPath()
    ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, p.round ? Math.min(p.w, p.h) / 2 : 0.04)
    ctx.strokeStyle = '#1028198a'
    ctx.lineWidth = 0.14
    ctx.stroke()
    const g = ctx.createLinearGradient(0, -p.h * 0.5, 0, p.h * 0.5)
    g.addColorStop(0, '#cc913e')
    g.addColorStop(0.62, '#f2cc76')
    g.addColorStop(1, '#fff0b8')
    ctx.fillStyle = g
    ctx.fill()
    circle(0, 0, p.hole / 2, '#101c29')
    ctx.restore()
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
export function substrate(b, settings) {
  const group = new T.Group()
  const w = b.w / 2,
    h = b.h / 2
  const points =
    b.outline.length > 2
      ? b.outline
      : [
          [-w, h],
          [w, h],
          [w, -h],
          [-w, -h],
        ]
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
  const holes = new Set()
  for (const p of b.pads) {
    if (!p.hole || holes.size >= 600 || Math.abs(p.x) + p.hole / 2 > w || Math.abs(p.y) + p.hole / 2 > h)
      continue
    const key = [p.x, p.y].join(',')
    if (holes.has(key)) continue
    holes.add(key)
    const hole = new T.Path()
    hole.absarc(p.x, p.y, p.hole / 2, 0, 2 * Math.PI, false)
    shape.holes.push(hole)
  }
  for (const pts of b.cutouts) shape.holes.push(new T.Path(pts.map((p) => new T.Vector2(p.x, p.y))))
  const body = new T.ExtrudeGeometry(shape, { depth: b.t, bevelEnabled: false, curveSegments: 8 })
  body.translate(0, 0, -b.t / 2)
  group.add(new T.Mesh(body, new T.MeshStandardMaterial({ color: 0xc49b56, roughness: 0.7 })))
  const flat = new T.ShapeGeometry(shape, 8)
  const { position, uv } = flat.attributes
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, position.getX(i) / b.w + 0.5, position.getY(i) / b.h + 0.5)
  const mats = []
  for (const side of ['top', 'bottom']) {
    const top = side === 'top'
    const mat = new T.MeshStandardMaterial({
      side: top ? T.FrontSide : T.BackSide,
      roughness: 0.61,
      metalness: 0.07,
    })
    const face = new T.Mesh(flat, mat)
    face.position.z = (top ? 1 : -1) * (b.t / 2 + 0.015)
    face.receiveShadow = true
    group.add(face)
    mats.push([side, mat])
  }
  group.refresh = () => {
    for (const [side, mat] of mats) {
      mat.map?.dispose()
      mat.map = surface(b, side, settings)
      mat.needsUpdate = true
    }
  }
  group.refresh()
  return group
}
