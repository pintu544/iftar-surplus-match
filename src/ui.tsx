import { Icon, Crescent } from './Icons'
import { formatCountdown, pickupTime } from './lib/time'

export function Header({ board = false }: { board?: boolean }) {
  return <header className="site-header">
    <div className="site-width header-inner">
      <a className="brand" href="/" aria-label="Iftar Surplus Match home">
        <span className="brand-mark"><Crescent /></span>
        <span className="brand-text"><strong>Iftar</strong>{' '}<span>Surplus Match</span></span>
      </a>
      <nav aria-label="Main">
        {board ?
          <a className="button button-outline header-action" href="/post"><Icon name="plus" />Post surplus packs</a> :
          <a className="button button-outline header-action" href="/"><Icon name="back" />Back to board</a>}
      </nav>
    </div>
  </header>
}

export function Footer() {
  return <footer className="site-footer">
    <div className="site-width footer-inner">
      <p><Crescent />Host-prepared, same-evening pickup. Claim only what you'll eat.</p>
      <p>Built by <strong>Pintu Kumar</strong></p>
    </div>
  </footer>
}

export function Countdown({ expiresAt, now }: { expiresAt: number; now: number }) {
  const remaining = expiresAt - now
  const urgency = remaining < 600_000 ? 'urgent' : remaining < 1_800_000 ? 'soon' : 'normal'
  return <span className={`countdown countdown-${urgency}`} role="timer" aria-live="off">
    <Icon name="clock" />
    <span aria-hidden="true">{formatCountdown(remaining)} left</span>
    <span className="sr-only">Pickup until {pickupTime(expiresAt)}</span>
  </span>
}
