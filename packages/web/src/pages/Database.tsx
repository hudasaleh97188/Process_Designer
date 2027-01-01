import { SyncConflict } from '../panels/SyncConflict.tsx'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChartNoAxesCombined, ClipboardCheck, History, LibraryBig, PanelsTopLeft, Settings, Stamp, Store, type LucideIcon } from 'lucide-react'
import { workflowGuard,type DbInfo, type Me } from '../lib/api.ts'
import { openModel } from '../lib/actions.ts'
import { useServer, useTopics, useWs, WorkspaceContext } from '../lib/hooks.ts'
import { prefs, usePrefs } from '../lib/prefs.ts'
import { go, guardNavigation, link, usePath } from '../lib/route.ts'
import { ui, useUi } from '../lib/ui.ts'
import { Workspace } from '../lib/workspace.ts'
import { Explorer } from '../explorer/Explorer.tsx'
import { Inspector } from '../inspector/Inspector.tsx'
import { Designer } from '../shell/Designer.tsx'
import { Palette as CommandPalette } from '../shell/CommandPalette.tsx'
import { Dialogs } from '../shell/Dialogs.tsx'
import { TopBar } from '../shell/TopBar.tsx'
import { Button, Empty, Splitter } from '../ui/ui.tsx'
import { Catalogue } from './Catalogue.tsx'
import { Analysis } from './Analysis.tsx'
import { Checks } from './Checks.tsx'
import { Versions } from './Versions.tsx'
import { Reviews } from './Reviews.tsx'
import { SettingsPage } from './Settings.tsx'
import type { Review } from '../lib/api.ts'

export default function Database({ id, rest, me, signOut }: { id: string; rest: string[]; me: Me; signOut: () => void }) {
  const ws = useMemo(() => new Workspace(id, me), [id])
  useEffect(() => {
    ui.set({ tabs: [], active: undefined, selection: [], focus: undefined, heat: undefined, diff: undefined, spotlight: undefined, panel: undefined, dialog: undefined, placing: undefined, editing: undefined, issues: [] })
    ws.connect()
    if (ws.desktop) workflowGuard(()=>!ws.desktop?.local && ws.connection==='online' && !ws.pending.length)
    if (ws.desktop) guardNavigation(path => {
      if (ws.desktop?.durable || !ws.pending.length || ws.connection === 'closed') return true
      const [, area, nextId] = path.split('/')
      if (area === 'd' && nextId === ws.id) return true
      return window.confirm('This online-only workspace has unsent edits. Leave and lose these edits? Choose Cancel to wait for synchronization.')
    })
    const leave = (e: BeforeUnloadEvent) => { if (ws.pending.length && !ws.desktop?.durable) e.preventDefault() }
    addEventListener('beforeunload', leave)
    return () => { removeEventListener('beforeunload', leave); workflowGuard(()=>true); guardNavigation(); ws.stop() }
  }, [ws])
  return <WorkspaceContext value={ws}><Shell rest={rest} signOut={signOut} /></WorkspaceContext>
}

const AREAS: { id: string; name: string; icon: LucideIcon }[] = [
  { id: '', name: 'Models', icon: PanelsTopLeft }, { id: 'catalogue', name: 'Catalogue', icon: LibraryBig }, { id: 'analysis', name: 'Analysis', icon: ChartNoAxesCombined }, { id: 'checks', name: 'Checks', icon: ClipboardCheck },
  { id: 'versions', name: 'Versions', icon: History }, { id: 'reviews', name: 'Reviews', icon: Stamp },
]

