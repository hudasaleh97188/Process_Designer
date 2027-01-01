import { Guide } from './Guide.tsx'
import { lower } from '@pd/core'
import { lazy, Suspense, useMemo, useRef, useState, type ComponentType } from 'react'
import { FileUp } from 'lucide-react'
import {
  allowedSymbols, assignableModelTypes, assignModel, compareModels, compareNames, consolidate, createAssignedModel, createModel, createObject, epcToBpmn, generateModel, generationScope, matrixOptions, modelType, modelTypes, nameOf, normalize, objectTypes, relationsBetween, Repo, saveFragment, type Entity, type GroupEntity, type Id, type ModelDiff, type View,
} from '@pd/core'
import { SymbolThumb } from '../canvas/Thumb.tsx'
import { activeFilter } from '../canvas/ops.ts'
import { api, type People, type VersionInfo } from '../lib/api.ts'
import { label, openModel, reallyRemove, server, targetFolder } from '../lib/actions.ts'
import { exportModels, importParsed, parseFile, printModels, type Format, type Parsed, type PrintOptions } from '../lib/files.ts'
import { ago, plural, useServer, useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { prefs } from '../lib/prefs.ts'
import { ui, useUi } from '../lib/ui.ts'
import type { Workspace } from '../lib/workspace.ts'
import { toast } from '../ui/toast.tsx'
import { Button, Checkbox, Dialog, Empty, Field, Segmented } from '../ui/ui.tsx'
import { Picker, useObjectChoices } from '../ui/Picker.tsx'

const Assistant=lazy(()=>import('../assistant/Assistant.tsx'))

export function Dialogs() {
  const d = useUi(s => s.dialog)
  const ws=useWs()
  if(d?.kind==='assistant' && ws.desktop?.local)return <Suspense fallback={null}><Assistant/></Suspense>
  const Body = d && DIALOGS[d.kind]
  return Body ? <Body key={JSON.stringify(d)} {...d} /> : null
}
const Foot = ({ ok, form, disabled, danger, busy, onOk }: { ok: string; form?: string; disabled?: boolean; danger?: boolean; busy?: boolean; onOk?: () => void }) => <><Button onClick={ui.close}>Cancel</Button><Button kind={danger ? 'danger' : 'primary'} {...(form ? { type: 'submit' as const, form } : {})} {...(onOk ? { onClick: onOk } : {})} disabled={!!disabled} busy={!!busy}>{ok}</Button></>

export function FolderSelect({ value, onChange }: { value: Id; onChange: (v: Id) => void }) {
  const ws = useWs()
  const list = useMemo(() => { const out: { g: GroupEntity; depth: number }[] = []; const walk = (p: Id | null, depth: number) => { for (const g of ws.repo.childGroups(p).sort((a, b) => a.order - b.order || compareNames(label(a), label(b)))) { if (ws.access.can(g, 'write')) out.push({ g, depth }); walk(g.id, depth + 1) } }; walk(null, 0); return out }, [ws.repo.revision])
  return <select value={value} onChange={e => onChange(e.target.value)}>{list.map(({ g, depth }) => <option key={g.id} value={g.id}>{'\u2003'.repeat(depth)}{label(g)}</option>)}</select>
}
const writable = (ws: Workspace, wanted: Id | undefined): Id => { const w = ws.repo.as('group', wanted ?? targetFolder(ws)); return w && ws.access.can(w, 'write') ? w.id : ws.repo.ofKind('group').find(g => ws.access.can(g, 'write'))?.id ?? w?.id ?? '' }

function NewModel({ groupId, type: preset, ownerId, name: proposal }: { groupId?: Id; type?: string; ownerId?: Id; name?: string }) {
  const ws = useWs(), owner = ws.repo.as('obj', ownerId), filter = activeFilter(ws)
  const [type, setType] = useState(preset ?? 'epc'), [name, setName] = useState(proposal ?? ''), [folder, setFolder] = useState(() => writable(ws, groupId)), [q, setQ] = useState(''), [row, setRow] = useState('function'), [col, setCol] = useState('role')
  const best = owner ? assignableModelTypes(owner.type) : [], list = [...modelTypes.values()].filter(m => (!filter.modelTypes || filter.modelTypes.includes(m.id)) && normalize(`${m.name} ${m.description}`).includes(normalize(q)))
  const views = ['Process', 'Organisation', 'Data', 'Application', 'Product', 'Strategy', 'Risk', 'Customer', 'Structure'] as View[]
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const id = ws.run(`Created “${name}”`, d => {
      const m = ownerId ? createAssignedModel(d, { ownerId, type, name, groupId: folder }, ws.ctx()) : createModel(d, { type, name, groupId: folder }, ws.ctx())
      if (type === 'matrix') d.set(m, 'matrix', { rowType: row, colType: col, cxnType: matrixOptions(row, col)[0]?.id ?? 'related', rows: [], cols: [] })
      return m
    })
    ui.close(); if (id) openModel(ws, id)
  }
  const card = (id: string) => { const m = modelType(id); return <button key={id} type="button" role="radio" aria-checked={type === id} className={type === id ? 'on' : ''} onClick={() => setType(id)} onDoubleClick={() => { if (name.trim()) document.querySelector<HTMLFormElement>('#new-model')?.requestSubmit() }}><ModelIcon type={id} size={18} /><span><strong>{m.name}</strong><small>{m.description}</small></span></button> }
  return (
    <Dialog title={owner ? `New detail model for “${label(owner)}”` : 'New model'} width={760} tall onClose={ui.close} footer={<Foot ok="Create model" form="new-model" disabled={!name.trim()} />}>
      <form id="new-model" className="new-model" onSubmit={submit}>
        <div className="stack">
          <Field label="Name"><input data-autofocus required dir="auto" value={name} onChange={e => setName(e.target.value)} /></Field>
          <Field label="Folder"><FolderSelect value={folder} onChange={setFolder} /></Field>
          <Field label="Choose by purpose"><select value={type} onChange={e=>setType(e.target.value)}>
            {!['epc','bpmn','orgChart','vacd','matrix','riskControl'].includes(type) && <option value={type}>{modelType(type).name}</option>}
            {Object.entries({epc:'Describe a process',bpmn:'Map a BPMN workflow',orgChart:'Show reporting lines',vacd:'Map a process landscape',matrix:'Compare relationships',riskControl:'Document risks and controls'}).filter(([id])=>!filter.modelTypes||filter.modelTypes.includes(id)).map(([id,title])=><option key={id} value={id}>{title}</option>)}
          </select></Field>
          <div className="type-preview"><strong>{modelType(type).name}</strong><p className="muted">{modelType(type).description}</p>{type === 'matrix' ? <><Field label="Rows"><select value={row} onChange={e => setRow(e.target.value)}>{[...objectTypes.values()].filter(t => t.id !== 'rule').map(t => <option key={t.id} value={t.id}>{t.plural}</option>)}</select></Field><Field label="Columns"><select value={col} onChange={e => setCol(e.target.value)}>{[...objectTypes.values()].filter(t => t.id !== 'rule' && relationsBetween(row, t.id).length + relationsBetween(t.id, row).length > 0).map(t => <option key={t.id} value={t.id}>{t.plural}</option>)}</select></Field></> : <div className="symbols">{allowedSymbols(type).filter(s => !s.container).slice(0, 8).map(s => <span key={s.id} data-tip={s.name}><SymbolThumb symbol={s.id} w={48} h={28} /></span>)}</div>}</div>
        </div>
        <div className="type-list" role="radiogroup" aria-label="Type of model">
          <input aria-label="Find a model type" placeholder="Find a model type" value={q} onChange={e => setQ(e.target.value)} />
          {best.length > 0 && !q && <section><h3>Suggested</h3>{best.map(card)}</section>}
          {views.map(v => { const l = list.filter(m => m.view === v && !(best.includes(m.id) && !q)); return l.length > 0 && <section key={v}><h3>{v}</h3>{l.map(m => card(m.id))}</section> })}
        </div>
      </form>
    </Dialog>
  )
}

