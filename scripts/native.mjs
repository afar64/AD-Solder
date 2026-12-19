import { resolve } from 'node:path'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { script, form } from '../native/form.mjs'
const test = process.argv[2] === '--verify'
const dst = test ? 'work/ad-test3' : 'outputs/AD-Solder'
const read = (f) => readFile(f, 'utf8')
async function emit(path, data) {
  try {
    if ((await read(path)) === data) return
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await writeFile(path, data)
}
await mkdir(dst, { recursive: true })
const exe = resolve('outputs/AD-Solder/AD-Solder.exe')
if (exe.includes("'")) throw Error('Build root must not contain a single quote')
const pas = script(
  (await read('native/Solder.pas'))
    .replace('{ VARIANTS }', await read('native/Variants.pas'))
    .replace('{ PROJECT_API }', await read('native/Project.pas'))
    .replace(
      '{ PROJECT_EVENTS }',
      (await read('native/ProjectEvents.pas')).replace('EXE_PATH', () => exe),
    ) + (test ? '\n' + (await read('tests/verify-ad.pas')) : ''),
)
const dfm = form(test)
const project = await read('native/AD-Solder.PrjScr')
const projectName = test ? 'VerifyAD' : 'AD-Solder'
for (const [file, data] of Object.entries({
  [projectName + '.PrjScr']: project,
  'Solder.pas': pas,
  'Solder.dfm': dfm,
})) {
  if (/[^\x00-\x7f]/.test(data)) throw Error('AD 24 script must be ASCII. Use L for text in ' + file)
  await emit(dst + '/' + file, data.replace(/\r?\n/g, '\r\n'))
}
for (const match of dfm.matchAll(/\bOn\w+ = (\w+)/g)) {
  if (!pas.includes('TSolderForm.' + match[1] + '(')) throw Error('Missing handler ' + match[1])
}
console.log(dst + '/' + projectName + '.PrjScr')

if (!test) {
  await emit(
    dst + '/AD-Solder.3D',
    [
      'AD Solder | 3D',
      '',
      'Starting the soldering workspace in this Altium tab...',
      'If this message remains, activate your PCB and run Run-AD24.cmd.',
      'This file is only a tab host. No board data or progress is stored here.',
      '',
    ].join('\r\n'),
  )
  for (const name of ['Run-AD24.cmd', 'Start-AD24.ps1'])
    await emit(dst + '/' + name, (await read('native/' + name)).replace(/\r?\n/g, '\r\n'))
  await emit(dst + '/使用说明.md', await read('native/使用说明.md'))
}
