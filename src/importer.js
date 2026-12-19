import { decodeMeshes } from './offline.js'

let serial = 0
// Present the same request/terminate API as a local Worker. The host relays
// only one conversion at a time, and never receives executable source.
function isolatedConverter() {
  const host = window.chrome.webview
  let id
  function receive({ data }) {
    if (typeof data !== 'string' || !data.startsWith(id + '\n')) return
    try {
      const meshes = decodeMeshes(JSON.parse(data.slice(id.length + 1)))
      converter.onmessage?.({ data: { meshes } })
    } catch {
      converter.onerror?.({ message: '模型转换进程未返回有效几何' })
    }
  }
  const converter = {
    postMessage({ text }) {
      id = 'step:' + ++serial
      host.postMessage(id + '\n' + text)
    },
    terminate() {
      host.removeEventListener('message', receive)
      host.postMessage('end-step')
    },
  }
  host.addEventListener('message', receive)
  return converter
}

const spawn = (id) => {
  const url = URL.createObjectURL(
    new Blob([document.getElementById(id).textContent], { type: 'text/javascript' }),
  )
  const worker = new Worker(url)
  URL.revokeObjectURL(url)
  return worker
}
function request(worker, payload, ms, signal) {
  return new Promise((resolve, reject) => {
    const clean = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      worker.onmessage = null
      worker.onerror = null
    }
    const cancel = () => {
      clean()
      reject(Error('已取消'))
    }
    const timer = setTimeout(() => {
      clean()
      reject(Error('转换超时'))
    }, ms)
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = ({ data }) => {
      clean()
      if (data.error) reject(Error(data.error))
      else resolve(data)
    }
    worker.onerror = (e) => {
      clean()
      reject(Error(e.message || '解析线程出错'))
    }
    worker.postMessage(payload)
  })
}
async function parse(payload, signal) {
  const worker = spawn('parser')
  try {
    return await request(worker, payload, 120000, signal)
  } finally {
    worker.terminate()
  }
}
export async function loadPCB(file, signal, show, attach, report, sheetFiles = []) {
  if (file.size > 256 * 1024 * 1024) throw Error('单个 PCB 文件上限为 256 MB')
  const data = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', data)
  const key = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  if (signal.aborted) return
  const sheets = await Promise.all(
    sheetFiles.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() })),
  )
  if (signal.aborted) return
  const { board, files } = await parse({ name: file.name, data, sheets }, signal)
  board.omitted = []
  board.sheetRetries = 0
  for (const [i, sheet] of sheets.entries()) {
    if (board.sheets[i]) continue
    if (signal.aborted) return
    board.sheetRetries++
    try {
      board.sheets[i] = (await parse({ sheets: [sheet] }, signal)).sheet
    } catch {
      board.omitted.push(sheet.name)
    }
  }
  board.sheets = board.sheets.filter(Boolean)
  board.modelRetries = 0
  if (signal.aborted) return
  show(board, key)
  let worker, wasm
  const failed = []
  try {
    for (const [i, f] of files.entries()) {
      report(i, files.length, failed)
      for (let attempt = 0; attempt < 2; attempt++) {
        if (signal.aborted) return
        const fresh = !worker
        if (fresh && window.isolateStep === true && window.chrome?.webview) worker = isolatedConverter()
        else if (fresh) {
          wasm ??= Uint8Array.from(atob(document.getElementById('kernel').textContent), (c) =>
            c.charCodeAt(0),
          )
          worker = spawn('modeler')
        }
        try {
          const { meshes } = await request(
            worker,
            { text: f.text, wasm: fresh ? wasm : null },
            30000,
            signal,
          )
          if (!signal.aborted) attach(i, meshes)
          break
        } catch (e) {
          worker.terminate()
          worker = null
          if (!attempt) board.modelRetries++
          if (attempt) failed.push(f.name)
        }
      }
    }
    if (!signal.aborted) report(files.length, files.length, failed)
  } finally {
    worker?.terminate()
  }
}