function NewObject({ groupId, type: preset }: { groupId?: Id; type?: string }) {
  const ws = useWs(), [type, setType] = useState(preset ?? 'role'), [text, setText] = useState(''), [folder, setFolder] = useState(() => writable(ws, groupId))
  const names = [...new Set(text.split('\n').map(s => s.trim()).filter(Boolean))], known = names.filter(n => ws.repo.objsOfType(type).some(o => normalize(nameOf(o, prefs.get().locale)) === normalize(n)))
  const submit = (e: React.FormEvent) => { e.preventDefault(); const fresh = names.filter(n => !known.includes(n)); if (fresh.length) { const ids = ws.run(`Created ${plural(fresh.length, 'object')}`, d => fresh.map(name => createObject(d, { type, name, groupId: folder }, ws.ctx()))); if (ids?.length) ui.set({ focus: ids[0], selection: [] }) } ui.close() }
  return <Dialog title="New object" onClose={ui.close} footer={<Foot ok={names.length > 1 ? `Create ${names.length - known.length} objects` : 'Create object'} form="new-object" disabled={names.length === known.length} />}>
    <form id="new-object" className="stack" onSubmit={submit}>
      <Field label="Type"><select value={type} onChange={e => setType(e.target.value)}>{[...objectTypes.values()].filter(t => !['rule', 'annotation', 'lane'].includes(t.id)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      <Field label="Name" hint={known.length ? `Already there and skipped: ${known.join(', ')}` : objectTypes.get(type)?.naming ?? 'One per line creates several'}><textarea data-autofocus dir="auto" rows={3} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit() }} /></Field>
      <Field label="Folder"><FolderSelect value={folder} onChange={setFolder} /></Field>
    </form></Dialog>
}

