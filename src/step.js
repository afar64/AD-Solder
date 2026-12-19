import occt from '@sunbox/occt-import-js'

// Expand face ranges once and reuse the indexed model for every placement.
export async function stepReader(wasmBinary) {
  const kernel = await occt({ wasmBinary, locateFile: (file) => file })
  return function read(text) {
    const result = kernel.ReadStepFile(new TextEncoder().encode(text), {
      linearUnit: 'millimeter',
      linearDeflectionType: 'absolute_value',
      linearDeflection: 0.03,
      angularDeflection: 0.4,
    })
    if (!result.success || !result.meshes.length) throw Error('STEP 无有效实体')
    return result.meshes.map((m) => {
      const pos = new Float32Array(m.attributes.position.array)
      const color = new Float32Array(pos.length)
      const idx = new Uint32Array(m.index.array)
      const base = m.color || [0.52, 0.54, 0.55]
      for (let i = 0; i < pos.length; i += 3) color.set(base, i)
      for (const f of m.brep_faces || []) {
        if (f.color) for (let n = 3 * f.first; n < 3 * (f.last + 1); n++) color.set(f.color, 3 * idx[n])
      }
      return {
        pos,
        color,
        idx,
        normal: m.attributes.normal ? new Float32Array(m.attributes.normal.array) : null,
      }
    })
  }
}
