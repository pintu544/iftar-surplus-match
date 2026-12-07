import { seedFixtures } from '../../fixtures/seeds.js'

const MINUTE = 60_000

export const emptyStore = () => ({ listings: [], claims: [], rescued: 0 })

export class StoreError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

export function refreshSeeds(store, now) {
  const byId = new Map(store.listings.map(listing => [listing.id, listing]))
  const due = seedFixtures.filter(({ id }) => {
    const listing = byId.get(id)
    return !listing || (listing.isSeed && listing.expiresAt <= now)
  })
  if (due.length === 0 && !store.listings.some(listing => isLive(listing, now))) {
    const next = store.listings.filter(listing => listing.isSeed)
      .reduce((earliest, listing) => !earliest || listing.expiresAt < earliest.expiresAt ? listing : earliest, undefined)
    const fixture = seedFixtures.find(({ id }) => id === next?.id)
    if (fixture) due.push(fixture)
  }
  const refreshed = due.map(({ offsetMinutes, ...fixture }) => ({
      ...fixture,
      packsRemaining: fixture.packsTotal,
      expiresAt: now + offsetMinutes * MINUTE,
      createdAt: now,
      isSeed: true,
    }))

  if (refreshed.length === 0) return store
  const ids = new Set(refreshed.map(({ id }) => id))
  return {
    ...store,
    listings: [...store.listings.filter(({ id }) => !ids.has(id)), ...refreshed],
    claims: store.claims.filter(({ listingId }) => !ids.has(listingId)),
  }
}

export function isLive(listing, now) {
  return listing.packsRemaining > 0 && listing.expiresAt > now
}

export function liveListings(store, now) {
  return store.listings.filter(listing => isLive(listing, now))
    .sort((left, right) => left.expiresAt - right.expiresAt)
}

export function closedListings(store, now) {
  return store.listings
    .filter(listing => !isLive(listing, now))
    .sort((left, right) => Math.min(right.expiresAt, now) - Math.min(left.expiresAt, now))
    .slice(0, 5)
}

function cleanText(value, label, maxLength, optional = false) {
  if (optional && value === undefined) return ''
  if (typeof value !== 'string') throw new StoreError(`Enter ${label}.`)
  const clean = value.trim().normalize('NFC')
  if (!clean && !optional) throw new StoreError(`Enter ${label}.`)
  if (clean.length > maxLength) {
    throw new StoreError(`Keep ${label} to ${maxLength} characters or fewer.`)
  }
  return clean
}

function range(value, min, max, message) {
  if (!Number.isInteger(value) || value < min || value > max) throw new StoreError(message)
  return value
}

export function validateListing(input) {
  return {
    hostName: cleanText(input.hostName, 'a host name', 80),
    packs: range(input.packs, 1, 200, 'Enter a whole number from 1 to 200 for packs.'),
    area: cleanText(input.area, 'an area', 60),
    pickupNote: cleanText(input.pickupNote, 'a pickup note', 240),
    foodNote: cleanText(input.foodNote, 'the food note', 180, true),
    untilMinutes: range(input.untilMinutes, 1, 360, 'Choose a pickup window from 1 to 360 minutes.'),
  }
}

export function addListing(store, input, now, id, hostKey) {
  const { packs, untilMinutes, ...notes } = input
  const listing = {
    ...notes, id, hostKey, packsTotal: packs, packsRemaining: packs,
    expiresAt: now + untilMinutes * MINUTE, isSeed: false, createdAt: now,
  }
  return { store: { ...store, listings: [...store.listings, listing] }, listing }
}

export function validateClaim(input) {
  return {
    name: cleanText(input.name, 'your first name', 40).replace(/\s+/gu, ' '),
    qty: range(input.qty, 1, 4, 'Choose between 1 and 4 packs.'),
  }
}

function nameKey(name) {
  return name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function claimPacks(store, listingId, input, now, id, codeStart, {
  expectedExpiry = null, requestKey,
} = {}) {
  const { name, qty } = validateClaim(input)
  const listing = store.listings.find(item => item.id === listingId)
  if (!listing) throw new StoreError('This listing is unavailable. Go back to the board to see open pickups.', 409)
  if (listing.expiresAt <= now || (expectedExpiry !== null && listing.expiresAt !== expectedExpiry)) {
    throw new StoreError('The pickup window for this listing has ended. Check the board for open pickups.', 409)
  }

  const listingClaims = store.claims.filter(claim => claim.listingId === listingId)
  const original = requestKey && listingClaims.find(claim => claim.requestKey === requestKey)
  if (original && original.name === name && original.qty === qty) {
    return { store, code: original.code, packsRemaining: listing.packsRemaining }
  }
  if (original || listingClaims.some(claim => nameKey(claim.name) === nameKey(name))) {
    throw new StoreError('This name already has a claim for this listing. Use your original pickup code.', 409)
  }
  if (qty > listing.packsRemaining) {
    const left = listing.packsRemaining
    throw new StoreError(left === 0 ? 'All packs have been claimed.' :
      `Only ${left} ${left === 1 ? 'pack is' : 'packs are'} left. Choose a smaller quantity.`, 409)
  }

  const usedCodes = new Set(listingClaims.map(claim => claim.code))
  let number = codeStart
  while (usedCodes.has(String(number).padStart(4, '0'))) number = (number + 1) % 10_000
  const code = String(number).padStart(4, '0')
  const packsRemaining = listing.packsRemaining - qty

  return {
    store: {
      listings: store.listings.map(item => item === listing ? { ...item, packsRemaining } : item),
      claims: [...store.claims, { id, listingId, name, qty, code, createdAt: now, requestKey }],
      rescued: store.rescued + qty,
    },
    code,
    packsRemaining,
  }
}
