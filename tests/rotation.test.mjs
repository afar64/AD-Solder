import test from 'node:test'
import assert from 'node:assert/strict'
import { OrthographicCamera, Vector3 } from 'three'
import { orbit, pan, zoomAt } from '../src/board-controls.js'

function fixture() {
  const camera = new OrthographicCamera(-50, 50, 40, -40, 0.1, 500)
  const target = new Vector3(11, -14, 1)
  camera.position.copy(target).add(new Vector3(0, 0, 200))
  camera.lookAt(target)
  return { camera, target }
}

test('a vertical drag crosses both poles and returns to the same orientation', () => {
  const { camera, target } = fixture()
  const origin = camera.position.clone()
  for (let i = 0; i < 24; i++) {
    orbit(camera, target, 0, Math.PI / 12)
    assert.ok(Math.abs(camera.position.distanceTo(target) - 200) < 1e-8)
    if (i === 11) assert.ok(camera.position.z < target.z - 199)
  }
  assert.ok(camera.position.distanceTo(origin) < 1e-8)
  assert.ok(camera.up.distanceTo(new Vector3(0, 1, 0)) < 1e-8)
})

test('alternating rotations keep the focused component at the pivot', () => {
  const { camera, target } = fixture()
  for (let n = 0; n < 400; n++) orbit(camera, target, Math.sin(n), Math.cos(n / 12))
  const projected = target.clone().project(camera)
  assert.ok(Math.hypot(projected.x, projected.y) < 1e-8)
  assert.ok(Math.abs(camera.getWorldDirection(new Vector3()).dot(camera.up)) < 1e-8)
})

test('zoom keeps the point under the cursor fixed after rotation and pan', () => {
  const { camera, target } = fixture()
  orbit(camera, target, 1.23, -0.45)
  pan(camera, target, 1000, 18, 57)
  camera.updateMatrixWorld()
  const cursor = new Vector3(0.35, -0.45, 0)
  const point = cursor.clone().unproject(camera)
  for (const factor of [2.1, 1000, 1e-6]) {
    zoomAt(camera, target, 1000, factor, 175, 180)
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    const q = point.clone().project(camera)
    assert.ok(Math.hypot(q.x - cursor.x, q.y - cursor.y) < 1e-8)
    assert.ok(camera.zoom >= 0.18 && camera.zoom <= 120)
  }
})
