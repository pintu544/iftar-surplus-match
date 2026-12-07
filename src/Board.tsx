import { useCallback, useEffect, useRef, useState } from 'react'
import { ClaimDialog } from './ClaimDialog'
import { EveningMotif, Icon } from './Icons'
import { request, type BoardData, type ClaimResult, type ClosedListing, type Listing } from './lib/api'
import { useNow } from './lib/time'
import { Countdown } from './ui'

function ListingCard({ listing, now, onOpen }: { listing: Listing; now: number; onOpen: () => void }) {
  return <li className="listing-card">
    <div className="card-status">
      <Countdown expiresAt={listing.expiresAt} now={now} />
      {listing.isSeed && <span className="demo-label">Demo</span>}
    </div>
    <div className="listing-identity">
      <h3>{listing.hostName}</h3>
      <p><Icon name="pin" />{listing.area}</p>
    </div>
    <div className="listing-notes">
      {listing.foodNote && <p><Icon name="bowl" /><span>{listing.foodNote}</span></p>}
      <p><Icon name="pin" /><span>{listing.pickupNote}</span></p>
    </div>
    <div className="card-actions">
      <p className="pack-count"><strong>{listing.packsRemaining}</strong><span>{listing.packsRemaining === 1 ? 'pack left' : 'packs left'}</span></p>
      <button type="button" className="button button-card" onClick={onOpen}
        aria-label={`Claim from ${listing.hostName}`}>Claim<Icon name="arrow" /></button>
    </div>
  </li>
}

export function Board() {
  const [data, setData] = useState<BoardData>()
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<Listing>()
  const inFlight = useRef<AbortController | null>(null)
  const boardHeading = useRef<HTMLHeadingElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const now = useNow(offset)

  const refresh = useCallback(async () => {
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    try {
      const result = await request<BoardData>('/listings?closed=1', { signal: controller.signal })
      if (controller.signal.aborted) return
      setData(result.data)
      setOffset(result.clockOffset)
      setError('')
    } catch (issue) {
      if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : 'Could not load the board.')
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(refresh, 30_000)
    const onVisible = () => { if (!document.hidden) void refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      inFlight.current?.abort()
    }
  }, [refresh])

  const live = data?.listings.filter(listing => listing.packsRemaining > 0 && listing.expiresAt > now) ?? []
  const recentlyClosed = new Map<string, ClosedListing>()
  for (const listing of [...(data?.listings ?? []), ...(data?.closed ?? [])]) {
    if (!live.some(item => item.id === listing.id)) recentlyClosed.set(listing.id, listing)
  }

  function claimComplete(result: ClaimResult) {
    setData(previous => previous && {
      ...previous,
      listings: previous.listings.map(item => item.id === selected?.id && item.expiresAt === selected.expiresAt ?
        { ...item, packsRemaining: Math.min(item.packsRemaining, result.packsRemaining) } : item),
    })
    void refresh()
  }

  function closeClaim() {
    setSelected(undefined)
    if (!trigger.current?.isConnected) boardHeading.current?.focus()
  }

  return <>
    <section className="hero">
      <div className="site-width hero-inner">
        <div className="hero-copy">
          <h1>Extra iftar packs <em>near you, tonight</em></h1>
          <p>1 pack = 1 person's iftar</p>
          <div className="rescued" aria-live="polite" aria-atomic="true">
            <span className="rescued-icon"><Icon name="box" /></span>
            <strong>{data?.rescued ?? '—'}</strong>
            <span>packs rescued tonight</span>
          </div>
        </div>
        <EveningMotif />
      </div>
    </section>

    <section className="site-width board-section" aria-labelledby="board-title">
      <div className="section-heading">
        <div>
          <h2 id="board-title" ref={boardHeading} tabIndex={-1}>Available for pickup</h2>
          <p className="subtle"><Icon name="pin" />Mumbai neighbourhoods</p>
        </div>
        {data && <span className="live-count"><span aria-hidden="true" />{live.length} {live.length === 1 ? 'open listing' : 'open listings'}</span>}
      </div>
      {error && <div className="notice" role="status"><p>{error}</p>
        <button type="button" className="button button-card" onClick={refresh}>Try again</button>
      </div>}
      {!data && !error && <div aria-busy="true" aria-label="Loading listings" className="listing-grid skeleton-grid">
        {[1, 2, 3].map(id => <div className="skeleton-card" key={id} aria-hidden="true">
          <span/><span/><span/><span/>
        </div>)}
      </div>}
      {live.length > 0 && <ul className="listing-grid">
        {live.map(listing => <ListingCard key={listing.id} listing={listing} now={now}
          onOpen={() => { trigger.current = document.activeElement as HTMLElement; setSelected(listing) }} />)}
      </ul>}
      {data && live.length === 0 && <div className="empty-state">
        <span className="empty-icon"><Icon name="box" /></span>
        <h3>No packs open for pickup</h3>
        <p>Check back for the next pickup window, or post spare packs if you’re hosting.</p>
        <a href="/post" className="button button-card"><Icon name="plus" />Post surplus packs</a>
      </div>}
      {recentlyClosed.size > 0 && <section className="closed-section" aria-labelledby="closed-heading">
        <h2 id="closed-heading">Recently closed</h2>
        <ul>
          {Array.from(recentlyClosed.values()).slice(0, 5).map(listing => <li key={listing.id}>
            <div><strong>{listing.hostName}</strong><span>{listing.area}</span></div>
            <span>{listing.packsRemaining === 0 ? 'All claimed' : 'Pickup ended'}</span>
          </li>)}
        </ul>
      </section>}
    </section>
    {selected && <ClaimDialog listing={selected} current={data?.listings.find(item => item.id === selected.id)}
      now={now} onClaim={claimComplete} onConflict={refresh} onClose={closeClaim} />}
  </>
}
