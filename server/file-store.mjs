import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// File-backed store with the same conditional-write (CAS) interface as
// Netlify Blobs, for the Azure App Service deployment. State lives under
// /home/site/data on Azure (persistent across restarts/redeploys) or
// DATA_DIR / ./data locally. Single-instance app: etag mismatch makes
// transact() retry, so concurrent claims cannot oversell.
export function createFileStore(file = process.env.DATA_FILE
  || join(process.env.DATA_DIR || (existsSync('/home/site') ? '/home/site/data' : 'data'), 'state.json')) {
  let entry = null
  try {
    entry = JSON.parse(readFileSync(file, 'utf8'))
  } catch { /* first run */ }
  let version = entry?.etag ? Number(entry.etag) || 0 : 0
  return {
    async getWithMetadata() {
      return structuredClone(entry)
    },
    async setJSON(_key, data, { onlyIfMatch, onlyIfNew }) {
      if (onlyIfNew ? entry !== null : entry?.etag !== onlyIfMatch) return { modified: false }
      const etag = String(++version)
      entry = { data: structuredClone(data), etag }
      mkdirSync(dirname(file), { recursive: true })
      const tmp = `${file}.tmp`
      writeFileSync(tmp, JSON.stringify(entry))
      renameSync(tmp, file)
      return { modified: true, etag }
    },
  }
}
