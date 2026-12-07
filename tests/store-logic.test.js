import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addListing, claimPacks, emptyStore, liveListings, refreshSeeds, validateListing,
} from '../src/lib/store-logic.js'

const now = Date.parse('2026-12-07T12:00:00Z')
const minute = 60_000
const input = { hostName: 'Test Kitchen', area: 'Powai', pickupNote: 'At the gate', packs: 3, untilMinutes: 20 }

function listingStore() {
  return addListing(emptyStore(), validateListing(input), now, 'user-listing', 'host-key').store
}

test('claim decrements inventory, records the claim and adds the quantity to rescued', () => {
  const before = listingStore()
  const result = claimPacks(before, 'user-listing', { name: 'Noor', qty: 2 }, now, 'claim-1', 73)
  assert.equal(result.code, '0073')
  assert.equal(result.packsRemaining, 1)
  assert.equal(result.store.listings[0].packsRemaining, 1)
  assert.equal(result.store.claims[0].qty, 2)
  assert.equal(result.store.rescued, 2)
  assert.equal(before.listings[0].packsRemaining, 3)
})

test('oversell is rejected without changing inventory or rescued', () => {
  const store = listingStore()
  assert.throws(() => claimPacks(store, 'user-listing', { name: 'Noor', qty: 4 }, now, 'claim-1', 73),
    { status: 409, message: /Only 3 packs/ })
  assert.equal(store.listings[0].packsRemaining, 3)
  assert.equal(store.rescued, 0)
})

test('an expired listing leaves the live board and rejects claims at the exact deadline', () => {
  const store = listingStore()
  const deadline = now + 20 * minute
  assert.equal(liveListings(store, deadline - 1).length, 1)
  assert.deepEqual(liveListings(store, deadline), [])
  assert.throws(() => claimPacks(store, 'user-listing', { name: 'Noor', qty: 1 }, deadline, 'claim-1', 73),
    { status: 409, message: /ended/ })
})

test('quantities above four (and invalid numeric types) are rejected', () => {
  for (const qty of [5, 0, 1.5, '2']) {
    assert.throws(() => claimPacks(listingStore(), 'user-listing', { name: 'Noor', qty }, now, 'claim-1', 73),
      { status: 400, message: /between 1 and 4/ })
  }
})

test('one active claim per normalized name applies per listing', () => {
  const seeded = refreshSeeds(listingStore(), now)
  const first = claimPacks(seeded, 'user-listing', { name: '  Noor ', qty: 1 }, now, 'claim-1', 73)
  assert.throws(() => claimPacks(first.store, 'user-listing', { name: 'NOOR', qty: 1 }, now, 'claim-2', 73),
    { status: 409, message: /already has a claim/ })
  assert.doesNotThrow(() => claimPacks(first.store, 'seed-1', { name: 'Noor', qty: 1 }, now, 'claim-2', 73))
})

test('seed IDs stay stable and all seed windows roll relative to the current time', () => {
  const first = refreshSeeds(emptyStore(), now)
  const later = now + 24 * 60 * minute
  const next = refreshSeeds(first, later)
  assert.deepEqual(next.listings.map(item => item.id), ['seed-1', 'seed-2', 'seed-3', 'seed-4', 'seed-5', 'seed-6'])
  assert.equal(liveListings(next, later).length, 6)
  assert.ok(next.listings.every(item => item.expiresAt >= later + 35 * minute && item.expiresAt <= later + 180 * minute))
  assert.equal(refreshSeeds(next, later + minute), next)
})

test('seed refresh preserves user listings, user claims, live seed claims, and rescued totals', () => {
  const seeded = refreshSeeds(listingStore(), now)
  const guest = { name: 'Noor', qty: 1 }
  const userClaim = claimPacks(seeded, 'user-listing', guest, now, 'claim-user', 73)
  const shortSeed = claimPacks(userClaim.store, 'seed-1', guest, now, 'claim-short', 73)
  const longSeed = claimPacks(shortSeed.store, 'seed-6', guest, now, 'claim-long', 73)
  const next = refreshSeeds(longSeed.store, now + 36 * minute)
  assert.equal(next.listings.find(item => item.id === 'user-listing'), longSeed.store.listings[0])
  assert.deepEqual(next.claims.map(item => item.id), ['claim-user', 'claim-long'])
  assert.equal(next.rescued, 3)
  assert.equal(next.listings.find(item => item.id === 'seed-1').packsRemaining, 12)
})

test('a sold-out listing leaves the board and codes remain unique on a listing', () => {
  const one = claimPacks(listingStore(), 'user-listing', { name: 'Noor', qty: 2 }, now, 'claim-1', 9999)
  const two = claimPacks(one.store, 'user-listing', { name: 'Asha', qty: 1 }, now, 'claim-2', 9999)
  assert.equal(two.code, '0000')
  assert.deepEqual(liveListings(two.store, now), [])
})

test('a refreshed demo generation cannot accept a claim made from an earlier window', () => {
  const first = refreshSeeds(emptyStore(), now)
  const expiry = first.listings[0].expiresAt
  const next = refreshSeeds(first, expiry)
  assert.throws(() => claimPacks(next, 'seed-1', { name: 'Noor', qty: 1 }, expiry, 'claim-1', 73, { expectedExpiry: expiry }),
    { status: 409, message: /ended/ })
})

test('a sold-out demo board opens one new fixture window while other pickup windows remain intact', () => {
  const seeded = refreshSeeds(emptyStore(), now)
  let soldOut = seeded
  for (const listing of seeded.listings) {
    for (let left = listing.packsRemaining; left > 0;) {
      const qty = Math.min(4, left)
      const name = `Guest ${left}`
      soldOut = claimPacks(soldOut, listing.id, { name, qty }, now, `claim-${listing.id}-${left}`, 73).store
      left -= qty
    }
  }
  const next = refreshSeeds(soldOut, now + minute)
  assert.equal(liveListings(next, now + minute).length, 1)
  assert.equal(liveListings(next, now + minute)[0].id, 'seed-1')
  assert.equal(next.rescued, soldOut.rescued)
  assert.deepEqual(next.claims, soldOut.claims.filter(({ listingId }) => listingId !== 'seed-1'))
})
