import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--no-first-run'],
})
const root = 'work/project'
const errors = []
const remote = []
try {
  const context = await browser.newContext({ viewport: { width: 1660, height: 960 }, offline: true })
  function check(p) {
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (/^https?:/i.test(r.url())) remote.push(r.url())
    })
    p.setDefaultTimeout(15000)
  }
  const p = await context.newPage()
  check(p)
  await p.goto(pathToFileURL('outputs/AD-Solder.html').href)
  const text = async (id) => p.locator('#' + id).innerText()
  const click = async (id) => p.locator('#' + id).click()
  const search = async (q) => p.locator('#search').fill(q)
  async function verifyRotation() {
    const box = await p.locator('#scene').boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    const d = Math.min(box.width, box.height)
    const part = await text('partName')
    const settle = () =>
      p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    const tilt = async () => parseInt(await text('inclination'), 10)
    const frame = async () =>
      p.evaluate(() => {
        const copy = document.createElement('canvas')
        copy.width = copy.height = 96
        copy.getContext('2d').drawImage(document.getElementById('scene'), 0, 0, 96, 96)
        const data = copy.getContext('2d').getImageData(0, 0, 96, 96).data
        return {
          opaque: data.filter((a, i) => i % 4 === 3 && a > 128).length,
          hash: data.reduce((n, a) => (Math.imul(n, 31) + a) >>> 0, 0),
        }
      })
    async function drag(dx, dy, button = 'left') {
      await p.mouse.move(x - dx / 2, y - dy / 2)
      await p.mouse.down({ button })
      await p.mouse.move(x + dx / 2, y + dy / 2, { steps: 6 })
      await p.mouse.up({ button })
      await settle()
    }
    await click('three')
    await settle()
    const start = await tilt()
    assert.ok(start > 20 && start < 60)
    const before = await frame()
    await drag(d * 0.2, d * 0.08)
    const after = await frame()
    assert.ok(before.opaque > 250 && after.opaque > 250)
    assert.notEqual(before.hash, after.hash)
    assert.notEqual(await tilt(), start)
    assert.equal(await text('partName'), part)
    await p.locator('[data-view=top]').click()
    await drag(0, d * 0.75)
    assert.equal(await tilt(), 180)
    assert.match(await text('face'), /底面/)
    const underside = await frame()
    assert.ok(underside.opaque > 250)
    assert.notEqual(underside.hash, before.hash)
    await p.keyboard.down('Shift')
    await drag(d * 0.375, 0, 'right')
    await p.keyboard.up('Shift')
    assert.equal(await tilt(), 90)
    await drag(50, 25, 'right')
    assert.equal(await tilt(), 90)
    await p.locator('[data-view=top]').click()
    await p.locator('[data-orbit="0,1"]').click()
    await settle()
    assert.equal(await tilt(), 15)
    await click('spin')
    await p.waitForFunction(() => parseInt(document.getElementById('inclination').textContent) > 16)
    await drag(25, 15)
    assert.equal(await p.locator('#spin').getAttribute('aria-pressed'), 'false')
    await click('spin')
    await click('two')
    await settle()
    assert.equal(await p.locator('#spin').getAttribute('aria-pressed'), 'false')
    assert.equal(await p.locator('#orbit').isVisible(), false)
    await drag(35, 15)
    assert.equal(await tilt(), 0)
    await click('three')
    await settle()
    assert.equal(await tilt(), start)
    assert.equal(await text('partName'), part)
    console.log('3D drag, flip, Shift+right, pan, buttons, spin, 2D and selection passed', before, after)
  }
  async function save(id, path) {
    const dl = p.waitForEvent('download', { timeout: 45000 })
    await click('export')
    await click(id)
    const d = await dl
    await d.saveAs(path)
    assert.ok(fs.statSync(path).size > 200)
  }
  assert.equal(await text('amount'), '0 / 43')
  await search('R1')
  assert.equal(await p.locator('.item').count(), 1)
  await click('toggle')
  assert.equal(await text('amount'), '1 / 43')
  await p.reload()
  assert.equal(await text('amount'), '1 / 43')
  await click('reset')
  await p.locator('[value=yes]').click()
  await search('U4')
  await p.waitForFunction(() => document.getElementById('face').textContent.includes('底面'))
  await click('two')
  await click('three')
  await click('clear')
  await p.locator('[data-view=top]').click()
  await p.locator('#scene').click()
  assert.match(await text('partName'), /U1/)
  await click('pins')
  assert.equal(await p.locator('#detailsBody tr').count(), 49)
  await p.locator('#details [data-close]').click()
  await verifyRotation()
  await save('png', 'work/demo-checked.png')
  console.log('demo: persistent state, bottom, 3D picking, pin table and PNG passed')
  if (process.argv.includes('--project')) {
    const input = fs
      .readdirSync(root)
      .filter((f) => /\.(prjpcb|schdoc|pcbdoc)$/i.test(f))
      .map((f) => resolve(root, f))
    assert.equal(input.length, 6)
    await p.locator('#file').setInputFiles(input)
    await p.waitForFunction(
      () => document.title.includes('28Pins') && !document.getElementById('html').disabled,
      null,
      { timeout: 145000 },
    )
    assert.match(await text('summary'), /37 组 \/ 106 件/)
    assert.match(await text('modelStatus'), /STEP 95.*AD 轮廓 1.*估算 0.*323/)
    assert.equal(await text('amount'), '0 / 96')
    assert.equal(await p.locator('#sheet option').count(), 4)
    assert.match(await text('schCount'), /106 \/ 106/)
    assert.equal(await p.locator('#sheet').inputValue(), '2')
    for (const width of [1920, 1366, 1280, 1050, 820]) {
      await p.setViewportSize({ width, height: 830 })
      const sizes = await p.evaluate(() =>
        ['body', 'main', '#view', '#schematic', 'aside', '.tools', '#list'].map((sel) => {
          const n = document.querySelector(sel)
          return [sel, n.clientWidth, n.scrollWidth, n.clientHeight]
        }),
      )
      console.log('layout', width, sizes.map((r) => r.slice(1, 3).join('/')).join(' '))
      for (const [sel, w, sw, h] of sizes) {
        assert.ok(w > 100 && h > 25, sel)
        if (['body', 'main'].includes(sel)) assert.ok(sw <= w + 1, sel)
      }
      const orbit = await p.locator('#orbit').boundingBox()
      const zoom = await p.locator('#zoomNav').boundingBox()
      assert.ok(orbit.width > 0 && orbit.x + orbit.width <= zoom.x, 'rotation and zoom controls overlap')
      assert.equal(await p.locator('#hint').isVisible(), true)
    }
    await p.setViewportSize({ width: 1700, height: 950 })
    assert.equal(await p.locator('#variant option').count(), 3)
    await p.locator('#variant').selectOption('1')
    assert.equal(await text('amount'), '0 / 92')
    await search('R26')
    assert.equal(await text('partStatus'), '不装')
    await p.locator('#variant').selectOption('2')
    await search('Y1')
    assert.match(await text('partName'), /10.000MHZ/)
    await click('toggle')
    assert.equal(await text('amount'), '1 / 92')
    await p.locator('#variant').selectOption('0')
    assert.equal(await text('amount'), '0 / 96')
    await search('U2')
    await p.locator('[data-view=iso]').click()
    await p.waitForFunction(() => document.querySelector('#schematic [data-ref="U2"]'))
    await verifyRotation()
    await save('dual', 'work/project-U2.png')
    await search('R1')
    assert.equal(await p.locator('.item').count(), 1)
    assert.equal(await p.locator('#schematic [data-ref]').getAttribute('data-ref'), 'R1')
    await click('aim')
    await save('dual', 'work/project-R1.png')
    await p.locator('#schematic').click()
    assert.match(await text('partName'), /^R1\s/)
    await click('toggle')
    assert.equal(await text('amount'), '1 / 96')
    await save('save', 'work/backup.json')
    await click('undo')
    assert.equal(await text('amount'), '0 / 96')
    await p.locator('#backup').setInputFiles('work/backup.json')
    await p.locator('#confirm [value=yes]').click()
    assert.equal(await text('amount'), '1 / 96')
    await click('clear')
    await p.locator('#type').selectOption('电阻')
    assert.ok((await p.locator('.item').count()) > 1)
    await search('R1 R10')
    assert.equal(
      await p
        .locator('.item .refs')
        .allTextContents()
        .then((list) => list.join(', ').split(', ').length),
      2,
    )
    await click('clear')
    await p.locator('.item').filter({ hasText: 'U7' }).first().click()
    await click('toggle')
    assert.equal(await text('amount'), '5 / 96')
    await click('undo')
    await search('R1')
    await save('csv', 'work/checked.csv')
    assert.match(fs.readFileSync('work/checked.csv', 'utf8'), /"R1","电阻","100K R","R0805".*"已焊"/)
    await save('html', 'work/board-export.html')
    const other = await browser.newPage({ offline: true })
    check(other)
    await other.goto(pathToFileURL('work/board-export.html').href)
    assert.equal(await other.locator('#amount').innerText(), '1 / 96')
    assert.match(await other.locator('#modelStatus').innerText(), /STEP 95/)
    assert.match(await other.locator('#schCount').innerText(), /106 \/ 106/)
    await other.close()
    console.log('PrjPcb: schematic, STEP, grouping, progress, CSV, PNG and standalone reload passed')
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
} finally {
  await browser.close()
}
