import assert from 'node:assert/strict'

const near = (a, b) => assert.ok(Math.abs(a - b) < 2, `Expected ${a} near ${b}`)
const settle = (page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

async function drag(page, id, dx, dy = 0) {
  const r = await page.locator(id).boundingBox()
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 5 })
  await page.mouse.up()
  await settle(page)
}

async function scale(page, percent) {
  await page.locator('#layout').click()
  await page.locator('#uiScale').selectOption(String(percent))
  await settle(page)
  const popup = await page.locator('#layoutPanel').boundingBox()
  assert.ok(popup.x >= 0 && popup.x + popup.width <= page.viewportSize().width + 1)
  assert.ok(popup.y + popup.height <= page.viewportSize().height + 1)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#layoutPanel').isVisible(), false)
}

export async function verifyBoardLayout(page) {
  const box = (sel) => page.locator(sel).boundingBox()
  assert.equal(await page.locator('#sheetGrip').isVisible(), false)
  const initial = await box('aside')
  await drag(page, '#listGrip', 75)
  near((await box('aside')).width, initial.width - 75)
  await page.locator('#listGrip').dblclick()
  near((await box('aside')).width, initial.width)
  await scale(page, 125)
  const list = await box('aside')
  await drag(page, '#listGrip', -60)
  near((await box('aside')).width, list.width + 60)
  await page.reload()
  await settle(page)
  assert.equal(await page.locator('#uiScale').inputValue(), '125')
  near((await box('aside')).width, list.width + 60)
  await page.locator('[data-view=top]').click()
  const pcb = await box('#view')
  await drag(page, '#scene', 0, Math.min(pcb.width, pcb.height) * 0.375)
  assert.equal(await page.locator('#inclination').innerText(), '90°')
  await page.locator('[data-view=top]').click()
  await page.locator('#scene').click()
  assert.match(await page.locator('#partName').innerText(), /^U1\s/)
  await page.locator('#expand').click()
  assert.equal(await page.locator('aside').isVisible(), false)
  await page.keyboard.press('/')
  assert.equal(await page.locator('#search').evaluate((el) => el === document.activeElement), true)
  await page.locator('#layout').click()
  assert.equal(await page.locator('#switchSheet').isDisabled(), true)
  await page.locator('#resetLayout').click()
  near((await box('aside')).width, initial.width)
  await page.locator('#clear').click()
  console.log('Board-only layout, double-click, reload, scaled rotation, picking and search passed')
}

export async function verifyProjectLayout(page) {
  const box = (sel) => page.locator(sel).boundingBox()
  const text = (sel) => page.locator(sel).innerText()
  const click = (sel) => page.locator(sel).click()
  const three = async () => {
    const markers = page.locator('#schematic [data-ref]')
    const panel = await box('#schematic')
    assert.equal(await markers.count(), 3)
    for (const marker of await markers.all()) {
      const r = await marker.boundingBox()
      assert.ok(r.x >= panel.x && r.x + r.width <= panel.x + panel.width)
      assert.ok(r.y >= panel.y && r.y + r.height <= panel.y + panel.height)
    }
  }
  const left = await box('#schematic'),
    right = await box('aside')
  const part = await text('#partName')
  await drag(page, '#sheetGrip', -100)
  near((await box('#schematic')).width, left.width - 100)
  near((await box('aside')).width, right.width)
  await drag(page, '#listGrip', -70)
  near((await box('aside')).width, right.width + 70)
  near((await box('#schematic')).width, left.width - 100)
  await page.locator('#sheetGrip').press('ArrowRight')
  near((await box('#schematic')).width, left.width - 90)
  await page.locator('#listGrip').press('ArrowRight')
  near((await box('aside')).width, right.width + 60)
  assert.equal(await text('#partName'), part)
  await three()
  await click('#plus')
  await settle(page)
  const zoom = await text('#scale'),
    tilt = await text('#inclination')
  const view = await box('#view')
  await page.keyboard.press('m')
  await settle(page)
  assert.equal(await page.locator('.grip:visible').count(), 0)
  const wide = await box('#view')
  near(wide.width, page.viewportSize().width)
  assert.ok(wide.height > view.height && wide.width > view.width)
  await page.keyboard.press('Escape')
  await settle(page)
  near((await box('#view')).width, view.width)
  assert.equal(await text('#partName'), part)
  assert.equal(await text('#scale'), zoom)
  assert.equal(await text('#inclination'), tilt)
  await three()
  await click('#layout')
  await click('#switchSheet')
  await page.keyboard.press('Escape')
  await click('#expand')
  await click('#expand')
  assert.equal(await page.locator('#schPanel').isVisible(), false)
  assert.equal(await page.locator('aside').isVisible(), true)
  await click('#layout')
  await click('#switchSheet')
  await click('#switchList')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('aside').isVisible(), false)
  assert.equal(await page.locator('#schematic').isVisible(), true)
  await click('#layout')
  await click('#switchList')
  await page.keyboard.press('Escape')
  const normal = await box('#expand')
  for (const [width, height, percent] of [
    [1280, 720, 200],
    [1366, 768, 150],
    [1700, 950, 125],
  ]) {
    await page.setViewportSize({ width, height })
    await scale(page, percent)
    near((await box('#expand')).height, (normal.height * percent) / 100)
    for (const id of ['#view', '#list', '#schematic', '#layout', '#expand', '#help']) {
      const b = await box(id)
      assert.ok(
        b.width > 20 &&
          b.height > 22 &&
          b.x >= 0 &&
          b.y >= 0 &&
          b.x + b.width <= width + 1 &&
          b.y + b.height <= height + 1,
        id,
      )
    }
    await three()
    if (percent === 150) {
      assert.equal(await page.locator('#listGrip').getAttribute('aria-orientation'), 'horizontal')
      const bottom = await box('aside')
      await drag(page, '#listGrip', 0, -35)
      near((await box('aside')).height, bottom.height + 35)
    }
  }
  const middle = await box('#schematic [data-ref="FB2"]')
  await page.mouse.click(middle.x + middle.width / 2, middle.y + middle.height / 2)
  assert.match(await text('#partName'), /^FB2\s/)
  await click('#layout')
  await click('#resetLayout')
  await click('#three')
  await page.locator('.item').filter({ hasText: 'FERRITE BEAD' }).click()
  await settle(page)
  await three()
  near((await box('#schematic')).width, left.width)
  near((await box('aside')).width, right.width)
  console.log(
    'PrjPcb: both splitters, stacked height, zoom, hidden panes, selection and restore passed',
    view.width,
    '->',
    wide.width,
  )
}
