import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApi } from '../netlify/functions/api.mjs'
import { createFileStore } from './file-store.mjs'

// Azure App Service entry: serves the built SPA from dist/ and the same
// API routes the frontend already calls, backed by the file store.
import { existsSync } from 'node:fs'
const here = fileURLToPath(new URL('.', import.meta.url))
const root = existsSync(join(here, 'dist', 'index.html')) ? here : join(here, '..')
const dist = join(root, 'dist')
const store = createFileStore()
const api = createApi(() => store)

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain',
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    if (url.pathname.startsWith('/.netlify/functions/api')) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = Buffer.concat(chunks)
      const response = await api(new Request(url, {
        method: req.method,
        headers: req.headers,
        body: ['GET', 'HEAD'].includes(req.method) || !body.length ? undefined : body,
      }))
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
      return
    }
    if (url.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ status: 'ok' }))
      return
    }
    const safe = normalize(url.pathname).replace(/^(\.\.[/\\])+/, '')
    let file = join(dist, safe === '/' ? 'index.html' : safe)
    let data
    try {
      data = await readFile(file)
    } catch {
      file = join(dist, 'index.html') // SPA fallback
      data = await readFile(file)
    }
    res.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=86400',
    })
    res.end(data)
  } catch (error) {
    console.error('Request failed:', error instanceof Error ? error.name : 'UnknownError')
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Temporarily unavailable.' }))
  }
})

server.listen(process.env.PORT || 8080, () => {
  console.log(`Iftar Surplus Match listening on ${process.env.PORT || 8080}`)
})
