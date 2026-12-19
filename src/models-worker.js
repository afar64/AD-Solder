import { stepReader } from './step.js'
import { gunzipSync } from 'fflate'
let reader
self.onmessage = async ({ data: { text, wasm } }) => {
  try {
    reader ??= await stepReader(gunzipSync(wasm))
    const meshes = reader(text)
    const buffers = meshes.flatMap((m) =>
      Object.values(m)
        .filter(Boolean)
        .map((a) => a.buffer),
    )
    postMessage({ meshes }, buffers)
  } catch (e) {
    postMessage({ error: String(e) })
  }
}
