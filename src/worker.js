import { readBoard } from './altium.js'
import { readSheet } from './schematic-data.js'
self.onmessage = async ({ data: { name, data, sheets } }) => {
  try {
    if (!data) {
      const [sheet] = sheets
      postMessage({ sheet: readSheet(sheet.name, sheet.data) })
      return
    }
    const result = await readBoard(name, data)
    result.board.sheets = []
    for (const sheet of sheets || []) {
      try {
        result.board.sheets.push(readSheet(sheet.name, sheet.data))
      } catch {
        // Retain the slot for a retry in a clean parser, even for two sheets
        // with identical base names in different project folders.
        result.board.sheets.push(null)
      }
    }
    postMessage(result)
  } catch (e) {
    postMessage({ error: e.message || String(e) })
  }
}
