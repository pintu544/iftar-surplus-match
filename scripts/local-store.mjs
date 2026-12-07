// Implements the same conditional writes as Blobs for local dev and tests.
export function createLocalStore() {
  let entry = null
  let version = 0
  return {
    async getWithMetadata() {
      return structuredClone(entry)
    },
    async setJSON(_key, data, { onlyIfMatch, onlyIfNew }) {
      if (onlyIfNew ? entry !== null : entry?.etag !== onlyIfMatch) return { modified: false }
      const etag = String(++version)
      entry = { data: structuredClone(data), etag }
      return { modified: true, etag }
    },
  }
}
