import assert from 'node:assert/strict'
import fs from 'node:fs'
import { readBoard } from '../src/altium.js'
import { stepReader } from '../src/step.js'
import { Vector3, Box3, Euler } from 'three'
import { rad, progress } from '../src/core.js'
const { board: b, files } = await readBoard(
  'uno.PcbDoc',
  fs.readFileSync(process.argv[2] || 'work/uno.PcbDoc').buffer,
)
assert.equal(b.parts.length, 106)
assert.equal(b.pads.length, 323)
assert.equal(progress(b, new Set()).total, 96)
const r = b.parts.find((p) => p.ref === 'R1')
assert.equal(r.value, '100K R')
assert.equal(r.pads[0].pin, '1')
assert.equal(r.pads[0].net, '+5V/3V3')
const read = await stepReader(
  fs.readFileSync('node_modules/@sunbox/occt-import-js/dist/occt-import-js.wasm'),
)
const assets = files.map((f) => read(f.text))
const parts = b.parts.filter((p) => p.models.length)
assert.equal(parts.length, 95)
let worst = 0
for (const p of parts) {
  const box = new Box3()
  for (const t of p.models) {
    const e = new Euler(t.rx * rad, t.ry * rad, t.rz * rad, 'ZYX')
    for (const m of assets[t.file]) {
      for (let i = 0; i < m.pos.length; i += 3) {
        box.expandByPoint(
          new Vector3()
            .fromArray(m.pos, i)
            .applyEuler(e)
            .add(new Vector3(t.dx, t.dy, t.dz))
            .applyAxisAngle(new Vector3(0, 0, 1), t.angle * rad)
            .add(new Vector3(t.x, t.y, 0)),
        )
      }
    }
  }
  const c = box.getCenter(new Vector3())
  assert.ok(box.max.z > 0 && box.min.z < 4, p.ref + ' Z ' + box.min.z + '..' + box.max.z)
  if (!p.pads.length) continue
  const gap = Math.hypot(c.x - p.x, c.y - p.y)
  worst = Math.max(worst, gap)
  assert.ok(gap < (p.ref === 'J7' ? 1.6 : 0.65), p.ref + ' XY ' + gap)
}
console.log({
  parts: b.parts.length,
  pads: b.pads.length,
  stepParts: parts.length,
  unique: assets.length,
  maxCenterOffsetMm: worst,
})
