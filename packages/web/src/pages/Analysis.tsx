import { useEffect, useMemo, useState } from 'react'
import { Download, Plus, Save, Trash2, X } from 'lucide-react'
import {
  attributeTypes, connectionType, connectionTypes, searchDuplicates, impactOf, modelsWith, newId, objectTypes, relations, reports, runQuery, sampleQueries, toCsv, toXlsx, type Cell, type Filter, type Hop, type Id, type Query, type Sheet,
} from '@pd/core'
import { ItemIcon } from '../explorer/Explorer.tsx'
import { label, openModel } from '../lib/actions.ts'
import { XLSX } from '../lib/files.ts'
import { download, plural, useRepo, useSearch, useTopics, useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { usePrefs } from '../lib/prefs.ts'
import { go } from '../lib/route.ts'
import { ui } from '../lib/ui.ts'
import { DataTable, type Column } from '../ui/DataTable.tsx'
import { Picker, useObjectChoices } from '../ui/Picker.tsx'
import { Button, Checkbox, Empty, IconButton, MenuButton, Tabs } from '../ui/ui.tsx'

type Tab = 'query' | 'reports' | 'impact' | 'duplicates'
export function Analysis({ tab }: { tab: string; sub?: string | undefined }) {
  const ws = useWs(), at = (['query', 'reports', 'impact', 'duplicates'].includes(tab) ? tab : 'query') as Tab
  return (
    <section className="page-main">
      <header className="page-head"><h1>Analysis</h1><Tabs value={at} onChange={t => go(`/d/${ws.id}/analysis/${t}`)} tabs={[{ id: 'query', label: 'Queries' }, { id: 'reports', label: 'Reports' }, { id: 'impact', label: 'Impact' }, { id: 'duplicates', label: 'Duplicates' }]} /></header>
      {at === 'query' ? <Queries /> : at === 'reports' ? <Reports /> : at === 'impact' ? <Impact /> : <Duplicates />}
    </section>
  )
}
const typeOptions = [...objectTypes.values()].filter(t => !['rule', 'annotation', 'lane'].includes(t.id))
const OPS: [Filter['op'], string][] = [['contains', 'contains'], ['equals', 'is'], ['notEquals', 'is not'], ['filled', 'is filled'], ['empty', 'is empty'], ['greater', 'is above'], ['less', 'is below']]

function Queries() {
  const ws = useWs(), { locale } = usePrefs(), v = useTopics(['kind:obj', 'kind:cxn']), saved = useRepo(['kind:config'], () => ws.repo.configs('query').filter(c => !c.ownerId || c.ownerId === ws.me.id))
  const [q, setQ] = useState<Query>(sampleQueries[0]!.query), [name, setName] = useState(sampleQueries[0]!.name)
  const r = useMemo(() => runQuery(ws.repo, q, locale), [q, v, locale])
  const columns = useMemo<Column<number>[]>(() => r.head.map((h, c) => ({ id: String(c), name: h, value: (i: number) => r.cells[i]![c], num: typeof r.cells[0]?.[c] === 'number', ...(c < 1 + q.hops.length ? { view: (i: number) => { const id = r.rows[i]![c]; return id ? <button type="button" className="cell with-icon" onClick={() => ui.set({ focus: id, selection: [] })}><ItemIcon e={ws.repo.get(id)} />{r.cells[i]![c]}</button> : <span className="muted">none</span> } } : {}) })), [r])
  const types = ['*', ...q.hops.map(h => h.type)], before = (i: number) => (i === 0 ? q.type : types[i]!)
  const setHop = (i: number, h: Partial<Hop>) => setQ({ ...q, hops: q.hops.map((x, j) => (j === i ? { ...x, ...h } : x)) })
  const save = () => { const n = prompt('Name of the query', name); if (n) { ws.run(`Saved query “${n}”`, d => { d.add({ kind: 'config', id: newId(), type: 'query', name: n, data: q }); return true }); setName(n) } }
  const hopChoices = (from: string) => { const m = new Map<string, string>(); for (const x of relations) for (const out of [true, false]) if ((from === '*' || (out ? x.src : x.dst) === from) && (out ? x.dst : x.src) !== 'rule' && connectionType(x.type).tag !== 'flow') { const c = connectionTypes.get(x.type)!; m.set(`${out ? 'out' : 'in'}|${x.type}`, out ? c.name : c.inverse) } return [...m].sort((a, b) => a[1].localeCompare(b[1])) }
  return (
    <div className="query-page">
      <aside className="query-list"><h3>Examples</h3>{sampleQueries.map(s => <button key={s.name} type="button" className={name === s.name ? 'on' : ''} onClick={() => { setQ(s.query); setName(s.name) }}><strong>{s.name}</strong><small>{s.description}</small></button>)}
        {saved.length > 0 && <><h3>Saved</h3>{saved.map(s => <div key={s.id} className="row"><button type="button" className={name === s.name ? 'on' : ''} onClick={() => { setQ(s.data as Query); setName(s.name) }}><strong>{s.name}</strong></button><IconButton label={`Delete ${s.name}`} onClick={() => ws.run(`Deleted query “${s.name}”`, d => { d.del(s.id); return true })}><Trash2 size={13} /></IconButton></div>)}</>}</aside>
      <div className="query-main">
        <div className="builder">
          <div className="hop"><span>Find</span><select aria-label="Start with" value={q.type} onChange={e => { setQ({ type: e.target.value, hops: [] }); setName('') }}>{typeOptions.map(t => <option key={t.id} value={t.id}>{t.plural}</option>)}</select><Filters type={q.type} value={q.filters ?? []} onChange={filters => setQ({ ...q, filters })} /></div>
          {q.hops.map((h, i) => <div key={i} className="hop"><select aria-label="Condition" value={h.match ?? 'required'} onChange={e => setHop(i, { match: e.target.value as 'required' })}><option value="required">that</option><option value="none">that do not</option><option value="optional">and if any,</option></select>
            <select aria-label="Relationship" value={`${h.direction}|${h.cxn}`} onChange={e => { const [direction, cxn] = e.target.value.split('|') as ['in', string]; const f = before(i), others = [...new Set(relations.filter(x => x.type === cxn && (direction === ('out' as string) ? x.src : x.dst) === f).map(x => (direction === ('out' as string) ? x.dst : x.src)))]; setHop(i, { direction, cxn, type: others.length === 1 ? others[0]! : '*', filters: [] }) }}><option value="any|*">are related to</option>{hopChoices(before(i)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select aria-label="Related objects" value={h.type} onChange={e => setHop(i, { type: e.target.value, filters: [] })}><option value="*">anything</option>{typeOptions.map(t => <option key={t.id} value={t.id}>{t.plural}</option>)}</select><Filters type={h.type} value={h.filters ?? []} onChange={filters => setHop(i, { filters })} />
            <IconButton label="Remove" onClick={() => setQ({ ...q, hops: q.hops.filter((_, j) => j < i) })}><X size={14} /></IconButton></div>)}
          <div className="row"><Button small onClick={() => setQ({ ...q, hops: [...q.hops, { cxn: '*', direction: 'any', type: '*' }] })}><Plus size={13} />Relationship</Button>
            <MenuButton className="btn small" items={[q.type, ...q.hops.map(h => h.type)].map((t, i) => ({ label: t === '*' ? 'Anything' : objectTypes.get(t)?.name ?? t, items: (objectTypes.get(t)?.attrs ?? ['description']).filter(a => a !== 'name').map(a => { const on = q.columns?.some(c => c.at === i && c.attr === a); return { label: attributeTypes.get(a)!.name, checked: !!on, run: () => setQ({ ...q, columns: on ? q.columns!.filter(c => !(c.at === i && c.attr === a)) : [...(q.columns ?? []), { at: i, attr: a }] }) } }) }))}><Plus size={13} />Column</MenuButton>
            <span className="grow" /><Button small onClick={save}><Save size={13} />Save</Button><Button small disabled={!r.cells.length} onClick={() => download(`${name || 'Query'}.xlsx`, toXlsx([{ name: name || 'Query', rows: [r.head, ...r.cells] }]), XLSX)}><Download size={13} />Excel</Button></div>
        </div>
        <DataTable rows={r.rows.map((_, i) => i)} columns={columns} keyOf={i => String(i)} empty={<Empty title="No matches">{q.hops.some(h => h.match === 'none') ? 'Nothing is missing.' : 'Change a condition to find more.'}</Empty>} />
        <footer className="page-foot">{plural(r.rows.length, 'row')}{r.truncated && ', more were left out'}</footer>
      </div>
    </div>
  )
}
function Filters({ type, value, onChange }: { type: string; value: Filter[]; onChange: (f: Filter[]) => void }) {
  const attrs = objectTypes.get(type)?.attrs ?? ['name', 'description'], set = (i: number, f: Partial<Filter>) => onChange(value.map((x, j) => (j === i ? { ...x, ...f } : x)))
  return <>{value.map((f, i) => { const t = attributeTypes.get(f.attr)!; return <span key={i} className="filter"><em>{i ? 'and' : 'whose'}</em><select aria-label="Attribute" value={f.attr} onChange={e => set(i, { attr: e.target.value, value: '' })}>{attrs.map(a => <option key={a} value={a}>{attributeTypes.get(a)!.name}</option>)}</select><select aria-label="Comparison" value={f.op} onChange={e => set(i, { op: e.target.value as 'equals' })}>{OPS.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>{f.op !== 'filled' && f.op !== 'empty' && (t.values ? <select aria-label="Value" value={f.value ?? ''} onChange={e => set(i, { value: e.target.value })}><option value="" />{t.values.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select> : <input aria-label="Value" value={f.value ?? ''} onChange={e => set(i, { value: e.target.value })} />)}<IconButton label="Remove condition" onClick={() => onChange(value.filter((_, j) => j !== i))}><X size={12} /></IconButton></span> })}<IconButton label="Add condition" onClick={() => onChange([...value, { attr: 'name', op: 'contains', value: '' }])}><Plus size={14} /></IconButton></>
}

function Reports() {
  const ws = useWs(), { locale } = usePrefs(), v = useTopics(['kind:obj', 'kind:cxn', 'kind:model']), [id, setId] = useState('raci'), [scope, setScope] = useState<Id | ''>(''), [sheet, setSheet] = useState(0)
  const report = reports.find(r => r.id === id)!, models = useMemo(() => ws.repo.ofKind('model').filter(m => m.type !== 'matrix').sort((a, b) => label(a).localeCompare(label(b))), [v])
  const sheets = useMemo<Sheet[]>(() => report.build({ repo: ws.repo, locale, modelIds: scope ? [scope] : [] }), [report, scope, v, locale]), s = sheets[Math.min(sheet, sheets.length - 1)]
  const rows = s?.rows.slice(1) ?? [], columns: Column<Cell[]>[] = (s?.rows[0] ?? []).map((h, i) => ({ id: String(i), name: String(h ?? ''), value: r => r[i], num: rows.some(r => typeof r[i] === 'number') && rows.every(r => r[i] === null || r[i] === undefined || r[i] === '' || typeof r[i] === 'number') }))
  const file = `${report.name}${scope ? ` - ${label(ws.repo.get(scope))}` : ''}`
  return (
    <div className="query-page">
      <aside className="query-list">{reports.map(r => <button key={r.id} type="button" className={r.id === id ? 'on' : ''} onClick={() => { setId(r.id); setSheet(0) }}><strong>{r.name}</strong><small>{r.description}</small></button>)}</aside>
      <div className="query-main">
        <div className="row report-bar"><label>For <select value={scope} onChange={e => { setScope(e.target.value); setSheet(0) }}><option value="">the whole database</option>{models.map(m => <option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>{sheets.length > 1 && <select aria-label="Sheet" value={sheet} onChange={e => setSheet(Number(e.target.value))}>{sheets.map((x, i) => <option key={i} value={i}>{x.name}</option>)}</select>}<span className="grow" /><Button small onClick={() => download(`${file}.xlsx`, toXlsx(sheets), XLSX)}><Download size={13} />Excel</Button><Button small disabled={!s} onClick={() => download(`${file}.csv`, toCsv(s!.rows), 'text/csv')}>CSV</Button></div>
        <DataTable key={`${id}${sheet}`} rows={rows} columns={columns} keyOf={(_, i) => String(i)} empty={<Empty title="Nothing to report">No model or object in this selection has the information needed.</Empty>} />
      </div>
    </div>
  )
}

function Impact() {
  const ws = useWs(), [id, setId] = useState<Id | undefined>(() => new URLSearchParams(location.search).get('id') ?? undefined), [depth, setDepth] = useState(2), v = useTopics(['kind:obj', 'kind:cxn', 'kind:occ']), choices = useObjectChoices(undefined)
  useEffect(() => { const f = () => setId(new URLSearchParams(location.search).get('id') ?? undefined); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  const items = useMemo(() => (id && ws.repo.has(id) ? impactOf(ws.repo, id, depth) : []), [id, depth, v]), models = id ? modelsWith(ws.repo, id) : []
  const show = (x: Id) => { setId(x); go(`/d/${ws.id}/analysis/impact?id=${x}`) }
  if (!id || !ws.repo.has(id)) return <div className="narrow"><p>Pick an object to see everything that would be touched if it changed.</p><Picker autoFocus placeholder="Find an object" choices={choices} onPick={show} /></div>
  return (
    <div className="impact">
      <div className="row"><span className="with-icon big"><ItemIcon e={ws.repo.get(id)} /><strong>{label(ws.repo.get(id))}</strong></span><Button small onClick={() => setId(undefined)}>Other object</Button><span className="grow" /><label>Follow <select value={depth} onChange={e => setDepth(Number(e.target.value))}>{[1, 2, 3].map(n => <option key={n} value={n}>{n} {n === 1 ? 'step' : 'steps'}</option>)}</select></label></div>
      <div className="impact-cols">
        <section><h3>Models that show it<small>{models.length}</small></h3><ul className="link-list">{models.map(m => <li key={m}><button onClick={() => openModel(ws, m, ws.repo.occsOfDef(id).filter(o => o.modelId === m).map(o => o.id))}><ModelIcon type={ws.repo.need('model', m).type} /><span dir="auto">{label(ws.repo.get(m))}</span></button></li>)}</ul></section>
        {Array.from({ length: depth }, (_, i) => i + 1).map(n => { const l = items.filter(x => x.distance === n); return <section key={n}><h3>{n === 1 ? 'Directly related' : n === 2 ? 'One step further' : 'Two steps further'}<small>{l.length}</small></h3><ul className="link-list">{l.map(x => <li key={x.id}><button onClick={() => show(x.id)}><ItemIcon e={ws.repo.get(x.id)} /><span dir="auto">{label(ws.repo.get(x.id))}<small>{n > 1 ? `${label(ws.repo.get(x.via))} ` : ''}{x.relation}</small></span></button></li>)}</ul></section> })}
      </div>
    </div>
  )
}

function Duplicates() {
  const ws = useWs(), { locale } = usePrefs(), v = useTopics(['kind:obj']), [type, setType] = useState(() => new URLSearchParams(location.search).get('type') ?? ''), [min, setMin] = useState(0.72), [exact, setExact] = useState(false)
  const { data: groups = [], busy } = useSearch(() => searchDuplicates(ws.repo, { threshold: exact ? 0.999 : min, locale, ...(type ? { type } : {}) }), [v, type, min, exact, locale])
  return (
    <div className="narrow wide">
      <div className="row"><label>Type <select value={type} onChange={e => setType(e.target.value)}><option value="">All</option>{typeOptions.map(t => <option key={t.id} value={t.id}>{t.plural}</option>)}</select></label><Checkbox checked={exact} onChange={setExact}>Same words only</Checkbox>{!exact && <label className="range">Nearly the same <input type="range" min={0.5} max={0.95} step={0.05} value={1.45 - min} onChange={e => setMin(1.45 - Number(e.target.value))} aria-label="How similar" /> somewhat alike</label>}<span className="grow" /><span className="muted" role="status">{busy ? 'Searching…' : plural(groups.length, 'group')}</span></div>
      {!groups.length && !busy && <Empty title="No duplicates found" />}
      <ul className="dups">{groups.slice(0, 200).map(g => <li key={g.ids.join()}><div><p className="kind">{objectTypes.get(g.type)?.name} · {g.score > 0.995 ? 'same name' : `${Math.round(g.score * 100)}% alike`}</p>{g.ids.map(id => <button key={id} type="button" className="cell with-icon" onClick={() => ui.set({ focus: id, selection: [] })}><ItemIcon e={ws.repo.get(id)} /><span dir="auto">{label(ws.repo.get(id))}</span><small>used {ws.repo.occsOfDef(id).length}×</small></button>)}</div><Button onClick={() => ui.dialog('consolidate', { ids: g.ids })}>Consolidate…</Button></li>)}</ul>
    </div>
  )
}
