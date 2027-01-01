import { Component, lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, whenSignedOut, type Me } from './lib/api.ts'
import { go, usePath } from './lib/route.ts'
import { Toasts } from './ui/toast.tsx'
import { Button, Empty, Tooltips } from './ui/ui.tsx'
import { SignIn } from './pages/SignIn.tsx'
import { Home } from './pages/Home.tsx'

const Desktop = lazy(() => import('./pages/Desktop.tsx').then(m=>({default:m.Desktop})))
const Database = lazy(() => import('./pages/Database.tsx'))
const Portal = lazy(() => import('./pages/Portal.tsx'))
const Admin = lazy(() => import('./pages/Admin.tsx'))

class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) { return { error } }
  override render() {
    if (!this.state.error) return this.props.children
    return <div className="center-page"><Empty title="This page ran into a problem"><p>Check your save status before reloading.</p><pre className="error-text">{this.state.error.message}</pre><Button kind="primary" onClick={() => location.reload()}>Reload</Button></Empty></div>
  }
}

export function App() {
  if (window.desktop) return <Boundary><Suspense fallback={<div className="spinner" />}><Desktop /></Suspense><Toasts /><Tooltips /></Boundary>
  return <WebApp />
}
function WebApp() {
  const [state, setState] = useState<{ me: Me | null; setup: boolean; code: boolean } | undefined>()
  const [error, setError] = useState('')
  const path = usePath()
  const load = useCallback(() => { setError(''); api<{ user: Me | null; setup: boolean; code: boolean }>('GET', '/state').then(s => setState({ me: s.user, setup: s.setup, code: s.code }), (e: Error) => setError(e.message)) }, [])
  useEffect(() => { load(); whenSignedOut(() => setState(s => (s?.me ? { ...s, me: null } : s))) }, [load])

  let page: ReactNode
  if (error) page = <div className="center-page"><Empty title="Process Designer is not available"><p>{error}</p><Button kind="primary" onClick={load}>Try again</Button></Empty></div>
  else if (!state) page = null
  else if (!state.me) page = <SignIn setup={state.setup} code={state.code} onDone={load} />
  else {
    const me = state.me
    const signOut = () => { void api('POST', '/logout').finally(() => { go('/'); load() }) }
    const [, area, id, ...rest] = path.split('/')
    page = area === 'd' && id ? <Database key={id} id={id} rest={rest} me={me} signOut={signOut} /> : area === 'p' && id ? <Portal key={id} id={id} modelId={rest[0]} me={me} /> : area === 'admin' ? <Admin tab={id} me={me} signOut={signOut} /> : <Home me={me} signOut={signOut} />
  }
  return <Boundary><Suspense fallback={<div className="center-page"><div className="spinner" aria-label="Loading" /></div>}>{page}</Suspense><Toasts /><Tooltips /></Boundary>
}
