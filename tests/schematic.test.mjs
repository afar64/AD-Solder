import test from 'node:test'
import assert from 'node:assert/strict'
import { schematicSymbols } from '../src/schematic-data.js'
import { Schematic } from '../src/schematic.js'

function fixture(extra = {}) {
  return {
    sheet: { width: 1000, height: 800 },
    ownership: { records: [{ recordType: '1', recordIndex: 12, uniqueId: 'A' }] },
    components: [{ designator: 'X1', uniqueId: 'A', x: 150, y: 700 }],
    pins: [
      { ownerIndex: '11', x: 135, y: 200, length: 20, orientation: 'left' },
      { ownerIndex: '11', x: 165, y: 200, length: 20, orientation: 'right' },
    ],
    ...extra,
  }
}

const dimensions = ({ x, y, w, h }) => [x, y, w, h]

test('a remote library anchor is excluded from the symbol and its click target', () => {
  const sheet = fixture({
    lines: [
      { ownerIndex: 11, x1: 135, y1: 190, x2: 165, y2: 210 },
      { ownerIndex: 11, x1: 135, y1: 190, x2: 165, y2: 790, hidden: true },
      { ownerIndex: 12, x1: 135, y1: 190, x2: 900, y2: 700 },
      { x1: 135, y1: 190, x2: 150, y2: 700 },
    ],
    texts: [{ ownerIndex: 11, x: 150, y: 700, text: 'Value' }],
  })
  const symbols = schematicSymbols(sheet)
  assert.deepEqual(dimensions(symbols[0]), [150, 600, 80, 30])
  const at = (x, y) => Schematic.prototype.at.call({ sheet: { symbols } }, { x, y })
  assert.equal(at(150, 600).ref, 'X1')
  assert.equal(at(150, 350), undefined)
  assert.equal(at(150, 100), undefined)
})

test('vertical pin ends and the actual body set both axes, regardless of origin', () => {
  const sheet = fixture({
    pins: [
      { ownerIndex: 11, x: 300, y: 220, length: 20, orientation: 'top' },
      { ownerIndex: 11, x: 300, y: 180, length: 10, orientation: 'bottom' },
    ],
    rectangles: [{ ownerIndex: 11, x: 270, y: 180, width: 60, height: 40 }],
  })
  assert.deepEqual(dimensions(schematicSymbols(sheet)[0]), [300, 595, 70, 80])
})

test('pinless symbols use their own graphics, then fall back to the anchor', () => {
  const sheet = fixture({
    pins: [],
    polygons: [
      {
        ownerIndex: 11,
        points: [
          { x: 20, y: 60 },
          { x: 70, y: 100 },
        ],
      },
    ],
  })
  assert.deepEqual(dimensions(schematicSymbols(sheet)[0]), [45, 720, 60, 50])
  sheet.polygons = []
  assert.deepEqual(dimensions(schematicSymbols(sheet)[0]), [150, 100, 23, 23])
})

test('shallow arcs do not extend highlights to their distant circle centres', () => {
  const sheet = fixture({
    arcs: [{ ownerIndex: 11, x: 150, y: 0, radius: 200, startAngle: 95, endAngle: 85 }],
  })
  const [symbol] = schematicSymbols(sheet)
  assert.equal(symbol.w, 80)
  assert.equal(symbol.h, 23)
  assert.ok(Math.abs(symbol.y - 600) < 1)
})

test('duplicate source IDs cannot join distant symbols into a single box', () => {
  const sheet = fixture()
  sheet.ownership.records.push({ recordType: '1', recordIndex: 14, uniqueId: 'A' })
  sheet.pins.push({ ownerIndex: 13, x: 900, y: 750, length: 10, orientation: 'left' })
  assert.deepEqual(dimensions(schematicSymbols(sheet)[0]), [150, 100, 23, 23])
})
