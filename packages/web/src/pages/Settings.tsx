import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Plus, Trash2, X } from 'lucide-react'
import {
  attributeTypes, compareNames, connectionTypes, describeRule, LEVELS, modelTypes, newId, objectTypes, relations, rules, symbols, templateFrom, templates, type AclEntry, type ConfigEntity, type ConfigType, type CustomRule, type GroupEntity, type Id, type Level, type MethodFilter, type Profile, type Severity, type TemplateData,
} from '@pd/core'
import { SymbolThumb } from '../canvas/Thumb.tsx'
import type { People } from '../lib/api.ts'
import { label, server } from '../lib/actions.ts'
import { useRepo, useServer, useTopics, useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { go } from '../lib/route.ts'
import type { Workspace } from '../lib/workspace.ts'
import { Button, Checkbox, Dialog, Field, IconButton, Segmented, Tabs } from '../ui/ui.tsx'

type Tab = 'rights' | 'method' | 'checks' | 'templates' | 'approval'
interface Shared { fourEyes?: boolean; filterId?: string | undefined; profileId?: string | undefined }
export function SettingsPage({ tab }: { tab: string }) {
  const ws = useWs(), at = (['rights', 'method', 'checks', 'templates', 'approval'].includes(tab) ? tab : 'rights') as Tab
  useTopics(['~status', 'kind:config'])
  const manage = ws.access.root() === 'manage'
  return (
    <section className="page-main">
      <header className="page-head"><h1>Settings</h1><Tabs value={at} onChange={t => go(`/d/${ws.id}/settings/${t}`)} tabs={[{ id: 'rights', label: 'Access rights' }, { id: 'method', label: 'Method filter' }, { id: 'checks', label: 'Check rules' }, { id: 'templates', label: 'Templates and fragments' }, { id: 'approval', label: 'Approval' }]} /></header>
      {!manage && <p className="strip">Only people who manage this database can change these settings.</p>}
      <div className="page-scroll">{at === 'rights' ? <Rights manage={manage} /> : at === 'method' ? <Filters manage={manage} /> : at === 'checks' ? <Rules manage={manage} /> : at === 'templates' ? <Templates manage={manage} /> : <Approval manage={manage} />}</div>
    </section>
  )
}
const shared = (ws: Workspace): Shared => (ws.repo.configs('settings')[0]?.data ?? {}) as Shared
function setShared(ws: Workspace, s: Partial<Shared>, what: string): void {
  const c = ws.repo.configs('settings')[0], data = JSON.parse(JSON.stringify({ ...shared(ws), ...s }))
  ws.run(what, d => { if (c) d.set(c.id, 'data', data); else d.add<ConfigEntity>({ kind: 'config', id: newId(), type: 'settings', name: 'Settings', data }); return true })
}
const addConfig = (ws: Workspace, type: ConfigType, name: string, data: unknown) => ws.run(`Created “${name}”`, d => d.add<ConfigEntity>({ kind: 'config', id: newId(), type, name, data }).id)

// ---- access rights ------------------------------------------------------------------------------------------------
const LEVEL_TEXT: Record<Level, string> = { none: 'No access', read: 'Read', comment: 'Read and comment', write: 'Edit', manage: 'Edit, approve and manage' }
function Rights({ manage }: { manage: boolean }) {
  const ws = useWs(), people = useServer<People>('/people').data, server_ = useServer<AclEntry[]>(manage ? `/databases/${ws.id}/acl` : undefined), [list, setList] = useState<AclEntry[] | undefined>(), [dirty, setDirty] = useState(false)
  const groups = useRepo(['kind:group'], () => { const out: { g: GroupEntity; depth: number }[] = []; const walk = (p: Id | null, depth: number) => { for (const g of ws.repo.childGroups(p).sort((a, b) => a.order - b.order || compareNames(label(a), label(b)))) { out.push({ g, depth }); walk(g.id, depth + 1) } }; walk(null, 0); return out })
  const [folder, setFolder] = useState<Id>(() => new URLSearchParams(location.search).get('folder') ?? groups[0]?.g.id ?? '')
  useEffect(() => { if (!dirty && server_.data) setList(server_.data) }, [server_.data])
  if (!manage) return <div className="narrow"><p>Your rights: <strong>{LEVEL_TEXT[ws.access.folder(folder)]}</strong> in “{label(ws.repo.get(folder))}”.</p></div>
  if (!list || !people) return <div className="spinner" />
  const name = (p: string) => (p === 'all' ? 'Everybody' : p.startsWith('team:') ? people.teams.find(t => t.id === p.slice(5))?.name ?? 'Deleted team' : people.users.find(u => u.id === p.slice(5))?.name ?? 'Former user')
  const change = (l: AclEntry[]) => { setList(l); setDirty(true) }
  const here = list.filter(e => e.groupId === folder), path = ws.repo.groupPath(folder), inherited = path.slice(1).flatMap(g => list.filter(e => e.groupId === g.id).map(e => ({ ...e, from: g }))).filter((e, i, a) => !here.some(h => h.principal === e.principal) && a.findIndex(x => x.principal === e.principal) === i)
  const free = [{ id: 'all', name: 'Everybody' }, ...people.teams.map(t => ({ id: `team:${t.id}`, name: `${t.name} (team)` })), ...people.users.filter(u => u.role !== 'admin').map(u => ({ id: `user:${u.id}`, name: u.name }))].filter(p => !here.some(e => e.principal === p.id))
  return (
    <div className="split-page rights">
      <nav className="type-nav">{groups.map(({ g, depth }) => <button key={g.id} type="button" style={{ paddingInlineStart: 12 + depth * 14 }} className={g.id === folder ? 'on' : ''} onClick={() => setFolder(g.id)}><span>{label(g)}</span>{list.some(e => e.groupId === g.id) && <small aria-label="Has its own rights">•</small>}</button>)}</nav>
      <div className="narrow"><h2>{label(ws.repo.get(folder))}</h2><p className="muted">Subfolders have the same rights unless you set others there. A right for a person goes before one for a team, and that before one for everybody. Administrators can always do everything.</p>
        <table className="table"><tbody>
          {here.map(e => <tr key={e.principal}><td>{name(e.principal)}</td><td><select aria-label={`Right of ${name(e.principal)}`} value={e.level} onChange={x => change(list.map(y => (y === e ? { ...e, level: x.target.value as Level } : y)))}>{LEVELS.map(l => <option key={l} value={l}>{LEVEL_TEXT[l]}</option>)}</select></td><td className="end"><IconButton label={`Remove ${name(e.principal)}`} onClick={() => change(list.filter(y => y !== e))}><X size={14} /></IconButton></td></tr>)}
          {inherited.map(e => <tr key={`i${e.principal}`} className="faint"><td>{name(e.principal)}</td><td>{LEVEL_TEXT[e.level]}</td><td>from “{label(e.from)}”</td></tr>)}
        </tbody></table>
        <div className="row"><select aria-label="Add a person or team" value="" onChange={e => change([...list, { groupId: folder, principal: e.target.value, level: 'read' }])}><option value="" disabled>Add a person or team…</option>{free.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select><span className="grow" />{dirty && <Button onClick={() => { setList(server_.data); setDirty(false) }}>Discard</Button>}<Button kind="primary" disabled={!dirty} onClick={() => { void server(ws, 'PUT', '/acl', { entries: list }, 'Access rights saved').then(ok => { if (ok) { setDirty(false); server_.reload() } }) }}>Save rights</Button></div>
      </div>
    </div>
  )
}

// ---- method filter ------------------------------------------------------------------------------------------------
function Filters({ manage }: { manage: boolean }) {
  const ws = useWs(), list = ws.repo.configs('filter'), active = shared(ws).filterId, [at, setAt] = useState<Id | undefined>(active), f = ws.repo.as('config', at)
  return (
    <div className="narrow wide"><p>A method filter reduces what authors can choose from. Models that already use something else keep it.</p>
      <div className="row"><label>Active filter <select disabled={!manage} value={active ?? ''} onChange={e => { setShared(ws, { filterId: e.target.value || undefined }, 'Changed method filter'); setAt(e.target.value || undefined) }}><option value="">Entire method</option>{list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><span className="grow" /><Button disabled={!manage} onClick={() => { const id = addConfig(ws, 'filter', `Filter ${list.length + 1}`, { modelTypes: ['vacd', 'epc', 'bpmn', 'orgChart', 'fad', 'matrix'] }); if (id) setAt(id) }}><Plus size={14} />New filter</Button></div>
      {list.length > 1 && <Segmented label="Filter" value={at ?? ''} onChange={v => setAt(v)} options={list.map(c => ({ id: c.id, label: c.name }))} />}
      {f?.type === 'filter' ? <FilterEditor key={f.id} c={f} manage={manage} onDelete={() => setAt(undefined)} /> : list.length > 0 && <p className="muted">Choose a filter to see what it allows.</p>}
    </div>
  )
}
function Rename({ c, manage }: { c: ConfigEntity; manage: boolean }) { const ws = useWs(); return <input key={c.name} aria-label="Name" className="title-input" disabled={!manage} defaultValue={c.name} onBlur={e => { const n = e.target.value.trim(); if (n && n !== c.name) ws.run('Renamed', d => { d.set(c.id, 'name', n); return true }) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /> }
const removeConfig = (ws: Workspace, c: ConfigEntity) => { const s = shared(ws); ws.run(`Deleted “${c.name}”`, d => { d.del(c.id); return true }); if (s.filterId === c.id) setShared(ws, { filterId: undefined }, 'Changed method filter'); if (s.profileId === c.id) setShared(ws, { profileId: undefined }, 'Changed check profile') }
function FilterEditor({ c, manage, onDelete }: { c: ConfigEntity; manage: boolean; onDelete: () => void }) {
  const ws = useWs(), f = c.data as MethodFilter, [open, setOpen] = useState<string>('modelTypes')
  const save = (n: MethodFilter) => ws.run('Changed method filter', d => { d.set(c.id, 'data', JSON.parse(JSON.stringify(n))); return true })
  const used = new Set((f.modelTypes ?? [...modelTypes.keys()]).flatMap(m => modelTypes.get(m)?.symbols ?? []))
  const usedTypes = new Set([...used].map(s => symbols.get(s)?.type))
  const all: Record<'modelTypes' | 'symbols' | 'connections' | 'attributes', { name: string; items: { id: string; name: string; group: string }[] }> = {
    modelTypes: { name: 'Model types', items: [...modelTypes.values()].map(m => ({ id: m.id, name: m.name, group: m.view })) },
    symbols: { name: 'Symbols', items: [...symbols.values()].filter(s => used.has(s.id)).map(s => ({ id: s.id, name: s.name, group: objectTypes.get(s.type)!.name })) },
    connections: { name: 'Connections', items: [...connectionTypes.values()].filter(x => relations.some(r => r.type === x.id && usedTypes.has(r.src) && usedTypes.has(r.dst))).map(x => ({ id: x.id, name: x.name, group: x.tag === 'flow' ? 'Flow' : 'Relationship' })) },
    attributes: { name: 'Attributes', items: [...attributeTypes.values()].map(a => ({ id: a.id, name: a.name, group: a.group })) },
  }
  return (
    <div className="card"><header className="row"><Rename c={c} manage={manage} />{manage && <IconButton label="Delete filter" onClick={() => { removeConfig(ws, c); onDelete() }}><Trash2 size={14} /></IconButton>}</header>
      {(Object.keys(all) as (keyof typeof all)[]).map(k => { const sel = f[k], { name, items } = all[k], n = sel ? items.filter(i => sel.includes(i.id)).length : items.length, groups = [...new Set(items.map(i => i.group))]
        return <section key={k} className="filter-part"><button type="button" className="rule-head" aria-expanded={open === k} onClick={() => setOpen(open === k ? '' : k)}>{open === k ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<strong>{name}</strong><span className="muted">{sel ? `${n} of ${items.length}` : 'all'}</span></button>
          {open === k && <><div className="row"><Checkbox checked={!sel} disabled={!manage} onChange={v => save({ ...f, [k]: v ? undefined : items.map(i => i.id) })}>All, including those added in future versions</Checkbox></div>{sel && <div className="filter-grid">{groups.map(g => { const l = items.filter(i => i.group === g), on = l.filter(i => sel.includes(i.id)).length; return <fieldset key={g}><legend><label><input type="checkbox" disabled={!manage} checked={on === l.length} ref={e => { if (e) e.indeterminate = on > 0 && on < l.length }} onChange={e => save({ ...f, [k]: e.target.checked ? [...new Set([...sel, ...l.map(i => i.id)])] : sel.filter(x => !l.some(i => i.id === x)) })} />{g}</label></legend>{l.map(i => <label key={i.id} className="check"><input type="checkbox" disabled={!manage} checked={sel.includes(i.id)} onChange={e => save({ ...f, [k]: e.target.checked ? [...sel, i.id] : sel.filter(x => x !== i.id) })} />{k === 'modelTypes' ? <ModelIcon type={i.id} /> : k === 'symbols' ? <SymbolThumb symbol={i.id} w={26} h={16} /> : null}<span>{i.name}</span></label>)}</fieldset> })}</div>}</>}</section> })}
    </div>
  )
}

// ---- check rules --------------------------------------------------------------------------------------------------
function Rules({ manage }: { manage: boolean }) {
  const ws = useWs(), list = ws.repo.configs('profile'), active = ws.repo.as('config', shared(ws).profileId), p = (active?.data as Profile | undefined)?.severities ?? {}, custom = ws.repo.configs('rule'), [edit, setEdit] = useState<ConfigEntity | 'new' | undefined>()
  const set = (rule: string, s: Severity | 'off') => { const def = rules.get(rule)?.severity, next = { ...p }; if (s === def) delete next[rule]; else next[rule] = s; if (active) ws.run('Changed check rule', d => { d.set(active.id, 'data', { severities: next }); return true }); else { const id = addConfig(ws, 'profile', 'Own rules', { severities: next }); if (id) setShared(ws, { profileId: id }, 'Changed check profile') } }
  const groups = [...new Set([...rules.values()].map(r => r.group))]
  return (
    <div className="narrow wide">
      <div className="row"><label>Active profile <select disabled={!manage} value={active?.id ?? ''} onChange={e => setShared(ws, { profileId: e.target.value || undefined }, 'Changed check profile')}><option value="">Standard</option>{list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>{active && <Rename c={active} manage={manage} />}<span className="grow" />{manage && <Button onClick={() => { const id = addConfig(ws, 'profile', `Profile ${list.length + 1}`, { severities: p }); if (id) setShared(ws, { profileId: id }, 'Changed check profile') }}><Plus size={14} />New profile</Button>}</div>
      <section><h3>Own rules</h3>{custom.length > 0 && <table className="table"><tbody>{custom.map(c => <tr key={c.id}><td><button className="link" disabled={!manage} onClick={() => setEdit(c)}>{c.name}</button><small>{describeRule(c.data as CustomRule)}</small></td><td>{{ error: 'Error', warning: 'Warning', info: 'Hint' }[(c.data as CustomRule).severity]}</td><td className="end">{manage && <IconButton label={`Delete ${c.name}`} onClick={() => removeConfig(ws, c)}><Trash2 size={14} /></IconButton>}</td></tr>)}</tbody></table>}{manage && <Button onClick={() => setEdit('new')}><Plus size={14} />New rule</Button>}</section>
      {groups.map(g => <section key={g}><h3>{g}</h3><table className="table"><tbody>{[...rules.values()].filter(r => r.group === g).map(r => <tr key={r.id} className={p[r.id] === 'off' ? 'faint' : ''}><td>{r.name}<small>{r.why}</small></td><td className="end"><select aria-label={`Severity of ${r.name}`} disabled={!manage} value={p[r.id] ?? r.severity} onChange={e => set(r.id, e.target.value as Severity)}><option value="error">Error</option><option value="warning">Warning</option><option value="info">Hint</option><option value="off">Off</option></select></td></tr>)}</tbody></table></section>)}
      {edit && <RuleDialog c={edit === 'new' ? undefined : edit} onClose={() => setEdit(undefined)} />}
    </div>
  )
}
function RuleDialog({ c, onClose }: { c: ConfigEntity | undefined; onClose: () => void }) {
  const ws = useWs(), [r, setR] = useState<CustomRule>((c?.data as CustomRule) ?? { scope: 'object', type: 'function', test: { kind: 'attribute', attr: 'description', op: 'filled' }, severity: 'warning' }), [name, setName] = useState(c?.name ?? ''), t = r.test
  const attrs = r.scope === 'object' ? objectTypes.get(r.type)?.attrs ?? [] : [...attributeTypes.values()].filter(a => a.group === 'General' || a.group === 'Governance').map(a => a.id)
  const links = useMemo(() => [...connectionTypes.values()].flatMap(x => (['out', 'in'] as const).filter(d => relations.some(q => q.type === x.id && (d === 'out' ? q.src : q.dst) === r.type)).map(d => ({ id: `${d}|${x.id}`, name: d === 'out' ? x.name : x.inverse }))).sort((a, b) => a.name.localeCompare(b.name)), [r.type])
  const save = (e: React.FormEvent) => { e.preventDefault(); const n = name.trim() || describeRule(r), data = JSON.parse(JSON.stringify(r)); if (c) ws.run('Changed rule', d => { d.set(c.id, 'name', n); d.set(c.id, 'data', data); return true }); else addConfig(ws, 'rule', n, data); onClose() }
  const at = attributeTypes.get(t.kind === 'attribute' ? t.attr : '')
  return <Dialog title={c ? 'Change rule' : 'New rule'} width={520} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" type="submit" form="rule">Save rule</Button></>}><form id="rule" className="stack" onSubmit={save}>
    <div className="cols"><Field label="Checks"><select value={`${r.scope}|${r.type}`} onChange={e => { const [scope, type] = e.target.value.split('|') as ['object', string]; setR({ ...r, scope, type, test: { kind: 'attribute', attr: 'description', op: 'filled' } }) }}><optgroup label="Objects">{[...objectTypes.values()].filter(x => x.id !== 'rule').map(x => <option key={x.id} value={`object|${x.id}`}>{x.plural}</option>)}</optgroup><optgroup label="Models"><option value="model|*">All models</option>{[...modelTypes.values()].map(x => <option key={x.id} value={`model|${x.id}`}>{x.name}</option>)}</optgroup></select></Field>
      <Field label="That"><select value={t.kind} onChange={e => { const k = e.target.value; setR({ ...r, test: k === 'attribute' ? { kind: 'attribute', attr: 'description', op: 'filled' } : k === 'assignment' ? { kind: 'assignment', modelType: '*' } : { kind: 'relationship', cxn: links[0]?.id.split('|')[1] ?? 'related', direction: (links[0]?.id.split('|')[0] ?? 'out') as 'in', min: 1 } }) }}><option value="attribute">an attribute fits</option>{r.scope === 'object' && <><option value="relationship">relationships exist</option><option value="assignment">a detail model exists</option></>}</select></Field></div>
    {t.kind === 'attribute' && <div className="cols"><Field label="Attribute"><select value={t.attr} onChange={e => setR({ ...r, test: { ...t, attr: e.target.value } })}>{attrs.map(a => <option key={a} value={a}>{attributeTypes.get(a)!.name}</option>)}</select></Field><Field label="Must"><select value={t.op} onChange={e => setR({ ...r, test: { ...t, op: e.target.value as 'filled' } })}><option value="filled">be filled</option><option value="equals">be</option><option value="notEquals">not be</option><option value="greater">be above</option><option value="less">be below</option><option value="matches">match the pattern</option></select></Field>{t.op !== 'filled' && <Field label="Value">{at?.values ? <select value={t.value ?? ''} onChange={e => setR({ ...r, test: { ...t, value: e.target.value } })}><option value="" />{at.values.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select> : <input required value={t.value ?? ''} onChange={e => setR({ ...r, test: { ...t, value: e.target.value } })} />}</Field>}</div>}
    {t.kind === 'relationship' && <div className="cols"><Field label="Relationship"><select value={`${t.direction}|${t.cxn}`} onChange={e => { const [direction, cxn] = e.target.value.split('|') as ['in', string]; setR({ ...r, test: { ...t, direction, cxn } }) }}>{links.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field><Field label="At least"><input type="number" min={0} max={99} value={t.min} onChange={e => setR({ ...r, test: { ...t, min: Number(e.target.value) } })} /></Field><Field label="At most"><input type="number" min={0} max={99} value={t.max ?? ''} onChange={e => { const { max: _, ...rest } = t; setR({ ...r, test: e.target.value ? { ...rest, max: Number(e.target.value) } : rest }) }} /></Field></div>}
    {t.kind === 'assignment' && <Field label="Type of model"><select value={t.modelType} onChange={e => setR({ ...r, test: { ...t, modelType: e.target.value } })}><option value="*">Any</option>{[...modelTypes.values()].map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>}
    <div className="cols"><Field label="Reported as"><select value={r.severity} onChange={e => setR({ ...r, severity: e.target.value as Severity })}><option value="error">Error</option><option value="warning">Warning</option><option value="info">Hint</option></select></Field><Field label="Name"><input value={name} placeholder={describeRule(r)} onChange={e => setName(e.target.value)} /></Field></div>
    <Field label="Message"><input value={r.message ?? ''} placeholder="Shown next to each case" onChange={e => { const { message: _, ...rest } = r; setR(e.target.value ? { ...rest, message: e.target.value } : rest) }} /></Field></form></Dialog>
}

// ---- templates and fragments --------------------------------------------------------------------------------------
const FAMILY: [string, string, string][] = [['event', 'Events', 'event'], ['function', 'Functions', 'function'], ['org', 'Organisation', 'orgUnit'], ['data', 'Information', 'infoCarrier'], ['it', 'Systems', 'application'], ['risk', 'Risks', 'risk'], ['control', 'Controls', 'control'], ['goal', 'Objectives', 'objective'], ['product', 'Products', 'product'], ['customer', 'Customer', 'touchpoint'], ['neutral', 'Other', 'term']]
function Templates({ manage }: { manage: boolean }) {
  const ws = useWs(), own = ws.repo.configs('template'), fragments = ws.repo.configs('fragment'), [at, setAt] = useState<Id | undefined>(own[0]?.id), c = ws.repo.as('config', at)
  return (
    <div className="narrow wide">
      <section><h3>Templates</h3><p className="muted">A template sets the colours and lines of all symbols in a model. Choose it for a model under Format.</p>
        <div className="row">{own.length > 0 && <Segmented label="Template" value={at ?? ''} onChange={setAt} options={own.map(t => ({ id: t.id, label: t.name }))} />}<span className="grow" />{manage && <select aria-label="New template" value="" onChange={e => { const id = addConfig(ws, 'template', `${templates.get(e.target.value)!.name} (own)`, { base: e.target.value }); if (id) setAt(id) }}><option value="" disabled>New template based on…</option>{[...templates.values()].map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}</div>
        {c?.type === 'template' && <TemplateEditor key={c.id} c={c} manage={manage} onDelete={() => setAt(undefined)} />}</section>
      <section><h3>Fragments</h3>{!fragments.length && <p className="muted">Select symbols in a model and choose “Save as fragment” to reuse them elsewhere.</p>}<table className="table"><tbody>{fragments.map(f => <tr key={f.id}><td>{f.name}</td><td className="muted">{modelTypes.get((f.data as { modelType: string }).modelType)?.name}</td><td className="end">{(manage || f.ownerId === ws.me.id) && <IconButton label={`Delete ${f.name}`} onClick={() => removeConfig(ws, f)}><Trash2 size={14} /></IconButton>}</td></tr>)}</tbody></table></section>
    </div>
  )
}
function TemplateEditor({ c, manage, onDelete }: { c: ConfigEntity; manage: boolean; onDelete: () => void }) {
  const ws = useWs(), d = c.data as TemplateData, t = templateFrom(c.id, c)
  const save = (n: TemplateData) => ws.run('Changed template', x => { x.set(c.id, 'data', JSON.parse(JSON.stringify(n))); return true })
  const color = (f: string, k: 'fill' | 'stroke' | 'text', name: string) => <input type="color" disabled={!manage} aria-label={name} data-tip={name} key={t.colors[f as 'event'][k]} defaultValue={t.colors[f as 'event'][k]} onBlur={e => { if (e.target.value !== t.colors[f as 'event'][k]) save({ ...d, colors: { ...d.colors, [f]: { ...d.colors?.[f as 'event'], [k]: e.target.value } } }) }} />
  const num = (k: 'lineWidth' | 'symbolWidth' | 'radius' | 'fontSize', name: string, min: number, max: number, step: number) => <Field label={name}><input type="number" disabled={!manage} min={min} max={max} step={step} value={t[k]} onChange={e => { const v = Number(e.target.value); if (v >= min && v <= max) save({ ...d, [k]: v }) }} /></Field>
  return <div className="card"><header className="row"><Rename c={c} manage={manage} />{manage && <IconButton label="Delete template" onClick={() => { removeConfig(ws, c); onDelete() }}><Trash2 size={14} /></IconButton>}</header>
    <div className="cols">{num('symbolWidth', 'Outline', 0.5, 5, 0.2)}{num('lineWidth', 'Connection line', 0.5, 5, 0.2)}{num('radius', 'Corner', 0, 30, 1)}{num('fontSize', 'Text size', 8, 24, 1)}</div>
    <table className="table"><thead><tr><th></th><th></th><th>Fill</th><th>Line</th><th>Text</th></tr></thead><tbody>{FAMILY.map(([f, n, s]) => <tr key={f}><td><SymbolThumb symbol={s} w={64} h={34} template={t} /></td><td>{n}</td><td>{color(f, 'fill', `${n}: fill`)}</td><td>{color(f, 'stroke', `${n}: line`)}</td><td>{color(f, 'text', `${n}: text`)}</td></tr>)}</tbody></table></div>
}

function Approval({ manage }: { manage: boolean }) {
  const ws = useWs()
  return <div className="narrow"><Checkbox disabled={!manage} checked={!!shared(ws).fourEyes} onChange={v => setShared(ws, { fourEyes: v }, v ? 'Turned on four-eyes approval' : 'Turned off four-eyes approval')}>A second person must approve a model before it is published</Checkbox><p className="muted">Without this, people who manage a folder can publish their own models right away.</p></div>
}
