import { createRoot } from 'react-dom/client'
import { Board } from './Board'
import { HostView, PostView } from './HostViews'
import { Footer, Header } from './ui'
import './index.css'

function App() {
  const path = window.location.pathname.replace(/\/$/, '')
  const queryKey = new URLSearchParams(window.location.search).get('host')
  const hostKey = path.startsWith('/host/') ? path.slice(6) : queryKey
  const posting = hostKey === null && path === '/post'
  const board = hostKey === null && !posting

  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <Header board={board} />
    <main id="main-content" tabIndex={-1}>
      {hostKey !== null ? <HostView hostKey={hostKey} /> : posting ? <PostView /> : <Board />}
    </main>
    <Footer />
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
