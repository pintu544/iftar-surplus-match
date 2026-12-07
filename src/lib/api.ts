export type Listing = {
  id: string
  hostName: string
  area: string
  pickupNote: string
  foodNote: string
  packsTotal: number
  packsRemaining: number
  expiresAt: number
  isSeed: boolean
  createdAt: number
}

export type ClosedListing = Pick<Listing, 'id' | 'hostName' | 'area' | 'packsRemaining'>
export type BoardData = { listings: Listing[]; rescued: number; closed?: ClosedListing[] }
export type ClaimResult = { code: string; packsRemaining: number }
export type PostResult = { listing: Listing; hostKey: string }
export type HostData = {
  listing: Listing
  claims: { id: string; name: string; qty: number; code: string }[]
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function request<T>(path: string, options?: RequestInit) {
  const started = Date.now()
  let response: Response
  try {
    response = await fetch(`/.netlify/functions/api${path}`, options)
  } catch (error) {
    if (options?.signal?.aborted) throw error
    throw new ApiError('Could not connect. Check your connection and try again.', 0)
  }
  const ended = Date.now()
  const serverNow = Number(response.headers.get('X-Server-Time'))
  const clockOffset = serverNow > 0 ? serverNow - (started + ended) / 2 : 0
  let data
  try {
    data = await response.json()
  } catch {
    throw new ApiError('The server is unavailable. Please try again.', response.status)
  }
  if (!response.ok) throw new ApiError(data.error ?? 'Something went wrong. Please try again.', response.status)
  return { data: data as T, clockOffset }
}

export function send<T>(path: string, body: object, headers?: Record<string, string>) {
  return request<T>(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  })
}
