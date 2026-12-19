import { finishBoard, rad } from './core.js'
export function demo() {
  const b = {
    w: 62,
    h: 43,
    t: 1.6,
    name: 'Aurora · 控制板示例',
    parts: [],
    pads: [],
    tracks: [],
    vias: [],
    silk: {},
    arcs: [],
    cutouts: [],
    colors: [0x17634d, 0x17634d],
  }
  for (const side of ['top', 'bottom'])
    b.silk[side] = { texts: [], lines: [], arcs: [], regions: [], fills: [] }
  b.outline = []
  for (const [x, y, start] of [
    [28, 18.5, 0],
    [-28, 18.5, 90],
    [-28, -18.5, 180],
    [28, -18.5, 270],
  ]) {
    for (let a = start; a <= start + 90; a += 10)
      b.outline.push([x + 3 * Math.cos(a * rad), y + 3 * Math.sin(a * rad)])
    b.pads.push({ x, y, w: 4.5, h: 4.5, round: true, hole: 3.1, side: 'both', angle: 0 })
  }
  function part(ref, value, foot, x, y, angle = 0, side = 'top', mpn = '') {
    const p = { ref, value, foot, x, y, angle, side, mpn, pads: [] }
    const c = Math.cos(angle * rad),
      s = Math.sin(angle * rad)
    function pad(a, bx, w, h, hole = 0, net = '') {
      const obj = {
        x: x + c * a - s * bx,
        y: y + s * a + c * bx,
        w,
        h,
        angle,
        hole,
        round: !!hole,
        side: hole ? 'both' : side,
        ref,
        net,
        pin: String(p.pads.length + 1),
      }
      p.pads.push(obj)
      b.pads.push(obj)
    }
    if (foot === 'LQFP-48') {
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 12; i++) {
          const n = (i - 5.5) * 0.55
          pad(
            [n, 4.85, -n, -4.85][j],
            [-4.85, n, 4.85, -n][j],
            j % 2 ? 1.7 : 0.32,
            j % 2 ? 0.32 : 1.7,
            0,
            i % 5 ? 'IO' + j + i : 'GND',
          )
        }
    } else if (foot === 'SOP-8') {
      for (let i = 0; i < 4; i++) for (const n of [-1, 1]) pad((i - 1.5) * 1.27, n * 2.7, 0.65, 1.65)
    } else if (foot.startsWith('HDR')) {
      for (let i = 0; i < 16; i++) pad((i - 7.5) * 2.54, 0, 1.8, 1.8, 1, i === 0 ? 'GND' : 'P' + i)
    } else if (foot === 'USB-C') {
      for (let i = 0; i < 12; i++) pad(2.7, (i - 5.5) * 0.5, 1.6, 0.28)
      for (const a of [-2.5, 2.5]) for (const n of [-4.3, 4.3]) pad(a, n, 1.7, 1.2, 0.8)
    } else if (foot === 'KEY-6') {
      for (const a of [-3, 3]) for (const n of [-2.2, 2.2]) pad(a, n, 1.7, 1.3)
    } else {
      const size = foot === '1206' ? 1.6 : foot === '3225' ? 1.4 : foot === '0805' ? 1.05 : 0.85
      for (const n of [-1, 1]) pad(n * size, 0, size * 0.85, size * 1.25, 0, n < 0 ? '+3V3' : 'GND')
    }
    const tx = x + (angle === 90 ? 1.35 : 0),
      ty =
        y +
        (angle === 90
          ? 0
          : foot === 'LQFP-48'
            ? 6.5
            : foot === 'SOP-8'
              ? 4.5
              : foot === 'USB-C'
                ? 5.6
                : foot === 'KEY-6'
                  ? 3.9
                  : 1.9)
    b.silk[side].texts.push({
      text: ref,
      x: tx - 0.7,
      y: ty - 0.3,
      h: 0.72,
      angle: angle === 90 ? 90 : 0,
      mirror: side === 'bottom',
    })
    b.parts.push(p)
  }
  part('U1', 'STM32F103', 'LQFP-48', 0, 0, 0, 'top', 'STM32F103C8T6')
  part('U2', 'W25Q64', 'SOP-8', 14, 6)
  part('U3', 'DC/DC', 'SOP-8', -16, 5, 90)
  part('U4', '24C02', 'SOP-8', -4, -6, 0, 'bottom')
  part('J1', 'USB Type-C', 'USB-C', -27.6, 0)
  part('J2', 'GPIO', 'HDR-16', 0, 18.3)
  part('J3', 'GPIO', 'HDR-16', 0, -18.3)
  part('SW1', 'RESET', 'KEY-6', 24, 6)
  part('SW2', 'BOOT', 'KEY-6', 24, -6)
  part('Y1', '8 MHz', '3225', -11, -4, 90)
  for (let i = 0; i < 12; i++) {
    const x = i < 6 ? -9 + 3.6 * i : -9 + 3.6 * (i - 6)
    part('C' + (i + 1), i < 8 ? '100 nF' : '10 µF', i < 8 ? '0603' : '0805', x, i < 6 ? 9.7 : -10, 90)
    part('R' + (i + 1), i < 6 ? '10 kΩ' : '1 kΩ', '0603', i < 6 ? 9 : 17, (i % 6) * 3.5 - 10)
  }
  for (let i = 0; i < 3; i++) {
    part('LED' + (i + 1), ['PWR', 'RX', 'TX'][i], '0805', -20 + i * 4, -10, 90)
    part('R' + (13 + i), '330 Ω', '0603', -20 + i * 4, -6, 90)
    part('C' + (13 + i), '100 nF', '0603', -12 + i * 4, 9, 0, 'bottom')
  }
  b.silk.top.texts.push(
    { text: 'AURORA    /    F103', x: -22, y: 12, h: 1.6, angle: 0 },
    { text: 'REV  1.0', x: 20, y: -14, h: 1, angle: 0 },
  )
  b.silk.bottom.texts.push({ text: 'SOLDER   •   DEMO', x: 12, y: 1, h: 2.4, angle: 0, mirror: true })
  for (const p of b.parts[0].pads) {
    const vertical = Math.abs(p.y) > Math.abs(p.x),
      side = +p.pin % 3 ? 'top' : 'bottom'
    const x = vertical ? p.x : p.x * 2,
      y = vertical ? p.y * 2 : p.y
    const a = vertical ? x * 2.8 : x + Math.sign(x) * 4.1,
      z = vertical ? y + Math.sign(y) * 4.1 : y * 2.8
    b.tracks.push(
      { x1: p.x, y1: p.y, x2: x, y2: y, width: 0.25, side },
      { x1: x, y1: y, x2: a, y2: z, width: 0.25, side },
    )
    b.vias.push({ x: a, y: z, hole: 0.25, diam: 0.6 })
  }
  return finishBoard(b)
}