function Delete({ ids }: { ids: Id[] }) {
  const ws = useWs(), [withObjects, setWith] = useState(false), items = ids.map(id => ws.repo.get(id)).filter((e): e is Entity => !!e)
  const groups = new Set(items.filter(e => e.kind === 'group').flatMap(g => ws.repo.groupSubtree(g.id))), models = [...ws.repo.ofKind('model').filter(m => groups.has(m.groupId)), ...items.filter(e => e.kind === 'model')]
  const objs = [...ws.repo.ofKind('obj').filter(o => groups.has(o.groupId)), ...items.filter(e => e.kind === 'obj')], places = objs.flatMap(o => ws.repo.occsOfDef(o.id)), inModels = new Set(places.map(o => o.modelId))
  const one = items.length === 1 ? items[0] : undefined
  return <Dialog title={one ? `Delete “${label(one)}”?` : `Delete ${items.length} items?`} onClose={ui.close} footer={<Foot ok="Delete" danger onOk={() => { ui.close(); reallyRemove(ws, ids, withObjects) }} />}>
    <div className="stack">
      {one?.kind === 'obj' ? <><p>{places.length ? `It is removed from ${plural(inModels.size, 'model')}, together with its connections:` : 'It is not used in any model.'}</p>{inModels.size > 0 && <ul className="plain">{[...inModels].slice(0, 8).map(m => <li key={m}>{label(ws.repo.get(m))}</li>)}{inModels.size > 8 && <li>and {inModels.size - 8} more</li>}</ul>}</>
        : <p>{[models.length && plural(models.length, 'model'), objs.length && plural(objs.length, 'object'), groups.size && plural(groups.size, 'folder')].filter(Boolean).join(', ')} will be deleted.{places.length > 0 && ` The objects disappear from ${plural(inModels.size, 'model')}.`}</p>}
      {models.length > 0 && <Checkbox checked={withObjects} onChange={setWith}>Also delete objects that no other model uses</Checkbox>}
      <p className="muted">You can undo this.</p>
    </div></Dialog>
}

function Usage({ id }: { id: Id }) {
  const ws = useWs(), e = ws.repo.get(id), occs = ws.repo.occsOfDef(id), by = new Map<Id, Id[]>()
  for (const o of occs) by.set(o.modelId, [...(by.get(o.modelId) ?? []), o.id])
  return <Dialog title={`Where “${label(e)}” is used`} onClose={ui.close}>{by.size ? <ul className="link-list big">{[...by].sort((a, b) => compareNames(label(ws.repo.get(a[0])), label(ws.repo.get(b[0])))).map(([m, list]) => { const x = ws.repo.need('model', m); return <li key={m}><button onClick={() => { ui.close(); openModel(ws, m, list) }}><ModelIcon type={x.type} /><span dir="auto">{label(x)}<small>{ws.repo.groupPath(x.groupId).reverse().slice(1).map(label).join(' / ')}</small></span>{list.length > 1 && <small>{list.length}×</small>}</button></li> })}</ul> : <Empty title="Not used in any model">You can drag it from the explorer into a model.</Empty>}</Dialog>
}
function Assign({ ownerId }: { ownerId: Id }) {
  const ws = useWs(), have = new Set(ws.repo.assignmentsOf(ownerId).map(a => a.modelId)), owner = ws.repo.get(ownerId), fits = owner?.kind === 'obj' ? assignableModelTypes(owner.type) : []
  const list = ws.repo.ofKind('model').filter(m => !have.has(m.id)).sort((a, b) => Number(!fits.includes(a.type)) - Number(!fits.includes(b.type)) || compareNames(label(a), label(b))).map(m => ({ id: m.id, name: label(m), note: modelType(m.type).name, icon: <ModelIcon type={m.type} /> }))
  return <Dialog title={`Detail model for “${label(owner)}”`} onClose={ui.close}><Picker autoFocus placeholder="Find a model" choices={list} onPick={m => { ws.run('Assigned model', d => assignModel(d, { ownerId, modelId: m })); ui.close() }} /></Dialog>
}
function Fragment({ ids, modelType: type }: { ids: Id[]; modelType: string }) {
  const ws = useWs(), [name, setName] = useState('')
  return <Dialog title="Save as fragment" onClose={ui.close} footer={<Foot ok="Save fragment" form="fragment" disabled={!name.trim()} />}><form id="fragment" className="stack" onSubmit={e => { e.preventDefault(); ws.run(`Saved fragment “${name}”`, d => saveFragment(d, { name: name.trim(), modelType: type, ids })); ui.close(); toast('The fragment is in the symbol list') }}><Field label="Name" hint="Everybody using this database can insert it into models of the same type. Inserting creates new objects."><input data-autofocus required value={name} onChange={e => setName(e.target.value)} /></Field></form></Dialog>
}

