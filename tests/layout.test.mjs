import test from 'node:test'
import assert from 'node:assert/strict'
import { paneSizes } from '../src/layout.js'

test('constrained layouts leave room for the board and restore the requested widths', () => {
  const prefs = { sheet: 580, list: 490, height: 320 }
  for (const width of [1920, 1366, 1011, 1010, 820, 721, 720, 480, 340]) {
    for (const height of [830, 550, 320]) {
      for (const sheet of [true, false]) {
        for (const list of [true, false]) {
          const layout = paneSizes(width, height, sheet, list, prefs)
          assert.equal(!!layout.sheet, sheet)
          assert.equal(!!layout.list, list)
          for (const pane of [layout.sheet, layout.list].filter(Boolean)) {
            assert.ok(pane.min <= pane.value && pane.value <= pane.max)
          }
          const w =
            width -
            (sheet ? layout.sheet.value + 8 : 0) -
            (list && !layout.stacked ? layout.list.value + 8 : 0)
          const h = height - (layout.stacked ? layout.list.value + 8 : 0)
          assert.ok(w >= Math.min(380, width * 0.5) && h >= Math.min(300, height * 0.48))
        }
      }
    }
  }
  const wide = paneSizes(1920, 900, true, true, prefs)
  assert.equal(wide.sheet.value, 580)
  assert.equal(wide.list.value, 490)
})

test('a stacked list keeps its own height and both grips respect the opposite pane', () => {
  const prefs = { sheet: 400, list: 360, height: 270 }
  const narrow = paneSizes(820, 700, true, true, prefs)
  assert.equal(narrow.stacked, true)
  assert.equal(narrow.list.value, 270)
  const wide = paneSizes(1440, 800, true, true, prefs)
  assert.equal(wide.stacked, false)
  assert.equal(wide.list.max + wide.sheet.value, 1440 - 16 - 380)
  assert.equal(wide.sheet.max + wide.list.value, 1440 - 16 - 380)
})
