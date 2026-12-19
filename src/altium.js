import { Parser } from 'altium-toolkit/parser'
import { PcbScene3dScenePreparator } from 'altium-toolkit/extensions'
import { finishBoard, rad } from './core.js'
const mm = 0.0254
const scalar = (n) => (n || 0) * mm
function pinNumbers(records, count) {
  const ids = []
  for (const r of records || []) {
    if (r.type !== 'pad' || r.sourceStream !== 'Pads6/Data') continue
    const raw = atob(r.rawBase64 || '')
    // Altium 6 binary pad: record type, length-prefixed subrecord, Pascal string.
    const n = raw.charCodeAt(5)
    ids.push(
      raw.charCodeAt(0) === 2 && n + 1 === raw.charCodeAt(1) && n <= 32 ? raw.slice(6, 6 + n) : '',
    )
  }
  return ids.length === count ? ids : []
}
export async function readBoard(name, data) {
  if (!/\.pcbdoc$/i.test(name) || new DataView(data).getUint32(0) !== 0xd0cf11e0)
    throw Error('请选择 AD 保存的二进制 .PcbDoc 文件')
  const doc = Parser.parse({ fileName: name, data }, { extensions: 'full' }).extensions.altium.native
  const pcb = doc.pcb
  if (!pcb?.components) throw Error('文件中没有可读取的 PCB 数据')
  const scene = await PcbScene3dScenePreparator.prepare(doc)
  const { board, detail } = scene
  // Native renderer coordinates are mil, Y down. The viewer uses mm, Y up.
  const X = (x) => scalar(x - board.centerX),
    Y = (y) => scalar(board.centerY - y)
  const pt = (p) => ({ x: X(p.x), y: Y(p.y) })
  const line = (t) => ({ x1: X(t.x1), x2: X(t.x2), y1: Y(t.y1), y2: Y(t.y2), width: scalar(t.width) })
  const arc = (t) => ({
    ...pt(t),
    r: scalar(t.radius),
    a: -t.startAngle * rad,
    b: -t.endAngle * rad,
    width: scalar(t.width),
  })
  const outline = []
  for (const s of board.segments || []) {
    outline.push([X(s.x1), Y(s.y1)])
    if (s.type === 'arc' && s.radius > 0) {
      const x = X(s.cx),
        y = Y(s.cy)
      const a = Math.atan2(Y(s.y1) - y, X(s.x1) - x),
        z = Math.atan2(Y(s.y2) - y, X(s.x2) - x)
      let da = Math.atan2(Math.sin(z - a), Math.cos(z - a))
      if (Math.abs(da) < 1e-7) da = Math.PI * 2
      const n = Math.ceil(Math.abs(da) * 24)
      for (let i = 1; i < n; i++)
        outline.push([
          x + scalar(s.radius) * Math.cos(a + (da * i) / n),
          y + scalar(s.radius) * Math.sin(a + (da * i) / n),
        ])
    }
    outline.push([X(s.x2), Y(s.y2)])
  }
  const b = {
    name,
    w: scalar(board.widthMil),
    h: scalar(board.heightMil),
    t: scalar(board.thicknessMil) || 1.6,
    outline,
    colors: [pcb.appearance3d?.solderMaskTopColor, pcb.appearance3d?.solderMaskBottomColor],
    cutouts: (pcb.regions || [])
      .filter((r) => r.isBoardCutout && r.points?.length > 2)
      .map((r) => r.points.map(pt)),
    tracks: [],
    arcs: [],
    silk: {},
    pads: [],
    parts: [],
    vias: pcb.vias.map((v) => ({ ...pt(v), hole: scalar(v.holeDiameter), diam: scalar(v.diameter) })),
  }
  const bom = new Map(pcb.bomProfile?.components.map((row) => [row.designator, row]))
  const comments = new Map(
    pcb.texts
      .filter((t) => t.isComment && t.text && !/^[.=]/.test(t.text))
      .map((t) => [t.ownerIndex, t.text]),
  )
  const index = new Map()
  for (const c of pcb.components) {
    const info = bom.get(c.designator),
      props = c.parameters || {}
    const value =
      props.Value ||
      props['元件值'] ||
      comments.get(c.componentIndex) ||
      props.Resistance ||
      props.Capacitance ||
      props.Inductance ||
      props.Comment
    const mpn =
      info?.normalizedParameters?.manufacturerPartNumber ||
      props['Manufacturer Part Number'] ||
      props['LCSC Part #'] ||
      c.source ||
      ''
    const p = {
      ref: c.designator.trim(),
      uid: c.provenance?.sourceUniqueId,
      sheet: c.provenance?.sourceHierarchicalPath,
      sourceRef: c.provenance?.sourceDesignator,
      foot: c.pattern,
      mpn,
      value,
      desc: c.description,
      side: /bottom/i.test(c.layer) ? 'bottom' : 'top',
      angle: (360 - c.rotation) % 360,
      ...pt(c),
      skip:
        info?.includeInBom === false ||
        /^(DNP|DNI|NF|不装|不焊|不贴|NOT FITTED)$/i.test(value || '') ||
        /^(1|yes|true)$/i.test(props.DNP || ''),
      pads: [],
      models: [],
      solids: [],
    }
    index.set(c.componentIndex, p)
    b.parts.push(p)
  }
  const pins = pinNumbers(pcb.rawRecords, pcb.pads.length)
  pcb.pads.forEach((pad, i) => {
    const p = index.get(pad.componentIndex),
      bottom = pad.layerId === 32
    const hole = scalar(pad.holeDiameter)
    const obj = {
      ...pt(pad),
      w: scalar(bottom ? pad.sizeBottomX || pad.sizeTopX : pad.sizeTopX),
      h: scalar(bottom ? pad.sizeBottomY || pad.sizeTopY : pad.sizeTopY),
      angle: -(pad.rotation || 0),
      side: hole || pad.layerId === 74 ? 'both' : bottom ? 'bottom' : 'top',
      round: (bottom ? pad.shapeBottom : pad.shapeTop) === 1,
      hole,
      net: pad.netName || '',
      pin: pins[i] || '',
      ref: p?.ref,
    }
    b.pads.push(obj)
    p?.pads.push(obj)
  })
  for (const [id, side] of [
    [1, 'top'],
    [32, 'bottom'],
  ]) {
    const silk = detail.silkscreen[side]
    b.silk[side] = {
      lines: silk.tracks.map(line),
      arcs: silk.arcs.map(arc),
      fills: silk.fills.map(line),
      regions: (silk.regions || []).map((r) => (r.points || []).map(pt)),
      texts: silk.texts
        .filter((t) => t.visible !== false)
        .map((t) => ({
          ...pt(t),
          text: t.value || t.text,
          h: scalar(t.height),
          angle: -(t.rotation || 0),
          mirror: t.mirrored,
        })),
    }
    for (const t of pcb.tracks) if (t.layerId === id) b.tracks.push({ ...line(t), side })
    for (const t of pcb.arcs) if (t.layerId === id) b.arcs.push({ ...arc(t), side })
  }
  const files = [],
    byPayload = new Map(),
    byRef = new Map(b.parts.map((p) => [p.ref, p]))
  for (const l of scene.externalPlacements) {
    const p = byRef.get(l.designator),
      f = l.externalModel
    if (!p || !f?.payloadText || !/^ste?p$/i.test(f.format)) continue
    if (!byPayload.has(f.payloadText)) {
      byPayload.set(f.payloadText, files.length)
      files.push({ name: f.name, text: f.payloadText })
    }
    const tr = l.modelTransform || {},
      a = tr.rotationDeg || {},
      off = tr.offsetMil || {}
    p.models.push({
      file: byPayload.get(f.payloadText),
      x: scalar(l.positionMil.x),
      y: -scalar(l.positionMil.y),
      angle: -(l.rotationDeg || 0),
      rx: -(a.x || 0),
      ry: -(a.y || 0),
      rz: -(a.z || 0),
      dx: scalar(off.x ?? tr.dxMil),
      dy: -scalar(off.y ?? tr.dyMil),
      dz: scalar(off.z ?? tr.dzMil),
    })
  }
  for (const body of pcb.componentBodies || []) {
    const p = index.get(body.componentIndex),
      g = body.staticGeometry
    if (!p || g?.kind !== 'extruded-polygon' || !(g.verticesMil?.length >= 3) || !(g.heightMil > 0))
      continue
    p.solids.push({
      points: g.verticesMil.map(pt),
      color: body.bodyColor?.hex || '#444448',
      z: scalar(g.minZMil),
      h: scalar(g.heightMil),
    })
  }
  return { board: finishBoard(b), files }
}
