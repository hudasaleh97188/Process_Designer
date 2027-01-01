import { Sparkles, Check, ChevronDown, Cloud, CloudOff, LoaderCircle, Search } from 'lucide-react'
import type { DbInfo } from '../lib/api.ts'
import { label, openModel } from '../lib/actions.ts'
import { useServer, useTopics, useWs } from '../lib/hooks.ts'
import { go, link } from '../lib/route.ts'
import { ui } from '../lib/ui.ts'
import { MenuButton, toneOf } from '../ui/ui.tsx'
import { UserMenu } from './UserMenu.tsx'

export function TopBar({ name, signOut }: { name: string; signOut: () => void }) {
  const ws = useWs(), { data } = useServer<DbInfo[]>(ws.desktop?undefined:'/databases')
  useTopics(['~status', '~peers'])
  const people = [...new Map(ws.peers.map(p => [p.userId, p])).values()].filter(p => p.userId !== ws.me.id)
  return (
    <header className="topbar">
      <a className="brand" {...link('/')} aria-label="All databases" data-tip="All databases"><img src="/icon.svg" alt="" width={22} height={22} /></a>
      <MenuButton className="btn ghost db-name" items={[...(data ?? []).map(d => ({ label: d.name, checked: d.id === ws.id, run: () => go(`/d/${d.id}`) })), 'line', { label: 'All databases', run: () => go('/') }]}><span>{name}</span><ChevronDown size={14} /></MenuButton>
      <span className="grow" />
      <button type="button" className="command-box" onClick={() => ui.set({ palette: true })}><Search size={14} /><span>Search or run a command</span><kbd>Ctrl K</kbd></button>
      <span className="grow" />
      <div className="peers">{people.slice(0, 5).map(p => { const m = ws.repo.as('model', p.modelId); return <button key={p.userId} type="button" className="peer-btn" style={{ background: toneOf(p.userId) }} data-tip={m ? `${p.name} is in “${label(m)}”` : p.name} aria-label={p.name} onClick={() => { if (m) openModel(ws, m.id) }}>{initials(p.name)}</button> })}{people.length > 5 && <span className="muted">+{people.length - 5}</span>}</div>
      {ws.desktop?.local && <button className="btn assistant-button" onClick={()=>ui.dialog('assistant')}><Sparkles size={15}/>Designer AI</button>}
      {ws.desktop?.practice && <div className="practice-controls"><b>Practice</b><button className="btn ghost" onClick={()=>ws.desktop?.togglePractice()}>{ws.desktop.paused?'Reconnect':'Go offline'}</button></div>}
      {ws.desktop ? <span role="status" className="desktop-status">{ws.desktop.status}{ws.pending.length>0?' · '+ws.pending.length+' pending':''}</span> : <span className={`sync ${ws.connection}`} role="status" data-tip={ws.connection === 'offline' ? 'No connection' : ws.pending.length ? 'Saving' : 'All changes are saved'}>{ws.connection === 'offline' ? <CloudOff size={16} /> : ws.pending.length ? <LoaderCircle size={16} className="spin" /> : ws.connection === 'online' ? <><Cloud size={16} /><Check size={9} strokeWidth={3} /></> : <LoaderCircle size={16} className="spin" />}<span className="sr">{ws.pending.length ? 'Saving' : ws.connection === 'online' ? 'Saved' : 'Not connected'}</span></span>}
      {ws.desktop ? <button className="btn ghost" onClick={()=>go('/')}>Projects</button> : <UserMenu me={ws.me} signOut={signOut} />}
    </header>
  )
}
const initials = (n: string) => { const p = n.trim().split(/\s+/); return ((p[0]?.[0] ?? '?') + (p.length > 1 ? p.at(-1)![0] : '')).toUpperCase() }
