import { lower } from '../lib/text.ts'
import { useMemo, useState } from 'react'
import { Columns3, Download, FileUp, GitMerge, Plus, Search, Trash2 } from 'lucide-react'
import { attributeTypes, displayValue, normalize, objectTable, objectTypes, textOf, toXlsx, type Id, type ObjEntity, type View } from '@pd/core'
import { AttributeInput } from '../inspector/AttributeInput.tsx'
import { ItemIcon } from '../explorer/Explorer.tsx'
import { label, remove, rename } from '../lib/actions.ts'
import { XLSX } from '../lib/files.ts'
import { download, plural, useDebounced, useTopics, useWs } from '../lib/hooks.ts'
import { usePrefs } from '../lib/prefs.ts'
import { go, link } from '../lib/route.ts'
import { ui, useUi } from '../lib/ui.ts'
import { DataTable, type Column } from '../ui/DataTable.tsx'
import { Button, Empty, MenuButton } from '../ui/ui.tsx'

/** All objects of a type as an editable table, whatever models they appear in. */
export function Catalogue({ type }: { type: string | undefined }) {
  const ws = useWs(), { locale } = usePrefs(), focus = useUi(s => s.focus), v = useTopics(['kind:obj', 'kind:occ', 'kind:cxn'])
  const [q, setQ] = useState(''), query = useDebounced(q, 150), [picked, setPicked] = useState<Set<Id>>(new Set()), [only, setOnly] = useState<'all' | 'unused'>('all'), [edit, setEdit] = useState<string | undefined>()
  const counts = useMemo(() => new Map([...objectTypes.values()].filter(t => !['rule', 'annotation', 'lane'].includes(t.id)).map(t => [t.id, ws.repo.objsOfType(t.id).filter(o => !o.restricted).length])), [v])
  const at = type && objectTypes.has(type) ? type : [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'function', t = objectTypes.get(at)!
  const rows = useMemo(() => { const n = normalize(query); return ws.repo.objsOfType(at).filter(o => !o.restricted && (only === 'all' || !ws.repo.occsOfDef(o.id).length) && (!n || normalize(`${label(o)} ${textOf(o.attrs.description, locale)}`).includes(n))) }, [v, at, query, only, locale])
  const auto = useMemo(() => t.attrs.filter(a => a !== 'name' && a !== 'description').map(a => ({ a, n: ws.repo.objsOfType(at).filter(o => o.attrs[a] !== undefined).length })).sort((x, y) => y.n - x.n).filter((x, i) => x.n > 0 || i < 2).slice(0, 5).map(x => x.a), [at])
  const [shown, setShown] = useState<Record<string, string[]>>({}), attrs = shown[at] ?? auto
  const cell = (o: ObjEntity, a: string) => { const key = `${o.id}|${a}`; return edit === key ? <AttributeInput id={o.id} attr={a} autoFocus onDone={() => setEdit(undefined)} /> : <button type="button" className="cell" onClick={() => { ui.set({ focus: o.id, selection: [] }); if (!ws.lockedBecause(o.id)) setEdit(key) }}>{displayValue(a, o.attrs[a], locale) || <span className="muted">–</span>}</button> }
  const columns: Column<ObjEntity>[] = [
    { id: 'pick', name: '', value: () => '', width: 34, view: o => <input type="checkbox" aria-label={`Select ${label(o)}`} checked={picked.has(o.id)} onChange={e => setPicked(s => { const n = new Set(s); if (e.target.checked) n.add(o.id); else n.delete(o.id); return n })} /> },
    { id: 'name', name: 'Name', value: label, view: o => (edit === `${o.id}|name` ? <input autoFocus className="cell-input" defaultValue={label(o)} onBlur={e => { rename(ws, o.id, e.target.value); setEdit(undefined) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEdit(undefined) }} /> : <span className="with-icon" onDoubleClick={() => { if (!ws.lockedBecause(o.id)) setEdit(`${o.id}|name`) }}><ItemIcon e={o} />{label(o)}</span>) },
    { id: 'uses', name: 'Used', num: true, value: o => ws.repo.occsOfDef(o.id).length, width: 64 },
    ...attrs.map(a => ({ id: a, name: attributeTypes.get(a)!.name, value: (o: ObjEntity) => { const x = o.attrs[a]; return typeof x === 'number' ? x : displayValue(a, x, locale) }, view: (o: ObjEntity) => cell(o, a) })),
    { id: 'description', name: 'Description', value: o => textOf(o.attrs.description, locale), view: o => <span className="clip">{textOf(o.attrs.description, locale)}</span> },
  ]
  const views = [...new Set([...objectTypes.values()].map(x => x.view))] as View[], ids = [...picked].filter(id => ws.repo.has(id))
  return (
    <div className="split-page">
      <nav className="type-nav" aria-label="Object types">{views.map(w => { const l = [...objectTypes.values()].filter(x => x.view === w && counts.has(x.id) && (counts.get(x.id)! > 0 || x.id === at)); return l.length > 0 && <section key={w}><h3>{w}</h3>{l.map(x => <a key={x.id} {...link(`/d/${ws.id}/catalogue/${x.id}`, () => setPicked(new Set()))} className={x.id === at ? 'on' : ''}><span>{x.plural}</span><small>{counts.get(x.id)}</small></a>)}</section> })}</nav>
      <section className="page-main">
        <header className="page-head"><h1>{t.plural}</h1><span className="grow" />
          <div className="search"><Search size={14} /><input aria-label="Filter" placeholder="Filter" value={q} onChange={e => setQ(e.target.value)} /></div>
          <select aria-label="Show" value={only} onChange={e => setOnly(e.target.value as 'all')}><option value="all">All</option><option value="unused">Not used in models</option></select>
          <MenuButton label="Columns" className="icon-btn" align="end" items={t.attrs.filter(a => a !== 'name' && a !== 'description').map(a => ({ label: attributeTypes.get(a)!.name, checked: attrs.includes(a), run: () => setShown({ ...shown, [at]: attrs.includes(a) ? attrs.filter(x => x !== a) : [...attrs, a] }) }))}><Columns3 size={16} /></MenuButton>
          <MenuButton label="Exchange" className="icon-btn" align="end" items={[{ label: 'Download as Excel file', icon: <Download size={14} />, run: () => download(`${t.plural}.xlsx`, toXlsx([{ name: t.plural, rows: objectTable(ws.repo, rows.map(o => o.id), locale) }]), XLSX) }, { label: 'Import from Excel or CSV…', icon: <FileUp size={14} />, run: () => ui.dialog('import', {}) }]}><Download size={16} /></MenuButton>
          <Button kind="primary" onClick={() => ui.dialog('new-object', { type: at })}><Plus size={14} />{t.name}</Button></header>
        {ids.length > 0 && <div className="strip">{ids.length} selected<Button small disabled={ids.length < 2} onClick={() => ui.dialog('consolidate', { ids })}><GitMerge size={13} />Consolidate</Button><Button small onClick={() => ui.dialog('generate', { ids })}>Generate a model</Button><Button small onClick={() => { remove(ws, ids); setPicked(new Set()) }}><Trash2 size={13} />Delete</Button><button className="link" onClick={() => setPicked(new Set())}>Clear</button></div>}
        <DataTable key={at} rows={rows} columns={columns} keyOf={o => o.id} on={o => o.id === focus} onRow={o => ui.set({ focus: o.id, selection: [] })} sort={{ id: 'name', down: false }} empty={<Empty title={q ? 'Nothing matches' : `No ${lower(t.plural)} yet`}>{q ? undefined : 'They appear here as soon as a model uses them.'}</Empty>} />
        <footer className="page-foot">{plural(rows.length, lower(t.name), lower(t.plural))}<span className="grow" /><button className="link" onClick={() => go(`/d/${ws.id}/analysis/duplicates?type=${at}`)}>Find duplicates</button></footer>
      </section>
    </div>
  )
}
