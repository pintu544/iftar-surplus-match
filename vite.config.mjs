import { Readable } from 'node:stream'
import { defineConfig } from 'vite'
import { createApi } from './netlify/functions/api.mjs'
import { createLocalStore } from './scripts/local-store.mjs'

export default defineConfig({
  plugins: [{
    name: 'iftar-local-api',
    configureServer(server) {
      const store = createLocalStore()
      const api = createApi(() => store)
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/.netlify/')) return next()
        const method = req.method ?? 'GET'
        const request = new Request(new URL(req.url, 'http://localhost'), {
          method,
          headers: req.headers,
          ...(method !== 'GET' && method !== 'HEAD' ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
        })
        const response = await api(request)
        res.writeHead(response.status, Object.fromEntries(response.headers))
        res.end(Buffer.from(await response.arrayBuffer()))
      })
    },
  }],
})