function Import({ groupId }: { groupId?: Id }) {
  const ws = useWs(), [folder, setFolder] = useState(() => writable(ws, groupId)), [file, setFile] = useState<{ name: string; p: Parsed } | undefined>(), [error, setError] = useState(''), [busy, setBusy] = useState(false), [mode, setMode] = useState<'merge' | 'copy'>('merge'), [keep, setKeep] = useState(false), [type, setType] = useState('role')
  const input = useRef<HTMLInputElement>(null)
  const read = async (f: File | undefined) => { if (!f) return; setError(''); setBusy(true); try { const p = await parseFile(ws, f, folder); setFile({ name: f.name, p }); if (p.format === 'BPMN 2.0') setMode('merge') } catch (e) { setFile(undefined); setError((e as Error).message) } setBusy(false) }
  const go = async () => { setBusy(true); try { const r = await importParsed(ws, file!.p, { groupId: folder, mode, keep, type }); if (r) { toast(`Import finished: ${r.summary}`, 'success'); if (r.problems.length) toast(r.problems.slice(0, 3).join('. '), 'error'); ui.close(); if (r.models[0]) openModel(ws, r.models[0]) } } catch (e) { setError((e as Error).message) } setBusy(false) }
  const p = file?.p, clash = p?.kind === 'content' && p.format !== 'BPMN 2.0' ? p.entities.filter(e => (e.kind === 'model' || e.kind === 'obj') && ws.repo.has(e.id)).length : 0
  return (
    <Dialog title="Import" width={540} onClose={ui.close} footer={<Foot ok="Import" disabled={!file} busy={busy} onOk={() => { void go() }} />}>
      <div className="stack">
        <div className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void read(e.dataTransfer.files[0]) }}><FileUp size={20} strokeWidth={1.5} />
          <p>{file ? <><strong>{file.name}</strong><br />{p!.kind === 'table' ? `Table with ${plural(Math.max(0, p!.rows.length - 1), 'row')}` : `${p!.format}: ${plural(p!.entities.filter(x => x.kind === 'model').length, 'model')}, ${plural(p!.entities.filter(x => x.kind === 'obj').length, 'object')}${p!.reused ? `, ${p!.reused} of them known by name` : ''}`}</> : 'ARIS XML (AML), BPMN 2.0, Excel or CSV table, or a Process Designer file'}</p>
          <Button onClick={() => input.current?.click()}>Choose file</Button><input ref={input} type="file" hidden accept=".xml,.bpmn,.json,.xlsx,.csv" onChange={e => { void read(e.target.files?.[0]) }} /></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <Field label="Folder"><FolderSelect value={folder} onChange={setFolder} /></Field>
        {p?.kind === 'table' && <Field label="Type of rows without a “Type” column"><select value={type} onChange={e => setType(e.target.value)}>{[...objectTypes.values()].filter(t => t.id !== 'rule').map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
        {clash > 0 && <Field label={`${plural(clash, 'item')} from this file ${clash === 1 ? 'is' : 'are'} already in the database`}><select value={mode === 'copy' ? 'copy' : keep ? 'keep' : 'update'} onChange={e => { setMode(e.target.value === 'copy' ? 'copy' : 'merge'); setKeep(e.target.value === 'keep') }}><option value="update">Update them from the file</option><option value="keep">Update models, leave objects as they are</option><option value="copy">Add everything again as a copy</option></select></Field>}
        {p?.kind === 'content' && p.warnings.length > 0 && <details open className="notice"><summary>Review possible data loss · {plural(p.warnings.length, 'note')} about this file</summary><ul>{p.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
      </div>
    </Dialog>
  )
}
function Export({ modelIds, print }: { modelIds: Id[]; print?: boolean }) {
  const ws = useWs(), models = modelIds.map(id => ws.repo.need('model', id)), fam = models.map(m => modelType(m.type).family), [tab, setTab] = useState<'file' | 'print'>(print ? 'print' : 'file'), [busy, setBusy] = useState(false)
  const drawn = fam.every(f => f !== 'matrix'), process = fam.every(f => f === 'epc' || f === 'bpmn')
  const formats: { id: Format; name: string; note: string; ok: boolean }[] = [
    { id: 'png', name: 'Picture (PNG)', note: 'For documents and slides', ok: drawn }, { id: 'svg', name: 'Drawing (SVG)', note: 'Stays sharp at any size', ok: drawn }, { id: 'bpmn', name: 'BPMN 2.0', note: 'For other BPMN tools and process engines', ok: fam.every(f => f === 'bpmn') },
    { id: 'aml', name: 'ARIS XML (AML)', note: 'With all objects and their attributes', ok: drawn }, { id: 'steps', name: 'Steps (Excel)', note: 'The process as a table', ok: process }, { id: 'objects', name: 'Objects (Excel)', note: 'Can be edited and imported again', ok: drawn },
    { id: 'manual', name: 'Process manual (HTML)', note: 'Diagram, steps and descriptions to read or print', ok: process }, { id: 'json', name: 'Process Designer file', note: 'Complete, for another database', ok: true },
  ]
  const [format, setFormat] = useState<Format>(formats.find(f => f.ok)!.id), [o, setO] = useState<PrintOptions>({ paper: 'A4', landscape: true, pages: 1 })
  const go = async () => { setBusy(true); try { if (tab === 'print') await printModels(ws, modelIds, o); else await exportModels(ws, modelIds, format); ui.close() } catch (e) { toast((e as Error).message, 'error'); setBusy(false) } }
  return <Dialog title={models.length === 1 ? `Export “${label(models[0])}”` : `Export ${models.length} models`} width={520} onClose={ui.close} footer={<Foot ok={tab === 'print' ? 'Print' : 'Export'} busy={busy} onOk={() => { void go() }} />}>
    <div className="stack">{drawn && <Segmented label="Where to" value={tab} onChange={setTab} options={[{ id: 'file', label: 'File' }, { id: 'print', label: 'Print or PDF' }]} />}
      {tab === 'file' ? <div className="choices" role="radiogroup">{formats.filter(f => f.ok).map(f => <label key={f.id} className={format === f.id ? 'on' : ''}><input type="radio" name="format" checked={format === f.id} onChange={() => setFormat(f.id)} /><span><strong>{f.name}</strong><small>{f.note}</small></span></label>)}</div>
        : <><div className="cols"><Field label="Paper"><select value={o.paper} onChange={e => setO({ ...o, paper: e.target.value as 'A4' })}><option>A4</option><option>A3</option></select></Field><Field label="Direction"><select value={o.landscape ? 'l' : 'p'} onChange={e => setO({ ...o, landscape: e.target.value === 'l' })}><option value="l">Landscape</option><option value="p">Portrait</option></select></Field><Field label="Size"><select value={o.pages} onChange={e => setO({ ...o, pages: Number(e.target.value) })}><option value={1}>Fit on one page</option>{[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n} pages wide</option>)}</select></Field></div><p className="muted">To get a PDF, choose “Save as PDF” as the printer.</p></>}</div>
  </Dialog>
}

function Compare({ a, b: preset }: { a: Id; b?: Id }) {
  const ws = useWs(), [b, setB] = useState(preset ?? ''), [busy, setBusy] = useState(false), m = ws.repo.need('model', a)
  const versions = useServer<VersionInfo[]>(`/databases/${ws.id}/versions?model=${a}`).data ?? []
  const related = [...(m.masterId && ws.repo.as('model', m.masterId) ? [ws.repo.need('model', m.masterId)] : []), ...ws.repo.variantsOf(a).filter(x => x.kind === 'model')], others = ws.repo.ofKind('model').filter(x => x.id !== a && x.type === m.type && !related.some(r => r.id === x.id)).sort((x, y) => compareNames(label(x), label(y)))
  const go = async () => {
    setBusy(true)
    try {
      const version = versions.find(v => v.id === b)
      if (version) { const old = new Repo((await api<{ entities: Entity[] }>('GET', `/databases/${ws.id}/versions/${version.id}`)).entities); if (!old.has(a)) throw new Error('This model did not exist in that version'); showDiff(ws, a, compareModels({ repo: old, modelId: a }, { repo: ws.repo, modelId: a }, prefs.get().locale), `Compared with version ${version.number}${version.name ? ` “${version.name}”` : ''}`) }
      else showDiff(ws, a, compareModels({ repo: ws.repo, modelId: b }, { repo: ws.repo, modelId: a }, prefs.get().locale), `Compared with “${label(ws.repo.get(b))}”`)
      ui.dialog('diff')
    } catch (e) { toast((e as Error).message, 'error'); setBusy(false) }
  }
  return <Dialog title={`Compare “${label(m)}”`} onClose={ui.close} footer={<Foot ok="Compare" disabled={!b} busy={busy} onOk={() => { void go() }} />}><Field label="With" hint="Shows what was added, changed or moved since then"><select value={b} onChange={e => setB(e.target.value)}><option value="" disabled>Choose</option>
    {versions.length > 0 && <optgroup label="Earlier versions">{versions.map(v => <option key={v.id} value={v.id}>Version {v.number}{v.name && ` · ${v.name}`} ({ago(v.at)})</option>)}</optgroup>}{related.length > 0 && <optgroup label="Variants">{related.map(x => <option key={x.id} value={x.id}>{label(x)}</option>)}</optgroup>}{others.length > 0 && <optgroup label="Other models">{others.map(x => <option key={x.id} value={x.id}>{label(x)}</option>)}</optgroup>}</select></Field></Dialog>
}
export function showDiff(ws: Workspace, modelId: Id, diff: ModelDiff, title: string): void { openModel(ws, modelId); ui.set({ diff: { modelId, diff, title } }) }
function Differences() {
  const d = useUi(s => s.diff)
  if (!d) return null
  const kind = { added: 'Added', removed: 'Removed', changed: 'Changed', moved: 'Moved' }
  return <Dialog title={d.title} width={620} tall onClose={ui.close} footer={<Button kind="primary" onClick={ui.close}>Show in the model</Button>}>
    {!d.diff.changes.length && !d.diff.model.length ? <Empty title="No differences" /> : <table className="table diff"><tbody>
      {d.diff.model.map(c => <tr key={c.attr}><td><span className="tag changed">Changed</span></td><td>Model<small>{c.label}: <del>{c.before || '–'}</del> <ins>{c.after || '–'}</ins></small></td></tr>)}
      {d.diff.changes.map((c, i) => <tr key={i} className={c.after ? 'click' : ''} onClick={() => { if (c.after) { ui.close(); ui.select([c.after]); ui.reveal([c.after]) } }}><td><span className={`tag ${c.kind}`}>{kind[c.kind]}</span></td><td><span dir="auto">{c.label}</span>{c.detail && <small>{c.detail}</small>}{c.attrs?.map(x => <small key={x.attr}>{x.label}: <del>{x.before || '–'}</del> <ins>{x.after || '–'}</ins></small>)}</td></tr>)}
    </tbody></table>}</Dialog>
}

function Consolidate({ ids }: { ids: Id[] }) {
  const ws = useWs(), items = ids.map(id => ws.repo.as('obj', id)).filter(o => o !== undefined), [master, setMaster] = useState(() => [...items].sort((a, b) => ws.repo.occsOfDef(b.id).length - ws.repo.occsOfDef(a.id).length)[0]?.id ?? ''), [off, setOff] = useState<Set<Id>>(new Set())
  const go = () => { const r = ws.run('Consolidated objects', d => consolidate(d, { masterId: master, ids: ids.filter(i => i !== master && !off.has(i)) })); ui.close(); if (r) toast(`${plural(r.merged, 'object')} merged into “${label(ws.repo.get(master))}”${r.conflicts.length ? `. Different values were left out: ${[...new Set(r.conflicts)].join(', ')}` : ''}`, 'success', { label: 'Undo', run: () => ws.undo() }) }
  return <Dialog title="Consolidate objects" width={560} onClose={ui.close} footer={<Foot ok="Merge into one" disabled={ids.length - off.size < 2} onOk={go} />}><div className="stack"><p>All models, relationships and details of the merged objects move to the one you keep.</p>
    <table className="table"><thead><tr><th>Keep</th><th>Name</th><th>Folder</th><th className="num">Used</th><th>Merge</th></tr></thead><tbody>{items.map(o => <tr key={o.id}><td><input type="radio" name="master" aria-label={`Keep ${label(o)}`} checked={master === o.id} onChange={() => { setMaster(o.id); setOff(s => { const n = new Set(s); n.delete(o.id); return n }) }} /></td><td dir="auto">{label(o)}</td><td className="muted">{label(ws.repo.get(o.groupId))}</td><td className="num">{ws.repo.occsOfDef(o.id).length}</td><td><input type="checkbox" aria-label={`Merge ${label(o)}`} disabled={o.id === master} checked={o.id === master || !off.has(o.id)} onChange={e => setOff(s => { const n = new Set(s); if (e.target.checked) n.delete(o.id); else n.add(o.id); return n })} /></td></tr>)}</tbody></table></div></Dialog>
}

function Generate({ ids: start }: { ids: Id[] }) {
  const ws = useWs(), [ids, setIds] = useState(start), first = ws.repo.as('obj', ids[0]), choices = useObjectChoices(undefined, ids)
  const [type, setType] = useState(({ objective: 'objectives', kpi: 'kpiTree', application: 'applications', function: 'fad', orgUnit: 'orgChart', role: 'orgChart', risk: 'riskControl', capability: 'capabilityMap', product: 'productTree', term: 'terms' } as Record<string, string>)[first?.type ?? ''] ?? 'general'), [depth, setDepth] = useState(2), [name, setName] = useState(''), [folder, setFolder] = useState(() => writable(ws, first?.groupId)), [busy, setBusy] = useState(false)
  const n = useMemo(() => generationScope(ws.repo, { type, objIds: ids, depth }).size, [type, ids, depth])
  const go = async () => {
    setBusy(true)
    const id = ws.run('Generated model', d => generateModel(d, { type, name: name.trim() || `${label(first)}: ${lower(modelType(type).name)}`, groupId: folder, objIds: ids, depth }, ws.ctx()))
    if (id) { const { computeLayout, applyLayout } = await import('@pd/core/layout'); const r = await computeLayout(ws.repo, id); ws.run('Arranged model', d => { applyLayout(d, r); return true }); ui.close(); openModel(ws, id) }
    setBusy(false)
  }
  return <Dialog title="Generate a model" onClose={ui.close} footer={<Foot ok="Generate" busy={busy} disabled={n < 2} onOk={() => { void go() }} />}><div className="stack"><p>Draws what the repository knows about an object. No new objects are created.</p>
    <Field label="Start from"><div className="chips">{ids.map(i => <span key={i} className="chip">{label(ws.repo.get(i))}{ids.length > 1 && <button type="button" aria-label="Remove" onClick={() => setIds(ids.filter(x => x !== i))}>×</button>}</span>)}</div></Field>
    <details><summary>Add more objects</summary><Picker choices={choices} onPick={i => setIds([...ids, i])} limit={12} /></details>
    <div className="cols"><Field label="Type of model"><select value={type} onChange={e => setType(e.target.value)}>{[...modelTypes.values()].filter(m => !['matrix', 'epc', 'epcLanes', 'bpmn'].includes(m.id)).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>{type !== 'fad' && <Field label="Follow relationships"><select value={depth} onChange={e => setDepth(Number(e.target.value))}>{[1, 2, 3, 4, 6].map(k => <option key={k} value={k}>{k} {k === 1 ? 'step' : 'steps'}</option>)}</select></Field>}</div>
    <Field label="Name"><input value={name} placeholder={`${label(first)}: ${lower(modelType(type).name)}`} onChange={e => setName(e.target.value)} /></Field><Field label="Folder"><FolderSelect value={folder} onChange={setFolder} /></Field>
    <p className={n < 2 ? 'field-error' : 'muted'}>{n < 2 ? 'Nothing related fits into this type of model.' : `The model will show ${plural(n, 'object')}.`}</p></div></Dialog>
}
function Convert({ modelId }: { modelId: Id }) {
  const ws = useWs(), m = ws.repo.need('model', modelId), [name, setName] = useState(`${label(m)} (BPMN)`), [lanes, setLanes] = useState<'role' | 'orgUnit' | 'application' | 'none'>('role'), [drop, setDrop] = useState(true), [data, setData] = useState(true), [busy, setBusy] = useState(false)
  const go = async () => { setBusy(true); const r = ws.run('Converted to BPMN', d => epcToBpmn(d, modelId, { name, lanes, dropTrivialEvents: drop, data }, ws.ctx())); if (r) { const { computeLayout, applyLayout } = await import('@pd/core/layout'); const l = await computeLayout(ws.repo, r.modelId); ws.run('Arranged model', d => { applyLayout(d, l); return true }); ui.close(); openModel(ws, r.modelId); toast(r.dropped ? `Converted. ${plural(r.dropped, 'event')} that only repeated a finished step left out` : 'Converted', 'success') } else setBusy(false) }
  return <Dialog title="Convert to BPMN" onClose={ui.close} footer={<Foot ok="Convert" busy={busy} disabled={!name.trim()} onOk={() => { void go() }} />}><div className="stack"><p>Creates a BPMN diagram that uses the same functions, roles and data. The EPC stays as it is.</p><Field label="Name"><input value={name} onChange={e => setName(e.target.value)} /></Field><Field label="Lanes for"><select value={lanes} onChange={e => setLanes(e.target.value as 'role')}><option value="role">Roles</option><option value="orgUnit">Organisational units</option><option value="application">Application systems</option><option value="none">No lanes</option></select></Field><Checkbox checked={drop} onChange={setDrop}>Leave out events that only say a step has finished</Checkbox><Checkbox checked={data} onChange={setData}>Show documents and data</Checkbox></div></Dialog>
}

function SaveVersion({ modelId }: { modelId?: Id }) {
  const ws = useWs(), [name, setName] = useState(''), [note, setNote] = useState(''), m = ws.repo.as('model', modelId)
  return <Dialog title={m ? `Save a version of “${label(m)}”` : 'Save a version of the database'} onClose={ui.close} footer={<Foot ok="Save version" form="version" />}><form id="version" className="stack" onSubmit={e => { e.preventDefault(); void server(ws, 'POST', '/versions', { name, note, ...(modelId ? { modelId } : {}) }, 'Version saved').then(ok => { if (ok) ui.close() }) }}><Field label="Name"><input data-autofocus value={name} placeholder="For example: Before the reorganisation" onChange={e => setName(e.target.value)} /></Field><Field label="What changed"><textarea rows={3} value={note} onChange={e => setNote(e.target.value)} /></Field></form></Dialog>
}
function AskReview({ modelId }: { modelId: Id }) {
  const ws = useWs(), { data } = useServer<People>('/people'), [note, setNote] = useState(''), [reviewer, setReviewer] = useState(''), errors = ui.get().active === modelId ? ui.get().issues.filter(i => i.severity === 'error').length : 0
  return <Dialog title={`Ask for a review of “${label(ws.repo.get(modelId))}”`} onClose={ui.close} footer={<Foot ok="Ask for review" form="review" />}><form id="review" className="stack" onSubmit={e => { e.preventDefault(); void server(ws, 'POST', '/reviews', { modelId, note, ...(reviewer ? { reviewerId: reviewer } : {}) }, 'Review requested').then(ok => { if (ok) ui.close() }) }}>{errors > 0 && <p className="notice">The checks report {plural(errors, 'error')} in this model.</p>}<Field label="Reviewer"><select value={reviewer} onChange={e => setReviewer(e.target.value)}><option value="">Anyone who manages this folder</option>{data?.users.filter(u => u.id !== ws.me.id && u.role !== 'viewer').map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field><Field label="Message" hint="Until the review is decided, the model cannot be changed."><textarea rows={3} value={note} onChange={e => setNote(e.target.value)} /></Field></form></Dialog>
}
function Publish({ modelId }: { modelId: Id }) {
  const ws = useWs()
  return <Dialog title={`Publish “${label(ws.repo.get(modelId))}”?`} onClose={ui.close} footer={<Foot ok="Publish" onOk={() => { void server(ws, 'POST', '/publish', { modelId }, 'Published to the portal').then(ok => { if (ok) ui.close() }) }} />}><p>Everybody who may read this folder sees the model on the portal, as it is now. Later changes appear there only after you publish again.</p></Dialog>
}

function Shortcuts() {
  const groups: [string, [string, string][]][] = [
    ['Building', [['Tab', 'Add the next step to the selected one'], ['Type a name', 'Rename the selected symbol'], ['F2 or Enter', 'Edit the name'], ['Drag from a +', 'Connect, or add and connect'], ['Del', 'Remove from the model']]],
    ['Moving', [['Arrows', 'Move by 10'], ['Shift+Arrows', 'Move by 1'], ['Shift+drag', 'Move straight'], ['Alt+drag', 'Copy while moving'], ['Ctrl+drag', 'Move without snapping'], ['Ctrl+Shift+L', 'Arrange']]],
    ['Editing', [['Ctrl+Z', 'Undo'], ['Ctrl+Shift+Z', 'Redo'], ['Ctrl+C / X / V', 'Copy, cut, paste linked objects. Renaming updates every use'], ['Ctrl+Shift+V', 'Paste independent copies with their own names'], ['Ctrl+D', 'Duplicate'], ['Ctrl+A', 'Select all'], ['Ctrl+Alt+C / V', 'Copy and paste the format']]],
    ['Finding and viewing', [['Ctrl+K', 'Search or run a command'], ['Ctrl+wheel', 'Zoom'], ['Space+drag', 'Move the view'], ['Ctrl+0', 'Fit to window'], ['Alt+1 / Alt+2', 'Explorer and properties'], ['Alt+N', 'New model'], ['Ctrl+P', 'Print the open model']]],
  ]
  return <Dialog title="Keyboard shortcuts" width={720} onClose={ui.close}><div className="shortcuts">{groups.map(([t, l]) => <section key={t}><h3>{t}</h3><dl>{l.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}</dl></section>)}</div></Dialog>
}

// Each dialog documents its own properties; they are passed by name from `ui.dialog`.
const DIALOGS: Record<string, ComponentType<any>> = {
  guide: Guide, 'new-model': NewModel, 'new-object': NewObject, delete: Delete, usage: Usage, assign: Assign, import: Import, export: Export, compare: Compare, diff: Differences, consolidate: Consolidate,
  generate: Generate, fragment: Fragment, convert: Convert, version: SaveVersion, review: AskReview, publish: Publish, shortcuts: Shortcuts,
}
