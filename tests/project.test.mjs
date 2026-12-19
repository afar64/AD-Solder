import test from 'node:test'
import assert from 'node:assert/strict'
import {
  listProject,
  resolveProject,
  linkSheets,
  variants,
  applyVariant,
  fromAdSelection,
} from '../src/project.js'
import { pack, unpack, validateState } from '../src/offline.js'
import { demo } from '../src/demo.js'
import { groups, progress } from '../src/core.js'
import { readFileSync } from 'node:fs'

test('AD project includes declared source documents only and rejects ambiguous basenames', () => {
  const project = { name: 'demo.PrjPcb', webkitRelativePath: 'x/demo.PrjPcb' }
  const ini =
    '[Document1]\r\nDocumentPath=boards\\one.PcbDoc\r\n[Document2]\r\nDocumentPath=two.SchDoc\r\n[GeneratedDocument1]\r\nDocumentPath=fake.PcbDoc'
  const board = { name: 'one.PcbDoc', webkitRelativePath: 'x/boards/one.PcbDoc' }
  assert.deepEqual(listProject(ini), ['boards\\one.PcbDoc', 'two.SchDoc'])
  assert.deepEqual(
    resolveProject(project, [board, { name: 'two.SchDoc' }, { name: 'two.SchDoc' }], ini),
    { boards: [board], sheets: [], missing: ['two.SchDoc'] },
  )
})
test('Sheet mapping uses source UID and preserves ambiguous channel matches', () => {
  const sheet = {
    name: 'abc.SchDoc',
    symbols: [
      { ref: 'U1', uid: 'X' },
      { ref: 'R2', uid: 'Y' },
    ],
  }
  const parts = [
    { ref: 'U1A', uid: '\\X' },
    { ref: 'U1B', uid: '\\X' },
    { ref: 'R2', uid: '\\Z' },
  ]
  const map = linkSheets({ parts, sheets: [sheet] })
  assert.equal(map.size, 2)
  assert.deepEqual(sheet.symbols[0].targets, ['U1A', 'U1B'])
  assert.ok(!map.has('R2'))
})
test('Project variants isolate not-fitted, substitute and unresolved references', () => {
  const cfg = variants(
    '[ProjectVariant1]\nDescription=ALT\nVariation1=Designator=R1|UniqueId=\\W|Kind=1\nVariation2=Designator=C2|UniqueId=\\Y|Kind=2|AlternatePart=NEW\nVariation3=Designator=R5|UniqueId=\\wrong|Kind=1',
  )
  const b = {
    variants: cfg,
    parts: [
      { ref: 'R1', uid: '\\W' },
      { ref: 'C2', mpn: 'OLD', uid: '\\Y' },
      { ref: 'R5', uid: '\\Z' },
    ],
  }
  assert.deepEqual(applyVariant(b, 1), ['R5'])
  assert.equal(progress(b, new Set()).total, 2)
  assert.equal(b.parts[1].mpn, 'NEW')
  applyVariant(b, 0)
  assert.equal(b.parts[1].mpn, 'OLD')
  assert.equal(progress(b, new Set()).total, 3)
})
test('Offline package restores precise typed geometry and rejects a different PCB', () => {
  const b = demo(),
    state = { board: 'a', version: 1, done: ['C1'] }
  const x = pack(
    b,
    [[{ pos: new Float32Array([1.5, -5, 0]), idx: new Uint32Array([1, 2, 0]), normal: null }]],
    state,
  )
  const y = unpack(x)
  assert.deepEqual(y.state, state)
  assert.deepEqual([...y.assets[0][0].pos], [1.5, -5, 0])
  assert.ok(y.assets[0][0].idx instanceof Uint32Array)
  assert.throws(() => validateState(state, 'b', b.parts), /不匹配/)
  assert.throws(() => validateState({ ...state, done: ['Xxxx'] }, 'a', b.parts), /位号/)
})
test('AD selection follows a unique PCB designator or schematic UID, never an arbitrary channel', () => {
  const parts = [
    { ref: 'R1', uid: '\\A\\ABC' },
    { ref: 'R10', uid: '\\B\\DEF' },
  ]
  assert.equal(fromAdSelection(parts, 'ref=r1'), parts[0])
  assert.equal(fromAdSelection(parts, 'uid=def'), parts[1])
  assert.equal(fromAdSelection(parts, 'uid=missing'), null)
  parts.push({ ref: 'R11', uid: '\\C\\ABC' })
  assert.equal(fromAdSelection(parts, 'uid=ABC'), null)
})
test('Native release does not run test hooks, save the PCB or tile every tab', () => {
  const code = ['Solder.pas', 'Project.pas', 'ProjectEvents.pas', 'Variants.pas']
    .map((name) => readFileSync('native/' + name, 'utf8'))
    .join('\n')
  assert.doesNotMatch(
    code,
    /SaveObject|SaveDocument|TileAllOpenDocuments|VerifySolder|ProcessControl\.PreProcess/i,
  )
  assert.match(code, /PCB:SwitchTo3D/)
  assert.match(code, /Sch:Zoom/)
  assert.doesNotMatch(code, /SolderForm\.Show|ShowModal/i)
  assert.match(code, /Procedure RunSolder;\s*Begin\s*RunWorkbench;/i)
  assert.match(code, /Client\.OpenDocument\('Text', TabFile\)/)
  assert.match(code, /--ad-tab.*Client\.CurrentView\.GetHandle/)
})
test('Parts without a reliable identity stay separate', () => {
  const b = demo()
  const parts = b.parts
    .slice(0, 2)
    .map((p) => ({ ...p, value: '未标值', foot: '0402', mpn: '', category: '电容' }))
  assert.equal(groups(parts, {}, new Set()).length, 2)
})
