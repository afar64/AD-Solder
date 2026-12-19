import { Parser } from 'altium-toolkit/parser'
import { SchematicSvgRenderer } from 'altium-toolkit/extensions'

// A shallow arc may have a distant centre. Bound its endpoints and just
// the cardinal extrema covered by the sweep, not the entire parent circle.
function addCurve(curve, add) {
  const { x, y, startAngle, endAngle } = curve
  const rx = curve.radiusX ?? curve.radius
  const ry = curve.radiusY ?? rx
  if (
    !Number.isFinite(startAngle) ||
    !Number.isFinite(endAngle) ||
    Math.abs(endAngle - startAngle) >= 360
  ) {
    add(curve, x - rx, y - ry)
    add(curve, x + rx, y + ry)
    return
  }
  const low = Math.min(startAngle, endAngle)
  const high = Math.max(startAngle, endAngle)
  const angles = [low, high]
  for (let i = 0; i < 4; i++) {
    const angle = 90 * (Math.ceil(low / 90) + i)
    if (angle < high) angles.push(angle)
  }
  for (const angle of angles) {
    const a = (angle * Math.PI) / 180
    const t = Math.atan2(rx * Math.sin(a), ry * Math.cos(a))
    add(curve, x + rx * Math.cos(t), y + ry * Math.sin(t))
  }
}

// The library insertion point can be far outside the visible symbol.
// Accumulate body primitives and pin ends by owner, in AD coordinates.
// Wires, designators and long value labels must not enlarge the click target.
export function schematicSymbols(s) {
  const owners = new Map()
  const bounds = new Map()
  for (const r of s.ownership.records) {
    if (r.recordType !== '1' || !r.uniqueId) continue
    // Don't merge geometry across multiple owners with an ambiguous UID.
    const box = { l: Infinity, r: -Infinity, b: Infinity, t: -Infinity }
    owners.set(String(r.recordIndex - 1), box)
    bounds.set(r.uniqueId, bounds.has(r.uniqueId) ? null : box)
  }
  function add(shape, x, y) {
    if (shape.hidden || !Number.isFinite(x) || !Number.isFinite(y)) return
    const box = owners.get(String(shape.ownerIndex))
    if (!box) return
    box.l = Math.min(box.l, x)
    box.r = Math.max(box.r, x)
    box.b = Math.min(box.b, y)
    box.t = Math.max(box.t, y)
  }
  for (const p of s.pins || []) {
    const dx = p.orientation === 'left' ? -p.length : p.orientation === 'right' ? p.length : 0
    const dy = p.orientation === 'top' ? p.length : p.orientation === 'bottom' ? -p.length : 0
    add(p, p.x, p.y)
    add(p, p.x + dx, p.y + dy)
  }
  for (const line of s.lines || []) {
    add(line, line.x1, line.y1)
    add(line, line.x2, line.y2)
  }
  for (const shapes of [s.rectangles, s.roundedRectangles]) {
    for (const rect of shapes || []) {
      add(rect, rect.x, rect.y)
      add(rect, rect.x + rect.width, rect.y + rect.height)
    }
  }
  for (const polygon of s.polygons || []) {
    for (const p of polygon.points || []) add(polygon, p.x, p.y)
  }
  for (const shape of s.ellipses || []) addCurve(shape, add)
  for (const arc of s.arcs || []) addCurve(arc, add)
  for (const pie of s.pies || []) {
    add(pie, pie.x, pie.y)
    addCurve(pie, add)
  }
  return s.components.map((c) => {
    const box = bounds.get(c.uniqueId)
    const { l, r, b, t } = box && box.l <= box.r ? box : { l: c.x, r: c.x, b: c.y, t: c.y }
    return {
      uid: c.uniqueId,
      ref: c.designator,
      value: c.value,
      x: (l + r) / 2,
      y: s.sheet.height - (b + t) / 2,
      w: Math.max(23, r - l + 10),
      h: Math.max(23, t - b + 10),
    }
  })
}

export function readSheet(fileName, data) {
  const doc = Parser.parse({ fileName, data }, { extensions: 'full' }).extensions.altium.native
  const s = doc.schematic
  // The toolkit supplies default page dimensions even for empty input. An
  // authored page has source records, including covers with no components.
  if (!s?.sheet || !s.ownership?.records?.length) throw Error('缺少可读原理图记录')
  const w = s.sheet.width,
    h = s.sheet.height
  const symbols = schematicSymbols(s)
  const markup = SchematicSvgRenderer.render(doc)
  const svg = markup.slice(markup.indexOf('<svg '), markup.lastIndexOf('</svg>') + 6)
  if (!svg.startsWith('<svg ') || !w || !h) throw Error('无效的原理图尺寸')
  return { name: fileName, w, h, symbols, svg }
}
