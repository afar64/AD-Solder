// Only loaded in the desktop converter's isolated WebView2 environment.
// A failed model can be retried without unloading the visible schematic.
import { encodeMeshes } from './offline.js'

const host = window.chrome.webview
let worker
host.addEventListener('message', ({ data }) => {
  const end = data.indexOf('\n')
  const id = data.slice(0, end)
  if (!/^step:\d+$/.test(id)) return
  let wasm
  if (!worker) {
    const content = document.getElementById('modeler').textContent
    const url = URL.createObjectURL(new Blob([content], { type: 'text/javascript' }))
    worker = new Worker(url)
    URL.revokeObjectURL(url)
    wasm = Uint8Array.from(atob(document.getElementById('kernel').textContent), (c) => c.charCodeAt(0))
  }
  function failed() {
    worker.terminate()
    worker = null
    host.postMessage(id + '\n')
  }
  worker.onerror = failed
  worker.onmessage = ({ data }) => {
    if (!data.meshes) return failed()
    try {
      host.postMessage(id + '\n' + JSON.stringify(encodeMeshes(data.meshes)))
    } catch {
      failed()
    }
  }
  worker.postMessage({ text: data.slice(end + 1), wasm })
})
host.postMessage('ready')