function Shell({ rest, signOut }: { rest: string[]; signOut: () => void }) {
  const ws = useWs(), [area = '', arg, arg2] = rest, p = usePrefs(), path = usePath(), focus = useUi(s => s.focus)
  useTopics(['~status'])
  const db = useServer<DbInfo[]>(ws.desktop?.local?undefined:'/databases').data?.find(d => d.id === ws.id)
  const reviews = useServer<Review[]>(ws.loaded && !ws.desktop?.local ? `/databases/${ws.id}/reviews` : undefined, ['~reviews']).data?.filter(r => r.state === 'open').length ?? 0
  const [narrow, setNarrow] = useState(innerWidth < 1000)
  useEffect(() => { const f = () => setNarrow(innerWidth < 1000); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  useEffect(() => { document.title = db ? `${db.name} – Process Designer` : 'Process Designer' }, [db?.name])
  // The address decides which model is open.
  useEffect(() => { if (ws.loaded && area === 'm' && arg && ui.get().active !== arg) { if (ws.repo.as('model', arg)) openModel(ws, arg); else ui.set({ active: undefined }) } else if (area === '' && ui.get().active) ui.set({ active: undefined }) }, [ws.loaded, area, arg])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), typing = (e.target as Element).closest?.('input,textarea,select,[contenteditable]')
      if (mod && k === 'k') { ui.set({ palette: true }); e.preventDefault() }
      else if (mod && !e.altKey && k === 'z' && !typing) { if (e.shiftKey) ws.redo(); else ws.undo(); e.preventDefault() }
      else if (mod && k === 'y' && !typing) { ws.redo(); e.preventDefault() }
      else if (mod && k === 'f' && !typing && ui.get().active) { ui.set({ palette: true, dialog: undefined }); e.preventDefault() }
      else if (mod && k === 's') e.preventDefault()
      else if (mod && k === 'p' && ui.get().active && ws.repo.as('model', ui.get().active)?.type !== 'matrix') { ui.dialog('export', { modelIds: [ui.get().active], print: true }); e.preventDefault() }
      else if (e.key === '?' && !typing) ui.dialog('shortcuts')
      else if (e.altKey && k === 'n') { ui.dialog('new-model', {}); e.preventDefault() }
      else if (e.altKey && k === '1') prefs.set({ showExplorer: !prefs.get().showExplorer }); else if (e.altKey && k === '2') prefs.set({ showInspector: !prefs.get().showInspector })
    }
    addEventListener('keydown', keys); return () => removeEventListener('keydown', keys)
  }, [ws])

  if (ws.connection === 'closed') return <div className="center-page"><Empty title={ws.closedReason}><Button kind="primary" onClick={() => go('/')}>All databases</Button></Empty></div>
  if (!ws.loaded) return <div className="center-page"><div className="spinner" aria-label="Loading database" /></div>
  const designer = area === '' || area === 'm', explorer = p.showExplorer && designer && !narrow, inspector = p.showInspector && (designer ? area === 'm' || !!focus : (area === 'catalogue' || area === 'analysis') && !!focus) && !narrow
  const current = designer ? '' : area
  const page: ReactNode = designer ? <Designer modelId={area === 'm' ? arg : undefined} /> : area === 'catalogue' ? <Catalogue type={arg} /> : area === 'analysis' ? <Analysis tab={arg ?? 'query'} sub={arg2} /> : area === 'checks' ? <Checks /> : area === 'versions' ? <Versions /> : area === 'reviews' ? <Reviews /> : area === 'settings' ? <SettingsPage tab={arg ?? 'rights'} /> : <Empty title="This page does not exist"><a className="link" {...link(`/d/${ws.id}`)}>Back to the models</a></Empty>
  return (
    <div className="shell">
      <TopBar name={db?.name ?? ws.desktop?.name ?? 'Workspace'} signOut={signOut} />
      {ws.desktop && <SyncConflict ws={ws} /> }
      {!ws.desktop && ws.connection === 'offline' && <div className="offline" role="status">No connection to the server. You can go on working; {ws.pending.length ? `${ws.pending.length} ${ws.pending.length === 1 ? 'change waits' : 'changes wait'} to be saved. Keep this window open.` : 'changes are sent when it is back.'}</div>}
      <div className="shell-main">
        <nav className="rail" aria-label="Areas">
          {AREAS.filter(a=>(!p.simple || !a.id || a.id==="checks") && (!(ws.desktop && (ws.desktop.local || ws.connection!=="online")) || !["reviews","versions"].includes(a.id))).map(a => <RailLink key={a.id} to={a.id === '' ? designerPath(ws) : `/d/${ws.id}/${a.id}`} on={current === a.id} name={a.name} icon={a.icon} count={a.id === 'reviews' ? reviews : 0} />)}
          <span className="grow" />
          {!p.simple && (!ws.desktop || (!ws.desktop.local && ws.connection==='online')) && <><RailLink to={`/p/${ws.id}`} on={path.startsWith('/p/')} name="Portal" icon={Store} /><RailLink to={`/d/${ws.id}/settings`} on={area === 'settings'} name="Settings" icon={Settings} /></>}
        </nav>
        {explorer && <><div className="side" style={{ width: p.explorer }}><Explorer /></div><Splitter value={p.explorer} onResize={v => prefs.set({ explorer: Math.max(190, Math.min(520, v)) })} /></>}
        <main className="center">{page}</main>
        {inspector && <><Splitter invert value={p.inspector} onResize={v => prefs.set({ inspector: Math.max(260, Math.min(620, v)) })} /><div className="side" style={{ width: p.inspector }}><Inspector /></div></>}
      </div>
      <CommandPalette /><Dialogs />
    </div>
  )
}
const designerPath = (ws: Workspace) => { const a = ui.get().tabs.at(-1); return a ? `/d/${ws.id}/m/${a}` : `/d/${ws.id}` }
function RailLink({ to, on, name, icon: I, count = 0 }: { to: string; on: boolean; name: string; icon: LucideIcon; count?: number }) {
  useUi(s => s.tabs)
  return <a {...link(to)} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><I size={19} strokeWidth={1.7} /><span>{name}</span>{count > 0 && <b>{count}</b>}</a>
}
