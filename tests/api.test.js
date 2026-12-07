import assert from 'node:assert/strict'
import test from 'node:test'
import { createApi } from '../netlify/functions/api.mjs'
import { createLocalStore } from '../scripts/local-store.mjs'

function createClient() {
  const store = createLocalStore()
  const api = createApi(() => store)
  const base = 'https://iftar.example/.netlify/functions/api'
  return (path, input, headers = {}) => api(new Request(base + path, input === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(input),
  }))
}

const hostInput = {
  hostName: 'Neighbourhood kitchen', packs: 3, area: 'Malad',
  pickupNote: 'Beside the courtyard', untilMinutes: 60,
}

test('public board seeds itself and returns only public listings in expiry order', async () => {
  const client = createClient()
  const response = await client('/listings')
  const { listings, rescued, ...extra } = await response.json()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.equal(rescued, 0)
  assert.equal(listings.length, 6)
  assert.deepEqual(extra, {})
  assert.ok(listings.every((item, i) => item.isSeed && (!i || item.expiresAt > listings[i - 1].expiresAt)))
})

test('simultaneous claims can consume a pack only once and only the host sees claim details', async () => {
  const client = createClient()
  const response = await client('/listings', hostInput)
  const { listing, hostKey } = await response.json()
  assert.equal(response.status, 201)
  assert.match(hostKey, /^[a-zA-Z0-9_-]{32}$/)
  const path = `/listings/${listing.id}/claim`
  const results = await Promise.all([client(path, { name: 'Noor', qty: 3 }), client(path, { name: 'Asha', qty: 3 })])
  assert.deepEqual(results.map(item => item.status).sort(), [200, 409])
  const { code, packsRemaining } = await results.find(item => item.ok).json()
  assert.match(code, /^\d{4}$/)
  assert.equal(packsRemaining, 0)

  const live = await (await client('/listings?closed=1')).json()
  assert.equal(live.rescued, 3)
  assert.ok(!live.listings.some(item => item.id === listing.id))
  assert.ok(live.closed.some(item => item.id === listing.id))
  assert.ok(!JSON.stringify(live).includes(hostKey))
  assert.ok(!Object.hasOwn(listing, 'hostKey'))

  const hostResponse = await client(`/host/${hostKey}`)
  assert.equal(hostResponse.headers.get('Cache-Control'), 'no-store')
  const host = await hostResponse.json()
  assert.equal(host.listing.packsRemaining, 0)
  assert.equal(host.claims.length, 1)
  assert.equal(host.claims[0].qty, 3)
  assert.equal(host.claims[0].code, code)
  assert.equal((await client(`/host/${listing.id}`)).status, 404)
})

test('the API closes an expiring listing and retains the host record', async t => {
  const now = Date.parse('2026-12-07T12:00:00Z')
  t.mock.timers.enable({ apis: ['Date'], now })
  const client = createClient()
  const { listing, hostKey } = await (await client('/listings', { ...hostInput, untilMinutes: 1 })).json()
  assert.ok((await (await client('/listings')).json()).listings.some(item => item.id === listing.id))

  t.mock.timers.tick(60_000)
  const board = await (await client('/listings?closed=1')).json()
  assert.ok(!board.listings.some(item => item.id === listing.id))
  assert.ok(board.closed.some(item => item.id === listing.id))
  const rejected = await client(`/listings/${listing.id}/claim`, { name: 'Noor', qty: 1 })
  assert.equal(rejected.status, 409)
  assert.match((await rejected.json()).error, /ended/)
  assert.equal((await client(`/host/${hostKey}`)).status, 200)
})

test('invalid listing limits and missing text return clear messages', async () => {
  const client = createClient()
  for (const [change, message] of [
    [{ packs: 201 }, /1 to 200/],
    [{ untilMinutes: 361 }, /1 to 360/],
    [{ hostName: '  ' }, /host name/],
    [{ pickupNote: null }, /pickup note/],
  ]) {
    const response = await client('/listings', { ...hostInput, ...change })
    assert.equal(response.status, 400)
    assert.match((await response.json()).error, message)
  }
})

test('retrying a claim with its original idempotency key restores its code without another decrement', async () => {
  const client = createClient()
  const { listing, hostKey } = await (await client('/listings', hostInput)).json()
  const path = `/listings/${listing.id}/claim`
  const guest = { name: 'Noor', qty: 3 }
  const headers = { 'Idempotency-Key': '0123456789abcdef0123456789abcdef' }
  const first = await (await client(path, guest, headers)).json()
  const retry = await (await client(path, guest, headers)).json()
  assert.deepEqual(retry, first)
  assert.equal((await client(path, guest)).status, 409)
  const host = await (await client(`/host/${hostKey}`)).json()
  assert.equal(host.claims.length, 1)
  assert.equal(host.claims[0].code, first.code)
  assert.equal(Object.hasOwn(host.claims[0], 'requestKey'), false)
  assert.equal((await (await client('/listings')).json()).rescued, 3)
})
