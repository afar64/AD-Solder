import { staticOcct } from './static-occt.mjs'
import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
const read = (path) => readFile(path, 'utf8')
const code = async (path) => {
  const result = await build({
    entryPoints: ['src/' + path + '.js'],
    bundle: true,
    plugins: [staticOcct],
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    write: false,
    legalComments: 'inline',
    external: ['node:*'],
    define: { 'import.meta.url': '""' },
  })
  return result.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
}
const base = 'node_modules/@sunbox/occt-import-js/dist/'
const [app, worker, modeler, css, template, wasm] = await Promise.all([
  code('app'),
  code('worker'),
  code('models-worker'),
  read('src/style.css'),
  read('src/index.html'),
  readFile(base + 'occt-import-js.wasm'),
])
const notices = [
  'AD-Solder · AGPL-3.0-or-later · https://github.com/afar64/AD-Solder',
  await read('LICENSE'),
  'Altium Toolkit & CircuitJSON Toolkit · André Fiedler / SunboX',
  'Open Cascade Technology · occt-import-js',
  'Three.js · fflate',
]
for (const f of [
  'altium-toolkit/NOTICE.md',
  'altium-toolkit/LICENSE',
  'altium-toolkit/LICENSES/GPL-3.0-or-later.txt',
  'circuitjson-toolkit/NOTICE.md',
  'circuitjson-toolkit/LICENSE',
  'circuitjson-toolkit/LICENSES/CC-BY-SA-4.0.txt',
  '@sunbox/occt-import-js/dist/license.occt-import-js.txt',
  '@sunbox/occt-import-js/dist/license.occt.txt',
  '@sunbox/occt-import-js/dist/OCCT_LGPL_EXCEPTION.txt',
  'three/LICENSE',
  'fflate/LICENSE',
])
  notices.push(f + '\n' + (await read('node_modules/' + f)))
const fields = {
  '/*STYLES*/': css,
  KERNEL_DATA: gzipSync(wasm, { level: 9 }).toString('base64'),
  MODELER_DATA: modeler,
  PARSER_DATA: worker,
  LICENSE_DATA: notices.join('\n\n').replaceAll(/<\/script/gi, '<\\/script'),
  APP_DATA: `if(window.solderConversionOnly){${await code('step-service')}}else{${app}}`,
}
const html = template.replace(/\/\*STYLES\*\/|[A-Z]+_DATA/g, (key) => fields[key])
await mkdir('outputs', { recursive: true })
const out = 'outputs/AD-Solder.html'
await writeFile(out, html)
console.log(out, (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB')
