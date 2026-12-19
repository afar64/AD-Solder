import * as T from 'three'
import { rad } from './core.js'
const plastic = 0x26292c,
  metal = 0xc5cbd0
function material(color, sheen = false) {
  const m = new T.MeshStandardMaterial({
    color,
    roughness: sheen ? 0.32 : 0.62,
    metalness: sheen ? 0.48 : 0.03,
    side: T.DoubleSide,
  })
  m.userData.baseColor = m.color.clone()
  return m
}

// Several STEP meshes can share a material. Always tint from its original
// colour so repeated selections and undo never accumulate adjustments.
export function styleMaterial(m, finish, selected, ghost) {
  if (!m?.emissive) return
  m.color.copy(m.userData.baseColor)
  if (finish === 'highlight') {
    m.color.multiplyScalar(0.38)
    m.emissive.setHex(0x00b782)
  } else if (finish === 'dim') {
    m.color.multiplyScalar(0.075)
    m.emissive.setHex(0x0e1621)
  } else {
    m.emissive.setHex(selected ? 0xff881c : 0)
  }
  if (m.transparent !== ghost) {
    m.transparent = ghost
    m.needsUpdate = true
  }
  m.opacity = ghost ? 0.22 : 1
  m.depthWrite = !ghost
}
function mesh(parent, g, m, x, y, z) {
  const obj = new T.Mesh(g, m)
  obj.position.set(x, y, z)
  obj.castShadow = true
  obj.receiveShadow = true
  parent.add(obj)
  return obj
}
export function partGroup(p, b) {
  const root = new T.Group(),
    sign = p.side === 'top' ? 1 : -1
  root.position.z = sign * (b.t / 2 + 0.022)
  root.scale.z = sign
  root.userData.ref = p.ref
  const approx = new T.Group()
  root.add(approx)
  if (p.solids.length) {
    for (const s of p.solids) {
      const shape = new T.Shape(s.points.map((v) => new T.Vector2(v.x, v.y)))
      mesh(
        approx,
        new T.ExtrudeGeometry(shape, { depth: s.h, bevelEnabled: false }),
        material(s.color),
        0,
        0,
        s.z,
      )
    }
  } else if (!p.skip || p.pads.length > 1) {
    approx.position.set(p.x, p.y, 0)
    approx.rotation.z = rad * p.angle
    drawPackage(approx, p)
  }
  return root
}
function drawPackage(parent, p) {
  const { w, h } = p
  const box = (x, y, z, a, b, c, col = plastic) =>
    mesh(parent, new T.BoxGeometry(a, b, c), material(col, col === metal), x, y, z + c / 2)
  const cylinder = (x, y, z, r, depth, col) => {
    const obj = mesh(
      parent,
      new T.CylinderGeometry(r, r, depth, 40),
      material(col, col === metal),
      x,
      y,
      z + depth / 2,
    )
    obj.rotation.x = Math.PI / 2
  }
  const leads = () => {
    const a = -p.angle * rad
    for (const pad of p.pads) {
      const x = pad.x - p.x,
        y = pad.y - p.y
      const pin = box(
        x * Math.cos(a) - y * Math.sin(a),
        x * Math.sin(a) + y * Math.cos(a),
        0.01,
        pad.w * 0.83,
        pad.h * 0.85,
        0.25,
        metal,
      )
      pin.rotation.z = (pad.angle - p.angle) * rad
    }
  }
  if (p.category === '芯片') {
    leads()
    const a = w * (p.pads.length <= 8 ? 0.95 : 0.74),
      b = h * (p.pads.length <= 8 ? 0.59 : 0.74)
    box(0, 0, 0.17, a, b, 1.12)
    cylinder(-a * 0.35, -b * 0.34, 1.29, 0.22, 0.016, 0x939495)
    if (a > 5) {
      const c = document.createElement('canvas')
      c.width = 384
      c.height = 160
      const g = c.getContext('2d')
      g.fillStyle = '#d0d1c9'
      g.textAlign = 'center'
      g.font = 'bold 53px monospace'
      g.fillText(p.value.slice(0, 13), 192, 73)
      g.font = '35px monospace'
      g.fillText(p.foot.slice(0, 12), 192, 123)
      const tex = new T.CanvasTexture(c)
      tex.colorSpace = T.SRGBColorSpace
      mesh(
        parent,
        new T.PlaneGeometry(a * 0.84, b * 0.4),
        new T.MeshBasicMaterial({ map: tex, transparent: true }),
        0,
        0,
        1.3,
      )
    }
  } else if (p.foot === 'USB-C') {
    box(0, 0, 0, 7.5, 8.9, 3.2, metal)
    box(-3.76, 0, 0.32, 0.06, 8, 2.56, plastic)
    box(-3.8, 0, 1.26, 0.08, 6, 0.6, metal)
  } else if (p.category === '连接器') {
    box(0, 0, 0, Math.max(w, 2.4), Math.max(h, 2.4), 2.35)
    const a = -p.angle * rad
    for (const pin of p.pads) {
      const x = pin.x - p.x,
        y = pin.y - p.y
      box(
        x * Math.cos(a) - y * Math.sin(a),
        x * Math.sin(a) + y * Math.cos(a),
        -2.4,
        0.58,
        0.58,
        9.9,
        0xe6b864,
      )
    }
  } else if (p.category === '开关 / 按键') {
    leads()
    box(0, 0, 0, w * 0.78, h, 2.4)
    box(0, 0, 2.4, w * 0.75, h * 0.96, 0.22, metal)
    cylinder(0, 0, 2.62, Math.min(w, h) * 0.28, 1.3, plastic)
  } else if (p.category === '晶振') {
    box(0, 0, 0, w * 0.9, h, 0.35)
    box(0, 0, 0.35, w * 0.86, h * 0.9, 0.54, metal)
  } else if (p.pads.length === 2) {
    const tall = h > w,
      len = (tall ? h : w) * 0.77,
      dep = (tall ? w : h) * 0.9
    const height = Math.min(dep * 0.65, 0.9)
    const col =
      { 电容: 0xbe8950, 发光二极管: p.value === 'PWR' ? 0xfd6753 : 0xe7d66b, '电感 / 磁珠': 0x55595b }[
        p.category
      ] || plastic
    const body = new T.Group()
    parent.add(body)
    parent = body
    if (tall) body.rotation.z = Math.PI / 2
    box(0, 0, 0.04, len * 0.72, dep, height, col)
    for (const i of [-1, 1]) box(i * len * 0.4, 0, 0, len * 0.2, dep * 1.015, height + 0.065, metal)
    if (p.category === '二极管') box(-len * 0.25, 0, height + 0.04, len * 0.1, dep, 0.015, 0xdddeda)
  } else box(0, 0, 0, w * 0.84, h * 0.84, 1)
}
export function geometry(meshes) {
  return meshes.map((m) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(m.pos, 3))
    g.setIndex(new T.BufferAttribute(m.idx, 1))
    g.setAttribute('color', new T.BufferAttribute(m.color, 3))
    if (m.normal) g.setAttribute('normal', new T.BufferAttribute(m.normal, 3))
    else g.computeVertexNormals()
    return g
  })
}
export function mount(root, t, geometries) {
  root.children[0].visible = false
  const parent = new T.Group(),
    offset = new T.Group()
  parent.position.set(t.x, t.y, 0)
  parent.rotation.z = t.angle * rad
  offset.position.set(t.dx, t.dy, t.dz)
  offset.rotation.set(t.rx * rad, t.ry * rad, t.rz * rad, 'ZYX')
  const m = material(0xffffff)
  m.vertexColors = true
  for (const g of geometries) mesh(offset, g, m, 0, 0, 0)
  parent.add(offset)
  root.add(parent)
}
