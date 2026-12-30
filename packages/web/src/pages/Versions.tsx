import { useMemo, useState } from 'react'
import { Eye, GitCompare, RotateCcw, Trash2 } from 'lucide-react'
import { compareModels, compareNames, compareRepos, modelType, Repo, type Entity, type RepoChange } from '@pd/core'
import { api, type HistoryEntry, type VersionInfo } from '../lib/api.ts'
import { Viewer } from '../canvas/Viewer.tsx'
import { HistoryList } from '../inspector/History.tsx'
import { label, openModel, server } from '../lib/actions.ts'
import { ago, dateTime, plural, useServer, useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { usePrefs } from '../lib/prefs.ts'
import { ui } from '../lib/ui.ts'
import { showDiff } from '../shell/Dialogs.tsx'
import { DataTable } from '../ui/DataTable.tsx'
import { toast } from '../ui/toast.tsx'
import { Button, Checkbox, Dialog, Empty, IconButton, Tabs } from '../ui/ui.tsx'

export function Versions() {
  const ws = useWs(), [tab, setTab] = useState<'versions' | 'changes'>('versions')
  return <section className="page-main"><header className="page-head"><h1>Versions</h1><Tabs value={tab} onChange={setTab} tabs={[{ id: 'versions', label: 'Saved versions' }, { id: 'changes', label: 'All changes' }]} /><span className="grow" />{ws.access.can(ws.repo.childGroups(null)[0], 'write') && <Button kind="primary" onClick={() => ui.dialog('version', {})}>Save a version</Button>}</header>{tab === 'versions' ? <Saved /> : <Changes />}</section>
}
function Saved() {
  const ws = useWs(), { data, error } = useServer<VersionInfo[]>(`/databases/${ws.id}/versions`, ['~versions']), [open, setOpen] = useState<{ v: VersionInfo; repo: Repo } | undefined>(), [busy, setBusy] = useState('')
  const load = async (v: VersionInfo) => { setBusy(v.id); try { setOpen({ v, repo: new Repo((await api<{ entities: Entity[] }>('GET', `/databases/${ws.id}/versions/${v.id}`)).entities) }) } catch (e) { toast((e as Error).message, 'error') } setBusy('') }
  if (error) return <Empty title={error} />
  if (!data) return <div className="spinner" />
  if (open) return <Contents {...open} onBack={() => setOpen(undefined)} />
  return <div className="page-scroll">{!data.length && <Empty title="No versions yet">Save one before larger changes, so that you can compare and go back.</Empty>}<table className="table"><tbody>{data.map(v => { const m = ws.repo.as('model', v.modelId ?? undefined); return <tr key={v.id}><td className="num">{v.number}</td><td><strong>{v.name || (v.modelId ? 'Model version' : 'Version')}</strong>{v.note && <small>{v.note}</small>}</td><td>{v.modelId ? m ? <button className="link" onClick={() => openModel(ws, m.id)}>{label(m)}</button> : 'Deleted model' : 'Whole database'}</td><td className="muted" data-tip={dateTime(v.at)}>{v.user}, {ago(v.at)}</td><td className="end"><Button small busy={busy === v.id} onClick={() => { void load(v) }}><Eye size={13} />Open</Button><IconButton label="Delete version" onClick={() => { if (confirm(`Delete version ${v.number}? This cannot be undone.`)) void server(ws, 'DELETE', `/versions/${v.id}`, undefined, 'Version deleted') }}><Trash2 size={14} /></IconButton></td></tr> })}</tbody></table></div>
}
function Contents({ v, repo, onBack }: { v: VersionInfo; repo: Repo; onBack: () => void }) {
  const ws = useWs(), { locale } = usePrefs(), models = repo.ofKind('model').filter(m => m.type !== 'matrix' && (!v.modelId || m.id === v.modelId)).sort((a, b) => compareNames(label(a), label(b)))
  const [at, setAt] = useState(models[0]?.id), [view, setView] = useState<'models' | 'changes'>('models'), [restoring, setRestoring] = useState(false), [defs, setDefs] = useState(false)
  const changes = useMemo<RepoChange[]>(() => (view === 'changes' ? compareRepos(repo, ws.repo, locale) : []), [view, ws.repo.revision])
  const compare = () => { if (at && ws.repo.has(at)) { showDiff(ws, at, compareModels({ repo, modelId: at }, { repo: ws.repo, modelId: at }, locale), `Changes since version ${v.number}${v.name ? ` “${v.name}”` : ''}`); ui.dialog('diff') } }
  return (
    <div className="version-open">
      <div className="strip"><button className="link" onClick={onBack}>All versions</button><strong>Version {v.number}{v.name && ` · ${v.name}`}</strong><span className="muted">{dateTime(v.at)}</span><span className="grow" />{!v.modelId && <Tabs value={view} onChange={setView} tabs={[{ id: 'models', label: 'Models' }, { id: 'changes', label: 'Changes since then' }]} />}</div>
      {view === 'changes' ? <DataTable rows={changes} keyOf={c => c.id} onRow={c => { if (ws.repo.as('model', c.id)) openModel(ws, c.id) }} columns={[{ id: 'k', name: 'Change', value: c => c.kind, view: c => <span className={`tag ${c.kind}`}>{{ added: 'Added', removed: 'Removed', changed: 'Changed' }[c.kind]}</span>, width: 100 }, { id: 't', name: 'Type', value: c => c.type }, { id: 'n', name: 'Name', value: c => c.label }, { id: 'd', name: 'Details', value: c => c.detail.join('; ') }]} empty={<Empty title="Nothing has changed" />} />
        : <div className="split-page"><nav className="type-nav">{models.map(m => <button key={m.id} type="button" className={m.id === at ? 'on' : ''} onClick={() => setAt(m.id)}><ModelIcon type={m.type} /><span>{label(m)}</span></button>)}</nav>
          {at && <section className="page-main"><div className="row pad"><span className="muted">{modelType(repo.need('model', at).type).name}</span><span className="grow" /><Button small disabled={!ws.repo.has(at)} onClick={compare}><GitCompare size={13} />Compare with now</Button><Button small onClick={() => setRestoring(true)}><RotateCcw size={13} />Restore this model</Button></div><Viewer key={at} repo={repo} modelId={at} locale={locale} label={label(repo.get(at))} /></section>}</div>}
      {restoring && at && <Dialog title={`Restore “${label(repo.get(at))}”?`} onClose={() => setRestoring(false)} footer={<><Button onClick={() => setRestoring(false)}>Cancel</Button><Button kind="primary" onClick={() => { setRestoring(false); void server(ws, 'POST', `/versions/${v.id}/restore`, { modelId: at, definitions: defs ? 'update' : 'keep' }, 'Model restored').then(ok => { if (ok) setTimeout(() => { if (ws.repo.has(at)) openModel(ws, at) }, 300) }) }}>Restore</Button></>}><div className="stack"><p>The diagram goes back to how it was in version {v.number}. The change appears in the history and can be taken back.</p><Checkbox checked={defs} onChange={setDefs}>Also bring back the names and attributes its objects had then. This affects other models that use them</Checkbox></div></Dialog>}
    </div>
  )
}
function Changes() {
  const ws = useWs(), [older, setOlder] = useState<HistoryEntry[]>([]), { data } = useServer<HistoryEntry[]>(`/databases/${ws.id}/history?limit=60`, ['~history']), all = [...(data ?? []), ...older.filter(o => !data?.some(d => d.seq === o.seq))]
  if (!data) return <div className="spinner" />
  return <div className="page-scroll narrow"><HistoryList items={all} />{!all.length && <Empty title="No changes yet" />}{all.length >= 60 && <Button onClick={() => { void api<HistoryEntry[]>('GET', `/databases/${ws.id}/history?limit=60&before=${all.at(-1)!.seq}`).then(m => { if (m.length) setOlder([...older, ...m]); else toast(`That was the first of ${plural(all.length, 'change')}`) }) }}>Older changes</Button>}</div>
}
