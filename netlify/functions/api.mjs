import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import {
  addListing, claimPacks, closedListings, emptyStore, liveListings,
  refreshSeeds, StoreError, validateListing,
} from '../../src/lib/store-logic.js'

const prefix = '/.netlify/functions/api'
const documentKey = 'state'

export const config = { path: ['/.netlify/functions/api', '/.netlify/functions/api/*'] }

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Server-Time': String(Date.now()),
      ...headers,
    },
  })
}

async function objectBody(request) {
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw new StoreError('Send a JSON object.', 415)
  }
  const body = await request.text()
  if (body.length > 8192) throw new StoreError('The request is too long.', 413)
  try {
    const value = JSON.parse(body)
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value
  } catch {
    throw new StoreError('Send a valid JSON object.')
  }
}

function publicListing(listing) {
  const { hostKey, ...visible } = listing
  return visible
}

// Recompute the whole operation on a fresher snapshot after any concurrent write.
async function transact(blobs, apply) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const snapshot = await blobs.getWithMetadata(documentKey, { type: 'json' })
    const current = snapshot?.data ?? emptyStore()
    const { store, response } = apply(current, Date.now())
    if (store === current) return response
    const condition = snapshot ? { onlyIfMatch: snapshot.etag } : { onlyIfNew: true }
    const { modified } = await blobs.setJSON(documentKey, store, condition)
    if (modified) return response
    await delay(randomInt(5, 25) * (attempt + 1))
  }
  throw new StoreError('The board is busy. Please try again in a moment.', 503)
}

export function createApi(openStore) {
  return async function api(request) {
    try {
      const url = new URL(request.url)
      const path = url.pathname.replace(/\/$/, '')
      if (!path.startsWith(`${prefix}/`)) return json({ error: 'API route not found.' }, 404)
      const route = path.slice(prefix.length)
      const claimRoute = /^\/listings\/([a-zA-Z0-9-]+)\/claim$/.exec(route)
      const hostRoute = /^\/host\/([a-zA-Z0-9_-]+)$/.exec(route)
      const allowed = route === '/listings' ? ['GET', 'POST'] :
        claimRoute ? ['POST'] : hostRoute ? ['GET'] : []
      if (!allowed.length) return json({ error: 'API route not found.' }, 404)
      if (!allowed.includes(request.method)) {
        return json({ error: 'Method not allowed.' }, 405, { Allow: allowed.join(', ') })
      }

      if (request.method === 'GET') {
        return await transact(openStore(), (current, now) => {
          const store = refreshSeeds(current, now)
          if (hostRoute) {
            const listing = store.listings.find(item => item.hostKey === hostRoute[1])
            const response = listing ? json({
              listing: publicListing(listing),
              claims: store.claims.filter(claim => claim.listingId === listing.id)
                .map(({ requestKey, ...claim }) => claim),
            }) : json({ error: 'This host link was not found. Check the link and try again.' }, 404)
            return { store, response }
          }
          const data = { listings: liveListings(store, now).map(publicListing), rescued: store.rescued }
          if (url.searchParams.get('closed') === '1') {
            data.closed = closedListings(store, now)
              .map(({ id, hostName, area, packsRemaining }) => ({ id, hostName, area, packsRemaining }))
          }
          return { store, response: json(data) }
        })
      }

      const input = await objectBody(request)
      if (claimRoute) {
        const stamp = request.headers.get('if-match')
        const expiry = stamp?.match(/^"(\d+)"$/)
        if (stamp !== null && !expiry) throw new StoreError('Refresh the board and try your claim again.')
        const expectedExpiry = expiry ? Number(expiry[1]) : null
        const requestKey = request.headers.get('idempotency-key') ?? undefined
        if (requestKey !== undefined && !/^[a-f0-9]{32}$/.test(requestKey)) {
          throw new StoreError('Refresh the board and try your claim again.')
        }
        const id = randomUUID()
        const codeStart = randomInt(10_000)
        // Blobs reads are eventually consistent here; a just-posted listing
        // may be briefly invisible, so retry the unavailable case.
        for (let attempt = 0; ; attempt += 1) {
          try {
            return await transact(openStore(), (current, now) => {
              const { store, code, packsRemaining } = claimPacks(
                current, claimRoute[1], input, now, id, codeStart, { expectedExpiry, requestKey },
              )
              return { store, response: json({ code, packsRemaining }) }
            })
          } catch (error) {
            if (attempt >= 4 || !(error instanceof StoreError) || !error.message.startsWith('This listing is unavailable')) throw error
            await delay(400 * (attempt + 1))
          }
        }
      }

      const listingInput = validateListing(input)
      const id = randomUUID()
      const hostKey = randomBytes(24).toString('base64url')
      return await transact(openStore(), (current, now) => {
        const { store, listing } = addListing(current, listingInput, now, id, hostKey)
        return { store, response: json({ listing: publicListing(listing), hostKey }, 201) }
      })
    } catch (error) {
      if (error instanceof StoreError) return json({ error: error.message }, error.status)
      console.error('Iftar API request failed:', error instanceof Error ? error.name : 'UnknownError')
      return json({ error: 'The board is temporarily unavailable. Please try again.' }, 500)
    }
  }
}

// Lazy import so the Azure server can bundle createApi without Blobs.
let blobsStore
async function openBlobs() {
  const { getStore } = await import('@netlify/blobs')
  blobsStore ??= getStore({ name: 'iftar' })
  return blobsStore
}

export default async function netlifyApi(request) {
  await openBlobs()
  return createApi(() => blobsStore)(request)
}

export async function handler(event) {
  const { connectLambda } = await import('@netlify/blobs')
  connectLambda(event)
  await openBlobs()
  const apiHandler = createApi(() => blobsStore)
  const url = `https://iftar-surplus-match.netlify.app${event.path}${event.rawQuery ? `?${event.rawQuery}` : ''}`
  const request = new Request(url, {
    method: event.httpMethod,
    headers: event.headers,
    body: ['GET', 'HEAD'].includes(event.httpMethod) ? undefined : event.body,
  })
  const response = await apiHandler(request)
  return {
    statusCode: response.status,
    headers: Object.fromEntries(response.headers),
    body: await response.text(),
  }
}
