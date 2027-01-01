import { useCallback, useEffect, useRef, useState } from 'react'
import { Database, Download, Ellipsis, FileUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { importAml, parseDump, type Entity } from '@pd/core'
import { api, type DbInfo, type Me } from '../lib/api.ts'
import { ago, plural } from '../lib/hooks.ts'
import { go, link } from '../lib/route.ts'
import { UserMenu } from '../shell/UserMenu.tsx'
import { toast } from '../ui/toast.tsx'
import { Button, Dialog, Empty, Field, MenuButton, Segmented } from '../ui/ui.tsx'

export function Home({ me, signOut }: { me: Me; signOut: () => void }) {
  const [list, setList] = useState<DbInfo[] | undefined>(), [dialog, setDialog] = useState<{ kind: 'new' } | { kind: 'edit' | 'delete'; db: DbInfo } | undefined>()
  const load = useCallback(() => { void api<DbInfo[]>('GET', '/databases').then(setList, (e: Error) => toast(e.message, 'error')) }, [])
  useEffect(() => { document.title = 'Process Designer'; load() }, [load])
  return (
    <div className="page-shell">
      <header className="topbar"><a className="brand" {...link('/')}><img src="/icon.svg" alt="" width={22} height={22} />Process Designer</a><span className="grow" /><UserMenu me={me} signOut={signOut} /></header>
      <main className="home">
        <div className="home-head"><h1>Databases</h1>{me.role === 'admin' && <Button kind="primary" onClick={() => setDialog({ kind: 'new' })}><Plus size={15} />New database</Button>}</div>
        {list?.length === 0 && <Empty title="No databases yet" icon={<Database size={28} strokeWidth={1.4} />}><p>{me.role === 'admin' ? 'Create one, or import an ARIS XML export.' : 'Ask an administrator to give you access to a database.'}</p></Empty>}
        <ul className="db-list">
          {list?.map(d => (
            <li key={d.id}>
              <a {...link(`/d/${d.id}`)}><strong>{d.name}</strong>{d.description && <span className="muted">{d.description}</span>}<span className="facts">{plural(d.models, 'model')}<i />{plural(d.objects, 'object')}<i />Changed {ago(d.updatedAt)}{d.online > 0 && <><i /><b className="online">{plural(d.online, 'person', 'people')} working</b></>}</span></a>
              <Button kind="ghost" onClick={() => go(`/p/${d.id}`)}>Open portal</Button>
              <MenuButton label={`More for ${d.name}`} align="end" className="icon-btn" items={[
                me.role==='admin' && { label:d.offline?'Disable desktop offline access':'Allow desktop offline access',run:()=>{void api('PUT','/databases/'+d.id+'/offline',{enabled:!d.offline}).then(load,(e:Error)=>toast(e.message,'error'))} },
                { label: 'Rename…', icon: <Pencil size={14} />, disabled: d.level !== 'manage', run: () => setDialog({ kind: 'edit', db: d }) },
                { label: 'Download a copy', icon: <Download size={14} />, run: () => { location.href = `/api/databases/${d.id}/export` } },
                { label: 'Download as ARIS XML', icon: <Download size={14} />, run: () => { location.href = `/api/databases/${d.id}/export?format=aml` } },
                me.role === 'admin' && 'line', me.role === 'admin' && { label: 'Delete…', icon: <Trash2 size={14} />, danger: true, run: () => setDialog({ kind: 'delete', db: d }) },
              ]}><Ellipsis size={16} /></MenuButton>
            </li>
          ))}
        </ul>
      </main>
      {dialog?.kind === 'new' && <NewDatabase onClose={() => setDialog(undefined)} />}
      {dialog?.kind === 'edit' && <EditDatabase db={dialog.db} onClose={() => { setDialog(undefined); load() }} />}
      {dialog?.kind === 'delete' && <DeleteDatabase db={dialog.db} onClose={() => { setDialog(undefined); load() }} />}
    </div>
  )
}

function NewDatabase({ onClose }: { onClose: () => void }) {
  const [source, setSource] = useState<'empty' | 'sample' | 'file'>('empty'), [name, setName] = useState(''), [everyone, setEveryone] = useState('write'), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [file, setFile] = useState<{ name: string; entities: Entity[]; warnings: string[] } | undefined>()
  const input = useRef<HTMLInputElement>(null)
  const read = async (f: File | undefined) => {
    if (!f) return
    setError('')
    try {
      const text = await f.text()
      const r = text.trimStart().startsWith('{') ? { entities: parseDump(text).entities, warnings: [] } : importAml(text)
      setFile({ name: f.name, entities: r.entities, warnings: r.warnings }); if (!name) setName(f.name.replace(/\.(pdb\.json|xml|json)$/i, ''))
    } catch (e) { setError((e as Error).message) }
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { go(`/d/${(await api<{ id: string }>('POST', '/databases', { name, everyone, source, ...(source === 'file' ? { entities: file?.entities } : {}) })).id}`) } catch (x) { setError((x as Error).message); setBusy(false) }
  }
  return (
    <Dialog title="New database" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" type="submit" form="new-db" busy={busy} disabled={source === 'file' && !file}>Create database</Button></>}>
      <form id="new-db" className="stack" onSubmit={submit}>
        <Segmented label="Start with" value={source} onChange={setSource} options={[{ id: 'empty', label: 'Empty' }, { id: 'sample', label: 'Example content' }, { id: 'file', label: 'From a file' }]} />
        {source === 'file' && <div className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void read(e.dataTransfer.files[0]) }}>
          <FileUp size={20} strokeWidth={1.5} /><p>{file ? <><strong>{file.name}</strong><br />{plural(file.entities.filter(x => x.kind === 'model').length, 'model')}, {plural(file.entities.filter(x => x.kind === 'obj').length, 'object')}</> : 'ARIS XML export (AML) or a Process Designer file'}</p>
          <Button onClick={() => input.current?.click()}>Choose file</Button><input ref={input} type="file" hidden accept=".xml,.json" onChange={e => { void read(e.target.files?.[0]) }} />
        </div>}
        {source === 'file' && !!file?.warnings.length && <details className="notice"><summary>{plural(file.warnings.length, 'note')} about this file</summary><ul>{file.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
        <Field label="Name"><input required maxLength={200} value={name} onChange={e => setName(e.target.value)} data-autofocus /></Field>
        <Field label="Everyone on this server may" hint="Rights can be refined for each folder later"><select value={everyone} onChange={e => setEveryone(e.target.value)}><option value="write">Read and change it</option><option value="read">Read it</option><option value="none">Not see it</option></select></Field>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>
    </Dialog>
  )
}
function EditDatabase({ db, onClose }: { db: DbInfo; onClose: () => void }) {
  const [name, setName] = useState(db.name), [description, setDescription] = useState(db.description)
  return <Dialog title="Rename database" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" type="submit" form="edit-db">Save</Button></>}>
    <form id="edit-db" className="stack" onSubmit={e => { e.preventDefault(); void api('PATCH', `/databases/${db.id}`, { name, description }).then(onClose, (x: Error) => toast(x.message, 'error')) }}><Field label="Name"><input required value={name} onChange={e => setName(e.target.value)} /></Field><Field label="Description"><textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} /></Field></form>
  </Dialog>
}
function DeleteDatabase({ db, onClose }: { db: DbInfo; onClose: () => void }) {
  const [text, setText] = useState('')
  return <Dialog title={`Delete “${db.name}”?`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="danger" disabled={text !== db.name} onClick={() => { void api('DELETE', `/databases/${db.id}`).then(() => { toast('Database deleted'); onClose() }, (x: Error) => toast(x.message, 'error')) }}>Delete database</Button></>}>
    <div className="stack"><p>All {plural(db.models, 'model')} and {plural(db.objects, 'object')}, their versions and history are removed for everybody. This cannot be undone.</p><Field label={`Type “${db.name}” to confirm`}><input value={text} onChange={e => setText(e.target.value)} /></Field></div>
  </Dialog>
}
