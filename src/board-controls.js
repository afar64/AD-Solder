import { MathUtils, Quaternion, Vector3 } from 'three'

// Rotate around screen axes, including through the edge of the PCB. A fixed
// world-up orbit clamps vertical motion and cannot flip a board end over end.
export function orbit(camera, target, horizontal, vertical) {
  const angle = Math.hypot(horizontal, vertical)
  if (!angle) return
  const axis = new Vector3(-vertical, -horizontal, 0).normalize().applyQuaternion(camera.quaternion)
  const turn = new Quaternion().setFromAxisAngle(axis, angle)
  camera.position.sub(target).applyQuaternion(turn).add(target)
  camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion).applyQuaternion(turn).normalize()
  camera.lookAt(target)
  camera.updateMatrixWorld()
}

export function pan(camera, target, width, dx, dy) {
  const unit = (camera.right - camera.left) / (width * camera.zoom)
  const delta = new Vector3(-dx * unit, dy * unit, 0).applyQuaternion(camera.quaternion)
  camera.position.add(delta)
  target.add(delta)
}

export function zoomAt(camera, target, width, factor, x = 0, y = 0) {
  const previous = camera.zoom
  camera.zoom = MathUtils.clamp(previous * factor, 0.18, 120)
  const k = 1 - camera.zoom / previous
  pan(camera, target, width, x * k, y * k)
}

export function bindBoardControls(viewer, pick, hover) {
  const canvas = viewer.renderer.domElement
  const pointers = new Map()
  let drag
  const stop = () => {
    viewer.spin(false)
    hover(null)
  }
  const zoom = (f, x, y) => {
    const rect = canvas.getBoundingClientRect()
    viewer.zoom(
      f,
      ((x - rect.left) / rect.width - 0.5) * viewer.width,
      ((y - rect.top) / rect.height - 0.5) * viewer.height,
    )
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (!viewer.board) return
      stop()
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewer.height : 1)
      zoom(Math.exp(-MathUtils.clamp(delta, -250, 250) * 0.0018), e.clientX, e.clientY)
    },
    { passive: false },
  )
  canvas.addEventListener('pointerdown', (e) => {
    if (!viewer.board) return
    stop()
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, e)
    const rotate =
      viewer.s.mode === '3d' &&
      ((e.button === 0 && !e.shiftKey && !e.ctrlKey) || (e.button === 2 && e.shiftKey))
    drag = { rotate, moved: pointers.size > 1, pick: e.button === 0, x: e.clientX, y: e.clientY }
    canvas.style.cursor = rotate ? 'grabbing' : 'move'
  })
  canvas.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId)
    if (!last) {
      if (!e.buttons && e.pointerType !== 'touch' && viewer.board) {
        const part = viewer.hit(e)
        canvas.style.cursor = part ? 'pointer' : viewer.s.mode === '2d' ? 'move' : 'grab'
        hover(part, e)
      }
      return
    }
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return
    drag.moved = true
    const rect = canvas.getBoundingClientRect()
    const dx = ((e.clientX - last.clientX) * viewer.width) / rect.width,
      dy = ((e.clientY - last.clientY) * viewer.height) / rect.height
    pointers.set(e.pointerId, e)
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((p) => p !== e)
      const dist = (p) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY)
      if (dist(last) > 1 && dist(e) > 1)
        zoom(
          dist(e) / dist(last),
          (other.clientX + last.clientX) / 2,
          (other.clientY + last.clientY) / 2,
        )
      viewer.pan(dx / 2, dy / 2)
    } else if (drag.rotate) {
      const k = Math.PI / Math.max(160, Math.min(viewer.width, viewer.height) * 0.75)
      viewer.turn(dx * k, dy * k)
    } else viewer.pan(dx, dy)
  })
  const release = (e) => {
    if (!pointers.delete(e.pointerId)) return
    if (
      e.type === 'pointerup' &&
      drag.pick &&
      !drag.moved &&
      Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4
    )
      pick(viewer.hit(e))
    if (!pointers.size) {
      drag = null
      canvas.style.cursor = viewer.s.mode === '2d' ? 'move' : 'grab'
    }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(type, release)
  canvas.addEventListener('pointerleave', () => hover(null))
  canvas.addEventListener('dblclick', (e) => {
    if (e.button !== 0 || !viewer.board) return
    const part = viewer.hit(e)
    if (part) viewer.focus([part])
    else viewer.fit()
  })
}
