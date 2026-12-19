import { gzipSync, gunzipSync, strToU8, strFromU8 } from 'fflate'

export function download(filename, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.download = filename.replace(/[\\/:*?"<>|]/g, '_')
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
function b64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 24576)
    s += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)))
  return s
}
function decode(s) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}
export function encodeMeshes(meshes) {
  return meshes?.map((m) =>
    Object.fromEntries(
      Object.entries(m).map(([k, v]) => [
        k,
        v ? b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) : null,
      ]),
    ),
  )
}
export function decodeMeshes(meshes) {
  for (const mesh of meshes || [])
    for (const [key, v] of Object.entries(mesh)) {
      if (v) mesh[key] = new (key === 'idx' ? Uint32Array : Float32Array)(decode(v).buffer)
    }
  return meshes
}
export function pack(board, assets, state) {
  const serialized = assets.map(encodeMeshes)
  return b64(gzipSync(strToU8(JSON.stringify({ board, assets: serialized, state })), { level: 4 }))
}
export function unpack(raw) {
  const { board, assets, state } = JSON.parse(strFromU8(gunzipSync(decode(raw))))
  assets.forEach(decodeMeshes)
  return { board, assets, state }
}
export function validateState(raw, key, parts) {
  if (raw?.board !== key || raw.version !== 1 || !Array.isArray(raw.done))
    throw Error('进度文件与当前板卡不匹配')
  const refs = new Set(parts.filter((p) => !p.skip).map((p) => p.ref))
  if (!raw.done.every((r) => refs.has(r))) throw Error('进度中包含不属于本板的位号')
  return new Set(raw.done)
}
