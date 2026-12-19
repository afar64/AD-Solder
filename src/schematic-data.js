import { Parser } from 'altium-toolkit/parser'
import { SchematicSvgRenderer } from 'altium-toolkit/extensions'

export function readSheet(fileName, data) {
  const doc = Parser.parse({ fileName, data }, { extensions: 'full' }).extensions.altium.native
  const s = doc.schematic
  // The toolkit supplies default page dimensions even for empty input. An
  // authored page has source records, including covers with no components.
  if (!s?.sheet || !s.ownership?.records?.length) throw Error('缺少可读原理图记录')
  const w = s.sheet.width,
    h = s.sheet.height
  const index = new Map(
    (s.ownership?.records || [])
      .filter((r) => r.recordType === '1')
      .map((r) => [r.uniqueId, String(r.recordIndex - 1)]),
  )
  const pins = new Map()
  for (const pin of s.pins) {
    const id = String(pin.ownerIndex)
    if (!pins.has(id)) pins.set(id, [])
    pins.get(id).push(pin)
  }
  const symbols = s.components.map((c) => {
    const points = pins.get(index.get(c.uniqueId)) || []
    const xs = [c.x],
      ys = [h - c.y]
    for (const p of points) {
      xs.push(
        p.x,
        p.x + (p.orientation === 'left' ? -p.length : p.orientation === 'right' ? p.length : 0),
      )
      ys.push(
        h - p.y,
        h - p.y + (p.orientation === 'top' ? -p.length : p.orientation === 'bottom' ? p.length : 0),
      )
    }
    const l = Math.min(...xs),
      r = Math.max(...xs),
      t = Math.min(...ys),
      b = Math.max(...ys)
    return {
      uid: c.uniqueId,
      ref: c.designator,
      value: c.value,
      x: (l + r) / 2,
      y: (t + b) / 2,
      w: Math.max(23, r - l + 10),
      h: Math.max(23, b - t + 10),
    }
  })
  const markup = SchematicSvgRenderer.render(doc)
  const svg = markup.slice(markup.indexOf('<svg '), markup.lastIndexOf('</svg>') + 6)
  if (!svg.startsWith('<svg ') || !w || !h) throw Error('无效的原理图尺寸')
  return { name: fileName, w, h, symbols, svg }
}
