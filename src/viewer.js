import * as T from 'three'
import { bindBoardControls, orbit, pan, zoomAt } from './board-controls.js'
import { substrate } from './board.js'
import { geometry, partGroup, mount, styleMaterial } from './packages.js'
import { rad } from './core.js'

export class Viewer {
  constructor(host, pick, hover) {
    this.host = host
    const renderer = (this.renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    }))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    // The board and lights stay fixed while the camera orbits. Rebuild the
    // depth texture on geometry, visibility or light-side changes only.
    renderer.shadowMap.autoUpdate = false
    const canvas = renderer.domElement
    canvas.id = 'scene'
    this.cover = document.createElement('canvas')
    this.cover.id = 'overlay'
    host.append(canvas, this.cover)
    const scene = (this.scene = new T.Scene())
    const camera = (this.camera = new T.OrthographicCamera(-40, 40, 30, -30, 0.01, 5000))
    camera.position.set(0, 0, 200)
    this.target = new T.Vector3()
    scene.add(new T.HemisphereLight(0xeef6ff, 0xf2f1f6, 1.65))
    const key = (this.key = new T.DirectionalLight(0xfff2d9, 2.28))
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.bias = -0.00012
    key.shadow.normalBias = 0.025
    key.shadow.radius = 2
    scene.add(key)
    const fill = new T.DirectionalLight(0xcfe6ff, 1.2)
    fill.position.set(45, -45, -65)
    scene.add(fill)
    this.s = {
      silk: true,
      copper: true,
      mode: '3d',
      display: 'all',
      doneStyle: 'highlight',
      mask: '',
      tags: false,
      showSkip: false,
      ghost: false,
    }
    this.active = []
    this.preview = []
    this.done = new Set()
    this.byRef = new Map()
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
    bindBoardControls(this, pick, hover)
  }
  release() {
    if (!this.board) return
    this.scene.remove(this.root)
    const used = new Set()
    this.root.traverse((o) => {
      for (const v of [o.geometry, o.material?.map, o.material])
        if (v && !used.has(v)) {
          used.add(v)
          v.dispose()
        }
    })
    this.byRef.clear()
  }
  load(board, done) {
    this.spin(false)
    this.release()
    this.board = board
    this.done = done
    this.active = []
    this.preview = []
    this.root = new T.Group()
    this.pcb = substrate(board, this.s)
    this.root.add(this.pcb)
    for (const p of board.parts) {
      const obj = partGroup(p, board)
      this.root.add(obj)
      this.byRef.set(p.ref, { p, obj, loaded: 0 })
    }
    this.scene.add(this.root)
    const r = (this.radius = Math.hypot(board.w, board.h))
    const sc = this.key.shadow.camera
    Object.assign(sc, {
      left: -r * 0.6,
      right: r * 0.6,
      top: r * 0.6,
      bottom: -r * 0.6,
      near: 0.1,
      far: r * 5,
    })
    sc.updateProjectionMatrix()
    this.camera.far = r * 15 + 500
    this.resize()
    this.preset(this.s.mode === '3d' ? 'iso' : 'top')
    this.update()
  }
  addModel(i, meshes) {
    const g = geometry(meshes)
    for (const entry of this.byRef.values()) {
      for (const t of entry.p.models)
        if (t.file === i) {
          mount(entry.obj, t, g)
          entry.loaded++
          // Components with an origin at pin 1 may have no pad-based centre.
          if (!entry.p.pads.length) {
            const box = new T.Box3().setFromObject(entry.obj.children.at(-1))
            if (!box.isEmpty()) {
              const c = box.getCenter(new T.Vector3())
              entry.p.x = c.x
              entry.p.y = c.y
              entry.p.w = box.max.x - box.min.x
              entry.p.h = box.max.y - box.min.y
              entry.p.angle = 0
            }
          }
        }
    }
    this.update()
  }
  modelInfo(p) {
    const n = this.byRef.get(p.ref)?.loaded || 0
    if (n > 0) return n === p.models.length ? 'STEP 实体' : '部分 STEP'
    if (p.solids.length) return 'AD 实体轮廓'
    if (p.skip && p.pads.length < 2) return '焊盘'
    return '估算封装'
  }
  resize() {
    if (!this.board) return
    const { clientWidth: w, clientHeight: h } = this.host
    if (!w || !h) return
    this.width = w
    this.height = h
    // Preserve pixel density when zooming the entire interface in WebView2.
    const scale = this.host.getBoundingClientRect().width / w
    this.renderer.setDrawingBufferSize(w, h, Math.min(2, devicePixelRatio * scale))
    this.cover.width = this.renderer.domElement.width
    this.cover.height = this.renderer.domElement.height
    const hw = Math.max(this.board.w * 1.18, (this.board.h * 1.25 * w) / h) / 2,
      hh = (hw * h) / w
    Object.assign(this.camera, { left: -hw, right: hw, top: hh, bottom: -hh })
    this.camera.updateProjectionMatrix()
    this.request()
  }
  get side() {
    return this.camera.position.z >= this.target.z ? 'top' : 'bottom'
  }
  preset(which, side = 'top') {
    this.spin(false)
    const camera = this.camera
    const r = this.radius * 2 + 60
    this.target.set(0, 0, 0)
    camera.up.set(0, 1, 0)
    camera.position.set(0, 0, which === 'bottom' ? -r : r)
    if (which === 'iso' && this.s.mode === '3d') {
      camera.position
        .set(0.31, -0.8, side === 'bottom' ? -1 : 1)
        .normalize()
        .multiplyScalar(r)
    }
    this.fit()
  }
  fit() {
    this.camera.zoom = 1
    this.camera.position.sub(this.target)
    this.target.set(0, 0, 0)
    this.reframe()
  }
  zoom(k, x, y) {
    zoomAt(this.camera, this.target, this.width, k, x, y)
    this.reframe()
  }
  pan(dx, dy) {
    pan(this.camera, this.target, this.width, dx, dy)
    this.reframe()
  }
  turn(dx, dy) {
    if (this.s.mode !== '3d') return
    orbit(this.camera, this.target, dx, dy)
    this.request()
  }
  spin(enabled) {
    if (this.spinning === enabled) return
    this.spinning = enabled
    this.onSpin?.(enabled)
    cancelAnimationFrame(this.spinFrame)
    if (!enabled) return
    let prev = performance.now()
    const tick = (now) => {
      this.turn(Math.min(64, now - prev) * 0.00055, 0)
      prev = now
      this.spinFrame = requestAnimationFrame(tick)
    }
    this.spinFrame = requestAnimationFrame(tick)
  }
  reframe() {
    this.camera.updateProjectionMatrix()
    this.camera.lookAt(this.target)
    this.camera.updateMatrixWorld()
    this.request()
  }
  rotate() {
    const axis = this.camera.position.clone().sub(this.target).normalize()
    this.spin(false)
    this.camera.up
      .set(0, 1, 0)
      .applyQuaternion(this.camera.quaternion)
      .applyAxisAngle(axis, -Math.PI / 2)
    this.reframe()
  }
  focus(parts) {
    if (!parts.length) return
    this.spin(false)
    if (!parts.some((p) => p.side === this.side)) this.preset(parts[0].side)
    const target = new T.Box3()
    for (const p of parts) {
      const r = Math.max(p.w, p.h) * 0.65
      target.expandByPoint(new T.Vector3(p.x - r, p.y - r, 0))
      target.expandByPoint(new T.Vector3(p.x + r, p.y + r, 0))
    }
    let c = target.getCenter(new T.Vector3()),
      s = target.getSize(new T.Vector3())
    this.camera.position.sub(this.target).add(c)
    this.target.copy(c)
    this.camera.zoom = Math.max(
      0.2,
      Math.min(
        36,
        (this.camera.right * 1.3) / Math.max(7, s.x),
        (this.camera.top * 1.3) / Math.max(7, s.y),
      ),
    )
    this.reframe()
  }
  hit(event) {
    if (!this.board) return null
    const rect = this.host.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(
      new T.Vector2(
        (2 * (event.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (event.clientY - rect.top)) / rect.height,
      ),
      this.camera,
    )
    if (this.s.mode === '3d') {
      const hits = ray.intersectObjects(this.visible, true)
      for (const h of hits) {
        let o = h.object,
          ref,
          ok = true
        while (o) {
          if (!o.visible) ok = false
          if (o.userData.ref) ref = o.userData.ref
          o = o.parent
        }
        if (ok && ref && this.byRef.get(ref).p.side === this.side) return this.byRef.get(ref).p
      }
    }
    const z = ((this.side === 'top' ? 1 : -1) * this.board.t) / 2
    const q = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), -z), new T.Vector3())
    if (!q) return null
    let nearest = null,
      area = Infinity
    for (const p of this.board.parts) {
      if (p.side !== this.side) continue
      const a = p.angle * rad,
        x = q.x - p.x,
        y = q.y - p.y
      if (
        Math.abs(x * Math.cos(a) + y * Math.sin(a)) <= p.w / 2 + 0.15 &&
        Math.abs(y * Math.cos(a) - x * Math.sin(a)) <= p.h / 2 + 0.15 &&
        p.w * p.h < area
      ) {
        area = p.w * p.h
        nearest = p
      }
    }
    return nearest
  }
  update(surface = false) {
    this.renderer.shadowMap.needsUpdate = true
    if (surface) this.pcb.refresh()
    const s = this.s,
      flat = s.mode === '2d'
    const selected = new Set(this.preview.length ? this.preview : this.active)
    this.visible = []
    for (const { p, obj } of this.byRef.values()) {
      const done = this.done.has(p.ref)
      const allowed =
        (!p.skip || s.showSkip) &&
        (s.display === 'all' || (s.display === 'todo' && !done) || (s.display === 'done' && done))
      obj.visible = !flat && allowed
      if (!obj.visible) continue
      this.visible.push(obj)
      const mark = selected.has(p)
      const ghost = s.ghost && !mark && selected.size > 0
      obj.traverse((o) => styleMaterial(o.material, done && s.doneStyle, mark, ghost))
    }
    this.request()
  }
  request() {
    if (this.frame || !this.board) return
    this.frame = requestAnimationFrame(() => {
      this.frame = null
      this.draw()
    })
  }
  project(x, y, z) {
    const q = new T.Vector3(x, y, z).project(this.camera)
    return [((1 + q.x) * this.width) / 2, ((1 - q.y) * this.height) / 2]
  }
  draw() {
    const sign = this.side === 'top' ? 1 : -1
    if (sign !== this.lightSide) {
      this.lightSide = sign
      this.renderer.shadowMap.needsUpdate = true
    }
    this.key.position.set(-0.44, 0.6, 1.6 * sign).multiplyScalar(this.radius)
    this.renderer.render(this.scene, this.camera)
    const c = this.cover.getContext('2d')
    c.setTransform(this.cover.width / this.width, 0, 0, this.cover.height / this.height, 0, 0)
    c.clearRect(0, 0, this.width, this.height)
    const selected = new Set(this.preview.length ? this.preview : this.active)
    const z = sign * (this.board.t / 2 + 0.03)
    const tags = [],
      flat = this.s.mode === '2d'
    for (const { p, obj } of this.byRef.values()) {
      const mark = selected.has(p),
        done = this.done.has(p.ref)
      if (p.side !== this.side) continue
      const show =
        (!p.skip || this.s.showSkip) &&
        (this.s.display === 'all' ||
          (this.s.display === 'todo' && !done) ||
          (this.s.display === 'done' && done))
      if (!mark && (!show || (!flat && !this.s.tags && !done))) continue
      const x = p.x,
        y = p.y,
        a = p.angle * rad
      const [cx, cy] = this.project(x, y, z)
      const dx = p.w / 2 + 0.18,
        dy = p.h / 2 + 0.18
      const corners = [
        [-dx, -dy],
        [dx, -dy],
        [dx, dy],
        [-dx, dy],
      ].map(([u, v]) =>
        this.project(x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a), z),
      )
      const minY = Math.min(...corners.map((t) => t[1]))
      const finish = done && show && this.s.doneStyle
      const dim = finish === 'dim'
      const color = mark ? '#ffbd48' : dim ? '#9fadc1' : done ? '#4df0b8' : '#dcf6ff'
      if (mark || flat) {
        c.beginPath()
        for (const v of corners) c.lineTo(...v)
        c.closePath()
        if (flat && (dim || finish === 'highlight')) {
          c.fillStyle = dim ? '#081526c9' : '#00ea9c85'
          c.fill()
        } else if (mark && (!finish || finish === 'original')) {
          c.fillStyle = '#ffa5073b'
          c.fill()
        }
        c.strokeStyle = color
        c.lineWidth = mark ? 2.3 : 1.1
        c.stroke()
      } else if (finish === 'original' && obj.visible) {
        c.fillStyle = color
        c.beginPath()
        c.arc(cx, cy, 3.8, 0, Math.PI * 2)
        c.fill()
      }
      if (mark || this.s.tags || flat) {
        const y0 = mark ? minY - 14 : cy
        tags.push({ x: cx, y: y0, text: done ? '✓ ' + p.ref : p.ref, mark, color })
      }
    }
    c.font = 'bold 12px Consolas,monospace'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const taken = []
    for (const t of tags.sort((a, b) => b.mark - a.mark)) {
      const w = c.measureText(t.text).width + 11
      let { x, y } = t
      if (x < 0 || x > this.width || y < -18 || y > this.height + 18) continue
      y = Math.max(12, Math.min(this.height - 12, y))
      const conflict = () =>
        taken.some((q) => Math.abs(x - q.x) < (q.w + w) / 2 && Math.abs(y - q.y) < 20)
      if (conflict()) {
        if (!t.mark) continue
        y -= 21
      }
      taken.push({ x, y, w })
      c.fillStyle = t.mark ? t.color : '#0e253ad9'
      c.beginPath()
      c.roundRect(x - w / 2, y - 9, w, 18, 4)
      c.fill()
      c.fillStyle = t.mark ? '#281908' : t.color
      c.fillText(t.text, x, y + 0.5)
    }
    this.onDraw?.(this.side, this.camera.zoom)
  }
  exportImage() {
    this.draw()
    const c = document.createElement('canvas')
    c.width = this.cover.width
    c.height = this.cover.height
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#172536'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(this.renderer.domElement, 0, 0)
    ctx.drawImage(this.cover, 0, 0)
    return new Promise((resolve) => c.toBlob(resolve, 'image/png'))
  }
}
