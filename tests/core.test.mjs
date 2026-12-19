import { test } from 'node:test'
import assert from 'node:assert/strict'
import { category, groups, finishBoard, progress, csv, matches } from '../src/core.js'
import { readBoard } from '../src/altium.js'
import { readSheet } from '../src/schematic-data.js'
const sample = () =>
  finishBoard({
    w: 10,
    h: 5,
    t: 1.6,
    parts: ['R1', 'R10', 'R3', 'R4', 'C1'].map((ref, i) => ({
      ref,
      mpn: i === 2 ? 'B' : 'A',
      value: '10k',
      foot: '0603',
      x: i,
      y: 0,
      skip: i === 3,
      side: i === 1 ? 'bottom' : 'top',
    })),
  })
test('Exact reference search avoids R1 and R10 collisions', () => {
  assert.deepEqual(
    groups(sample().parts, { query: 'r1' }, new Set())
      .flat()
      .map((x) => x.ref),
    ['R1'],
  )
  assert.equal(
    matches(
      sample().parts.find((p) => p.ref === 'R1'),
      'R1，R3',
    ),
    true,
  )
})
test('Grouping respects category, part number, DNP and filters', () => {
  const b = sample()
  assert.equal(groups(b.parts, {}, new Set()).length, 4)
  assert.equal(
    groups(b.parts, { status: 'todo', type: '电阻', side: 'bottom' }, new Set()).flat()[0].ref,
    'R10',
  )
  assert.equal(groups(b.parts, { group: false }, new Set()).length, 5)
  assert.deepEqual(progress(b, new Set(['R4', 'C1'])), { n: 1, total: 4, percent: 25 })
})
test('Disallow ambiguous progress keys', () => {
  assert.throws(
    () => finishBoard({ ...sample(), parts: [sample().parts[0], sample().parts[0]] }),
    /重复/,
  )
})
test('Classification distinguishes LEDs and diodes', () => {
  assert.equal(category('D1', 'Red LED'), '发光二极管')
  assert.equal(category('D1', '1N4148'), '二极管')
  assert.equal(category('FB5'), '电感 / 磁珠')
})
test('CSV protects spreadsheet formulas and embedded delimiters', () => {
  const b = sample()
  b.parts[0].value = '=A1,"x"'
  assert.ok(csv(b, new Set()).includes('"\'=A1,""x"""'))
})
test('Reject renamed files', async () =>
  assert.rejects(readBoard('x.PcbDoc', new ArrayBuffer(400)), /二进制/))
test('a truncated schematic is not a valid blank cover page', () => {
  assert.throws(() => readSheet('truncated.SchDoc', new ArrayBuffer(1)), /原理图记录/)
})
