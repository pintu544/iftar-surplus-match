import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from './Icons'
import { ApiError, request, send, type HostData, type PostResult } from './lib/api'
import { pickupTime, useNow } from './lib/time'
import { Countdown } from './ui'

export function PostView() {
  const [published, setPublished] = useState<PostResult>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const [untilMinutes, setUntilMinutes] = useState(180)
  const successHeading = useRef<HTMLHeadingElement>(null)
  const linkField = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    if (published) successHeading.current?.focus()
  }, [published])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setError('')
    setBusy(true)
    try {
      const { data } = await send<PostResult>('/listings', {
        hostName: form.get('hostName'),
        packs: Number(form.get('packs')),
        area: form.get('area'),
        pickupNote: form.get('pickupNote'),
        foodNote: form.get('foodNote'),
        untilMinutes,
      })
      setPublished(data)
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not post your listing. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setCopyStatus('Host link copied.')
    } catch {
      linkField.current?.focus()
      linkField.current?.select()
      setCopyStatus('Link selected. Copy it from the field above.')
    }
  }

  if (published) {
    const link = new URL(`/host/${published.hostKey}`, window.location.origin).href
    const { listing } = published
    return <section className="site-width flow-wrap flow-narrow">
      <div className="flow-panel post-success">
        <span className="success-mark"><Icon name="check" /></span>
        <h1 ref={successHeading} tabIndex={-1}>Your listing is live</h1>
        <p>{listing.packsRemaining} {listing.packsRemaining === 1 ? 'pack' : 'packs'} in {listing.area}, available until {pickupTime(listing.expiresAt)}.</p>
        <div className="host-link-area">
          <label className="field">
            <span>Private host link</span>
            <input ref={linkField} value={link} readOnly onFocus={event => event.currentTarget.select()} />
          </label>
          <button type="button" className="button button-card" onClick={() => void copyLink(link)}>
            <Icon name="copy" />Copy link
          </button>
        </div>
        <p className="link-help">Save this link to see guest names and pickup codes. Anyone with the link can view them.</p>
        <p className="copy-status" role="status">{copyStatus}</p>
        <a className="button button-gold full-width" href={link}>Open host view<Icon name="arrow" /></a>
      </div>
    </section>
  }

  return <section className="site-width flow-wrap flow-narrow">
    <div className="flow-heading">
      <h1>Post surplus packs</h1>
      <p>Share what’s ready and where people can pick it up tonight.</p>
    </div>
    <form className="flow-panel post-form" onSubmit={submit}>
      <div className="post-identity">
        <label className="field">
          <span>Host name</span>
          <input name="hostName" maxLength={80} required placeholder="e.g. Al Noor Masjid" />
        </label>
        <label className="field">
          <span>Packs available</span>
          <input name="packs" type="number" inputMode="numeric" min={1} max={200} step={1} required placeholder="1–200" />
        </label>
      </div>
      <label className="field">
        <span>Area</span>
        <input name="area" maxLength={60} required placeholder="e.g. Andheri West" />
      </label>
      <label className="field">
        <span>Pickup note</span>
        <textarea name="pickupNote" rows={2} maxLength={240} required placeholder="e.g. Meet a volunteer at the side gate" />
      </label>
      <fieldset className="window-field">
        <legend>Pickup window</legend>
        <div className="window-choices">
          {[60, 120, 180].map(minutes => <label key={minutes}>
            <input type="radio" name="untilMinutes" value={minutes} checked={untilMinutes === minutes}
              onChange={() => setUntilMinutes(minutes)} />
            <span>{minutes / 60} {minutes === 60 ? 'hour' : 'hours'}</span>
          </label>)}
        </div>
        <p>Starts as soon as you post.</p>
      </fieldset>
      <label className="field">
        <span>Food note <small>Optional</small></span>
        <textarea name="foodNote" rows={2} maxLength={180} placeholder="e.g. Veg pulao, chana and dates" />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="button button-gold full-width" disabled={busy}>
        {busy ? 'Posting…' : 'Post surplus packs'}<Icon name="arrow" />
      </button>
    </form>
  </section>
}

export function HostView({ hostKey }: { hostKey: string }) {
  const [data, setData] = useState<HostData>()
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState<ApiError>()
  const inFlight = useRef<AbortController | null>(null)
  const now = useNow(offset)

  const refresh = useCallback(async () => {
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    try {
      const result = await request<HostData>(`/host/${encodeURIComponent(hostKey)}`, { signal: controller.signal })
      if (controller.signal.aborted) return
      setData(result.data)
      setOffset(result.clockOffset)
      setError(undefined)
    } catch (issue) {
      if (!controller.signal.aborted) {
        setError(issue instanceof ApiError ? issue : new ApiError('Could not load the host view. Try again.', 0))
      }
    }
  }, [hostKey])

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

  const listing = data?.listing

  return <section className="site-width flow-wrap host-wrap">
    <div className="flow-heading">
      <h1>{listing?.hostName ?? 'Host view'}</h1>
      {listing && <p><Icon name="pin" />{listing.area}</p>}
    </div>
    {error && <div className="notice" role="status">
      <p>{error.message}</p>
      {error.status !== 404 && <button type="button" className="button button-card" onClick={refresh}>Try again</button>}
    </div>}
    {!listing && !error && <div aria-busy="true" aria-label="Loading host view" className="skeleton-card">
      <span/><span/><span/><span/>
    </div>}
    {listing && data && <>
      <section className="flow-panel host-summary" aria-labelledby="pickup-heading">
        <div className="host-summary-heading">
          <h2 id="pickup-heading">Pickup details</h2>
          {listing.expiresAt <= now ? <span className="countdown countdown-urgent">Pickup ended</span> :
            <Countdown expiresAt={listing.expiresAt} now={now} />}
        </div>
        <dl className="host-totals">
          <div><dt>Packs left</dt><dd>{listing.packsRemaining}</dd></div>
          <div><dt>Packs claimed</dt><dd>{listing.packsTotal - listing.packsRemaining}</dd></div>
        </dl>
        <div className="pickup-details">
          <p><Icon name="pin" />{listing.pickupNote}</p>
          <p><Icon name="clock" />Pickup until {pickupTime(listing.expiresAt)}</p>
          {listing.foodNote && <p><Icon name="bowl" />{listing.foodNote}</p>}
        </div>
      </section>

      <section className="flow-panel host-claims" aria-labelledby="claims-heading">
        <div className="host-summary-heading">
          <h2 id="claims-heading">Guest claims</h2>
          <button type="button" className="button button-card" onClick={refresh}>Refresh</button>
        </div>
        {data.claims.length === 0 ? <p className="host-empty">Claims will appear here with the guest’s name and pickup code.</p> :
          <table>
            <caption className="sr-only">Guest claims for {listing.hostName}</caption>
            <thead><tr><th scope="col">First name</th><th scope="col">Packs</th><th scope="col">Pickup code</th></tr></thead>
            <tbody>{data.claims.map(claim => <tr key={claim.id}>
              <td>{claim.name}</td><td>{claim.qty}</td><td><strong>{claim.code}</strong></td>
            </tr>)}</tbody>
          </table>}
      </section>
    </>}
  </section>
}
