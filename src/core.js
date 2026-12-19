export const rad = Math.PI / 180
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
export const compare = (a, b) => collator.compare(a, b)
export function category(ref, info = '') {
  const prefix = ref.toUpperCase().match(/^[A-Z]+/)?.[0] || ''
  for (const [type, re] of [
    ['电阻', /^(R|RN|RP|RS|RT|RV|NTC|PTC|VR)$/],
    ['电容', /^(C|CP|EC|CE|TC|CA)$/],
    ['芯片', /^(IC|U|MCU|CPU|FPGA|REG)$/],
    ['电感 / 磁珠', /^(L|FB|FL|BEAD)$/],
    ['发光二极管', /^(LED|LD|DS|HL|RGB)$/],
    ['二极管', /^(D|TVS|ZD|Z|CR|VD|ESD|BR)$/],
    ['晶体管', /^(Q|VT|MOS|TR)$/],
    ['连接器', /^(J|JP|P|CN|CON|USB|HDR|XS|XP|SCKT|FPC)$/],
    ['晶振', /^(Y|X|XTAL|OSC|XT)$/],
    ['开关 / 按键', /^(SW|S|KEY|BTN)$/],
    ['保险丝', /^(F|FU)$/],
    ['测试点', /^(TP|TEST)$/],
    ['机械 / 标记', /^(FID|MH|H|MOUNT|MARK)$/],
    ['继电器', /^(K|RY)$/],
    ['变压器', /^T$/],
    ['天线', /^ANT$/],
    ['电池', /^(BT|BAT)$/],
  ])
    if (re.test(prefix)) {
      if (type === '二极管' && /\bLED\b|LED[_-]|发光二极管/i.test(info)) return '发光二极管'
      return type
    }
  if (/resistor|电阻/i.test(info)) return '电阻'
  if (/capacitor|电容/i.test(info)) return '电容'
  if (/connector|header|连接器/i.test(info)) return '连接器'
  return '其他'
}
export function finishBoard(b) {
  if (![b.w, b.h, b.t].every((x) => Number.isFinite(x) && x > 0 && x <= 5000))
    throw Error('板框尺寸无效，请在 AD 中确认 Board Shape')
  if (!b.parts.length) throw Error('没有找到带位号的元件，请使用包含 PCB 元件的二进制 PcbDoc')
  const refs = new Set()
  for (const p of b.parts) {
    if (!p.ref || refs.has(p.ref.toUpperCase()))
      throw Error('位号为空或重复，请先在 AD 重新注释：' + (p.ref || '未命名'))
    refs.add(p.ref.toUpperCase())
    p.category ??= category(p.ref, [p.value, p.foot, p.mpn, p.desc].join(' '))
    p.pads ??= []
    p.models ??= []
    p.solids ??= []
    p.angle ??= 0
    p.mpn ??= ''
    p.foot ??= ''
    p.value ||= p.mpn || '未标值'
    p.side ||= 'top'
    const cs = Math.cos(p.angle * rad),
      sn = Math.sin(p.angle * rad)
    let l = Infinity,
      r = -Infinity,
      d = Infinity,
      u = -Infinity
    for (const pad of p.pads) {
      let x = pad.x * cs + pad.y * sn,
        y = pad.y * cs - pad.x * sn
      let a = (pad.angle - p.angle) * rad
      const w = (Math.abs(Math.cos(a)) * pad.w + Math.abs(Math.sin(a)) * pad.h) / 2
      const h = (Math.abs(Math.sin(a)) * pad.w + Math.abs(Math.cos(a)) * pad.h) / 2
      l = Math.min(l, x - w)
      r = Math.max(r, x + w)
      d = Math.min(d, y - h)
      u = Math.max(u, y + h)
    }
    if (p.pads.length) {
      p.x = ((l + r) * cs) / 2 - ((d + u) * sn) / 2
      p.y = ((l + r) * sn) / 2 + ((d + u) * cs) / 2
      p.w = Math.max(0.35, r - l)
      p.h = Math.max(0.35, u - d)
    }
    p.w ||= 1.6
    p.h ||= 1.2
    if (![p.x, p.y, p.w, p.h, p.angle].every(Number.isFinite)) throw Error(p.ref + ' 坐标无效')
  }
  b.parts.sort((a, c) => compare(a.ref, c.ref))
  return b
}
export function matches(p, query) {
  const term = query.trim().toUpperCase()
  if (!term) return true
  if (/^[A-Z]+[\d]+[A-Z]?(?:[,，\s]+[A-Z]+\d+[A-Z]?)*$/.test(term))
    return term.split(/[,，\s]+/).includes(p.ref.toUpperCase())
  return [p.ref, p.foot, p.value, p.category, p.mpn, p.desc, ...p.pads.map((t) => t.net)]
    .join(' ')
    .toUpperCase()
    .includes(term)
}
export function groups(parts, { query = '', side = '', type = '', status = '', group = true }, done) {
  const map = new Map()
  for (const p of parts) {
    if ((side && side !== p.side) || (type && type !== p.category) || !matches(p, query)) continue
    if (status && status !== (p.skip ? 'skip' : done.has(p.ref) ? 'done' : 'todo')) continue
    const key = group
      ? JSON.stringify([p.category, p.value, p.foot, p.mpn, !!p.skip, p.value === '未标值' ? p.ref : ''])
      : p.ref
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(p)
  }
  return [...map.values()]
}
export function progress(b, done) {
  const all = b.parts.filter((p) => !p.skip),
    n = all.filter((p) => done.has(p.ref)).length
  return { n, total: all.length, percent: Math.round((n / Math.max(1, all.length)) * 100) }
}
export function csv(b, done) {
  const quote = (v) =>
    '"' +
    String(v ?? '')
      .replace(/^[\s]*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  return (
    '\uFEFF' +
    [
      ['位号', '分类', '值', '封装', '料号', '板面', '状态', '焊盘数', '网络'],
      ...b.parts.map((p) => [
        p.ref,
        p.category,
        p.value,
        p.foot,
        p.mpn,
        p.side === 'top' ? '顶层' : '底层',
        p.skip ? '不装' : done.has(p.ref) ? '已焊' : '待焊',
        p.pads.length,
        [...new Set(p.pads.map((t) => t.net).filter(Boolean))].join(' '),
      ]),
    ]
      .map((r) => r.map(quote).join(','))
      .join('\r\n')
  )
}
