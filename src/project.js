const norm = (s) =>
  String(s || '')
    .replaceAll('\\', '/')
    .trim()
    .toUpperCase()
const leaf = (s) => norm(s).split('/').at(-1)
// A schematic UID may be repeated across physical channels. Never choose
// an arbitrary copy when the active AD selection is ambiguous.
export function fromAdSelection(parts, selection) {
  if (!selection) return null
  if (!/^(ref|uid)=[a-zA-Z0-9_+.\-]{1,128}$/.test(selection)) return null
  const [kind, value] = selection.split('=')
  const matches = parts.filter((p) => (kind === 'ref' ? norm(p.ref) : leaf(p.uid)) === norm(value))
  return matches.length === 1 ? matches[0] : null
}

export function listProject(text) {
  let active = false
  const files = []
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) active = /^\s*\[Document\d+\]\s*$/i.test(line)
    if (!active) continue
    const ref = line.match(/^\s*DocumentPath\s*=\s*(.+?)\s*$/i)?.[1].replace(/^"|"$/g, '')
    if (ref && /\.(SchDoc|PcbDoc)$/i.test(ref)) files.push(ref)
  }
  return files
}
export function resolveProject(project, files, text) {
  const path = (f) => norm(f.webkitRelativePath || f.name)
  const root = path(project).split('/').slice(0, -1)
  const boards = [],
    sheets = [],
    missing = []
  for (const name of listProject(text)) {
    const dirs = [...root]
    for (const bit of norm(name).split('/')) {
      if (bit === '..') dirs.pop()
      else if (bit && bit !== '.') dirs.push(bit)
    }
    let found = files.filter((f) => path(f) === dirs.join('/'))
    if (found.length === 0) found = files.filter((f) => leaf(f.name) === leaf(name))
    if (found.length !== 1) missing.push(name)
    else (/\.pcbdoc$/i.test(name) ? boards : sheets).push(found[0])
  }
  return { boards, sheets, missing }
}
export function linkSheets(board) {
  const byId = new Map(),
    byRef = new Map(),
    links = new Map()
  const add = (m, k, v) => {
    if (!k) return
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(v)
  }
  for (const sheet of board.sheets || [])
    for (const sym of sheet.symbols) {
      sym.targets = []
      const item = { sheet, sym }
      add(byId, leaf(sym.uid), item)
      add(byRef, norm(sym.ref), item)
    }
  for (const p of board.parts) {
    const uid = leaf(p.uid)
    const src = leaf(p.sheet).replace(/\.SCHDOC$/, '')
    const candidates = uid && uid !== '?' ? byId.get(uid) : byRef.get(norm(p.sourceRef || p.ref))
    if (!candidates?.length) continue
    const local = candidates.filter((x) => leaf(x.sheet.name).replace(/\.SCHDOC$/, '') === src)
    const results = local.length ? local : candidates
    if (results.length > 1 && !uid) continue
    if (new Set(results.map((x) => x.sheet)).size > 1) continue
    for (const { sheet, sym } of results) {
      sym.targets.push(p.ref)
      add(links, p.ref, { sheet, sym })
    }
  }
  return links
}

export function variants(text) {
  const rows = []
  let current
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) {
      current = undefined
      if (/^\s*\[ProjectVariant\d+\]\s*$/i.test(line)) {
        current = { name: '变体 ' + (rows.length + 1), changes: [] }
        rows.push(current)
      }
    }
    if (!current) continue
    const entry = line.match(/^\s*(Description|UniqueID|Variation\d+)=(.*)$/i)
    if (!entry) continue
    if (/^description$/i.test(entry[1])) current.name = entry[2].trim() || current.name
    else if (/^uniqueid$/i.test(entry[1])) current.id = entry[2].trim()
    else {
      const f = Object.fromEntries(
        entry[2].split('|').map((pair) => {
          const i = pair.indexOf('=')
          return [pair.slice(0, i).toLowerCase(), pair.slice(i + 1).trim()]
        }),
      )
      if (f.designator && f.kind !== '0')
        current.changes.push({ ref: f.designator, uid: f.uniqueid, kind: f.kind, mpn: f.alternatepart })
    }
  }
  return rows
}
export function applyVariant(board, variantIndex) {
  const cfg = board.variants?.[variantIndex - 1]
  const problems = []
  const refs = new Map()
  for (const p of board.parts) {
    refs.set(norm(p.ref), p)
    p.standard ??= { skip: !!p.skip, value: p.value, mpn: p.mpn }
    Object.assign(p, p.standard)
    p.alternate = false
  }
  for (const item of cfg?.changes || []) {
    const p = refs.get(norm(item.ref))
    if (!p || (item.uid && p.uid && norm(p.uid) !== norm(item.uid))) {
      problems.push(item.ref)
      continue
    }
    if (item.kind === '1') p.skip = true
    else if (item.kind === '2' && item.mpn) {
      p.mpn = item.mpn
      p.value = item.mpn
      p.alternate = true
    } else problems.push(item.ref)
  }
  board.variantIndex = variantIndex
  return problems
}
