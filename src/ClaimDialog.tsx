import { useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from './Icons'
import { ApiError, send, type ClaimResult, type Listing } from './lib/api'
import { pickupTime } from './lib/time'
import { Countdown } from './ui'

type Props = {
  listing: Listing
  current: Listing | undefined
  now: number
  onClaim: (result: ClaimResult) => void
  onConflict: () => void
  onClose: () => void
}

export function ClaimDialog({ listing, current, now, onClaim, onConflict, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const previousRequest = useRef<{ name: string; qty: number; key: string } | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [result, setResult] = useState<ClaimResult>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const live = current?.expiresAt === listing.expiresAt ? current : undefined
  const expired = listing.expiresAt <= now || Boolean(current && !live)
  const available = expired ? 0 : Math.min(4, live?.packsRemaining ?? 0)
  const qty = quantity
  const mayBeRetry = previousRequest.current?.qty === qty
  const blocked = expired || (!mayBeRetry && qty > available)

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    heading.current?.focus()
    return () => {
      if (element?.open) element.close()
    }
  }, [])

  useLayoutEffect(() => {
    if (result) heading.current?.focus()
  }, [result])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || blocked) return
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    if (!name) {
      setError('Enter your first name.')
      return
    }

    if (!previousRequest.current || previousRequest.current.name !== name || previousRequest.current.qty !== qty) {
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
      previousRequest.current = { name, qty, key }
    }
    setBusy(true)
    setError('')
    try {
      const { data } = await send<ClaimResult>(`/listings/${listing.id}/claim`, { name, qty }, {
        'If-Match': `"${listing.expiresAt}"`,
        'Idempotency-Key': previousRequest.current.key,
      })
      setResult(data)
      setQuantity(qty)
      onClaim(data)
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not claim these packs. Please try again.')
      if (issue instanceof ApiError && issue.status === 409) {
        previousRequest.current = null
        onConflict()
      }
    } finally {
      setBusy(false)
    }
  }

  return <dialog className="claim-dialog" ref={dialog} aria-labelledby="claim-title" onClose={onClose}
    onCancel={event => { if (busy) event.preventDefault() }}>
    <button className="icon-button close-dialog" type="button" disabled={busy} aria-label="Close"
      onClick={() => dialog.current?.close()}><Icon name="close" /></button>
    {result ? (
      <div className="claim-success">
        <span className="success-mark"><Icon name="check" /></span>
        <h1 id="claim-title" ref={heading} tabIndex={-1}>{listing.isSeed ? 'Demo reservation confirmed' : 'Your iftar is reserved'}</h1>
        <p className="subtle">{quantity} {quantity === 1 ? 'pack' : 'packs'} from {listing.hostName}</p>
        <div className="pickup-code">
          <span>Pickup code</span>
          <strong>{result.code}</strong>
        </div>
        <p className="code-instruction">Show this code at pickup</p>
        {listing.isSeed && <p className="subtle">This demo pickup is for practice only.</p>}
        <div className="pickup-details">
          <p><Icon name="pin" /><span><strong>{listing.area}</strong><br />{listing.pickupNote}</span></p>
          <p><Icon name="clock" />Pick up by {pickupTime(listing.expiresAt)}</p>
        </div>
        <button className="button button-gold full-width" type="button" onClick={() => dialog.current?.close()}>
          Back to the board<Icon name="arrow" />
        </button>
      </div>
    ) : (
      <>
        <h1 id="claim-title" ref={heading} tabIndex={-1}>Claim iftar packs</h1>
        <p className="dialog-host">{listing.hostName} <span>· {listing.area}{listing.isSeed ? " · Demo" : ""}</span></p>
        <div className="dialog-pickup">
          {expired ? <span className="countdown countdown-urgent"><Icon name="clock" />Pickup ended</span> :
            <Countdown expiresAt={listing.expiresAt} now={now} />}
          <p>{listing.pickupNote}</p>
        </div>
        <form className="claim-form" onSubmit={submit}>
          <fieldset className="quantity-field">
            <legend>How many packs?</legend>
            <div className="quantity-row">
              <div className="stepper">
                <button type="button" aria-label="Remove one pack" disabled={busy || qty <= 1}
                  onClick={() => { setQuantity(qty - 1); setError('') }}><Icon name="minus" /></button>
                <output aria-label="Packs to claim">{qty}</output>
                <button type="button" aria-label="Add one pack" disabled={busy || qty >= available}
                  onClick={() => { setQuantity(qty + 1); setError('') }}><Icon name="plus" /></button>
              </div>
              <span className="subtle">Up to 4 packs</span>
            </div>
          </fieldset>
          <label className="field">
            <span>First name</span>
            <input name="name" autoComplete="given-name" maxLength={40} required placeholder="e.g. Amina" onInput={() => setError('')} />
          </label>
          {error ? <p role="alert" className="form-error">{error}</p> :
            blocked && <p role="status" className="form-error">{expired ? 'This pickup window has ended.' :
              available === 0 ? 'All packs have been claimed.' :
                `Only ${available} ${available === 1 ? 'pack is' : 'packs are'} left. Choose a smaller quantity.`}</p>}
          <button type="submit" className="button button-gold full-width" disabled={busy || blocked}>
            {busy ? 'Claiming…' : `Claim ${qty} ${qty === 1 ? 'pack' : 'packs'}`}<Icon name="arrow" />
          </button>
        </form>
      </>
    )}
  </dialog>
}
