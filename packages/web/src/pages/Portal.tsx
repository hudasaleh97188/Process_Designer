import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Menu, Pencil, Printer, Search, X } from 'lucide-react'
import { attributeGroups, attributeTypes, compareNames, displayValue, impactOf, modelType, nameOf as nameOfItem, normalize, objectTypes, Repo, stepsOf, textOf, type Entity, type GroupEntity, type Id, type ModelEntity } from '@pd/core'
import { SymbolThumb } from '../canvas/Thumb.tsx'
import { Viewer } from '../canvas/Viewer.tsx'
import { api, type Me } from '../lib/api.ts'
import { dateTime, plural } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { LOCALES, prefs, usePrefs } from '../lib/prefs.ts'
import { go, link } from '../lib/route.ts'
import { Button, Empty, IconButton, Segmented } from '../ui/ui.tsx'
import { MatrixTable } from '../panels/MatrixEditor.tsx'

const nameOf = (e: Entity | undefined, locale: string): string => (e && 'attrs' in e ? nameOfItem(e, locale) : '')
interface PortalData { name: string; models: { id: Id; at: number; user: string; number: number }[]; entities: Entity[] }
/** What readers see: published models only, with search, steps and explanations. No editing tools. */
export default function Portal({ id, modelId, me }: { id: string; modelId: Id | undefined; me: Me }) {
  const { locale } = usePrefs(), [data, setData] = useState<PortalData | undefined>(), [error, setError] = useState(''), [menu, setMenu] = useState(false)
  useEffect(() => {
    let active = true
    setData(undefined)
    api<PortalData>('GET', '/databases/'+id+'/portal'+(modelId ? '?model='+encodeURIComponent(modelId) : '')).then(
      d => { if (active) setData(d) }, (e: Error) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [id,modelId])
  const repo = useMemo(() => new Repo(data?.entities ?? []), [data])
  useEffect(() => { document.title = data ? `${modelId && repo.has(modelId) ? nameOf(repo.get(modelId), locale) : data.name} – Portal` : 'Portal' }, [data, modelId])
  if (error) return <div className="center-page"><Empty title={error}><Button kind="primary" onClick={() => go('/')}>All databases</Button></Empty></div>
  if (!data) return <div className="center-page"><div className="spinner" /></div>
  const model = repo.as('model', modelId)
  return (
    <div className="portal" onClick={() => setMenu(false)}>
      <header className="topbar"><IconButton label="Contents" className="only-narrow" onClick={e => { e.stopPropagation(); setMenu(!menu) }}><Menu size={17} /></IconButton><a className="brand" {...link(`/p/${id}`)}><img src="/icon.svg" alt="" width={22} height={22} /><span>{data.name}</span></a><span className="grow" /><PortalSearch repo={repo} id={id} locale={locale} />
        <select aria-label="Language of the content" value={locale} onChange={e => prefs.set({ locale: e.target.value })}>{LOCALES.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>{me.role !== 'viewer' && <a className="btn" {...link(model ? `/d/${id}/m/${model.id}` : `/d/${id}`)}><Pencil size={13} /><span className="wide-only">Open designer</span></a>}</header>
      <div className="portal-main"><nav className={`portal-nav ${menu ? 'open' : ''}`} aria-label="Contents"><Folders repo={repo} id={id} locale={locale} at={modelId} /></nav>
        <main>{!data.models.length ? <Empty title="Nothing is published yet">Models appear here once they are approved and published.</Empty> : modelId && !model ? <Empty title="This model is not published" /> : model ? <Page key={model.id} repo={repo} m={model} dbId={id} locale={locale} info={data.models.find(x => x.id === model.id)} /> : <Start repo={repo} id={id} locale={locale} data={data} />}</main></div>
    </div>
  )
}
/** Models that no other published model details are the entry points. */
function Start({ repo, id, locale, data }: { repo: Repo; id: string; locale: string; data: PortalData }) {
  const models = repo.ofKind('model'), roots = models.filter(m => !repo.assignmentsTo(m.id).some(a => repo.occsOfDef(a.ownerId).length)), start = roots.find(m => m.type === 'vacd') ?? roots[0]
  const recent = [...data.models].sort((a, b) => b.at - a.at).slice(0, 6)
  return <div className="portal-start"><h1>{data.name}</h1><p className="muted">{plural(models.length, 'published model')}</p>
    {start && <a className="start-map" {...link(`/p/${id}/${start.id}`)}><Viewer repo={repo} modelId={start.id} locale={locale} label={nameOf(start, locale)} /><strong dir="auto">{nameOf(start, locale)}</strong></a>}
    <h2>Last published</h2><ul className="link-list big">{recent.map(r => { const m = repo.as('model', r.id); return m && <li key={r.id}><a {...link(`/p/${id}/${r.id}`)}><ModelIcon type={m.type} /><span dir="auto">{nameOf(m, locale)}<small>{modelType(m.type).name}</small></span><small>{dateTime(r.at)}</small></a></li> })}</ul></div>
}
function Folders({ repo, id, locale, at }: { repo: Repo; id: string; locale: string; at: Id | undefined }) {
  const has = (g: GroupEntity): boolean => repo.modelsIn(g.id).length > 0 || repo.childGroups(g.id).some(has)
  const walk = (g: GroupEntity, depth: number): React.ReactNode => has(g) && <section key={g.id}>{depth > 0 && <h3 style={{ paddingInlineStart: (depth - 1) * 12 }} dir="auto">{nameOf(g, locale)}</h3>}{repo.modelsIn(g.id).sort((a, b) => compareNames(nameOf(a, locale), nameOf(b, locale))).map(m => <a key={m.id} {...link(`/p/${id}/${m.id}`)} className={m.id === at ? 'on' : ''} style={{ paddingInlineStart: 12 + Math.max(0, depth - 1) * 12 }}><ModelIcon type={m.type} /><span dir="auto">{nameOf(m, locale)}</span></a>)}{repo.childGroups(g.id).sort((a, b) => a.order - b.order).map(c => walk(c, depth + 1))}</section>
  return <>{repo.childGroups(null).map(g => walk(g, 0))}</>
}
function PortalSearch({ repo, id, locale }: { repo: Repo; id: string; locale: string }) {
  const [q, setQ] = useState(''), n = normalize(q)
  const hits = useMemo(() => (n.length < 2 ? [] : [...repo.ofKind('model'), ...repo.ofKind('obj').filter(o => o.type !== 'rule' && repo.occsOfDef(o.id).length)].map(e => ({ e, name: nameOf(e, locale) })).filter(x => normalize(x.name).includes(n)).sort((a, b) => Number(!normalize(a.name).startsWith(n)) - Number(!normalize(b.name).startsWith(n)) || Number(a.e.kind !== 'model') - Number(b.e.kind !== 'model') || a.name.length - b.name.length).slice(0, 12)), [repo, n, locale])
  const open = (e: Entity) => { setQ(''); if (e.kind === 'model') go(`/p/${id}/${e.id}`); else { const o = repo.occsOfDef(e.id)[0]!; go(`/p/${id}/${o.modelId}?show=${e.id}`); dispatchEvent(new CustomEvent('pd-show', { detail: e.id })) } }
  return <div className="search portal-search"><Search size={14} /><input aria-label="Search the portal" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQ(''); if (e.key === 'Enter' && hits[0]) open(hits[0].e) }} />{n.length > 1 && <div className="floating search-hits">{hits.map(({ e, name }) => <button key={e.id} type="button" onClick={() => open(e)}>{e.kind === 'model' ? <ModelIcon type={e.type} /> : e.kind === 'obj' ? <SymbolThumb symbol={objectTypes.get(e.type)!.id === e.type ? repo.occsOfDef(e.id)[0]!.symbol : 'term'} w={20} h={14} /> : null}<span dir="auto">{name}</span><small>{e.kind === 'model' ? modelType(e.type).name : e.kind === 'obj' ? objectTypes.get(e.type)?.name : ''}</small></button>)}{!hits.length && <p className="muted pad">Nothing found</p>}</div>}</div>
}
function Page({ repo, m, dbId, locale, info }: { repo: Repo; m: ModelEntity; dbId: string; locale: string; info: PortalData['models'][number] | undefined }) {
  const family = modelType(m.type).family, steps = ['epc', 'bpmn'].includes(family), [mode, setMode] = useState<'diagram' | 'steps'>(steps && innerWidth < 700 ? 'steps' : 'diagram'), [def, setDef] = useState<Id | undefined>(() => new URLSearchParams(location.search).get('show') ?? undefined)
  useEffect(() => { const f = (e: Event) => setDef((e as CustomEvent<Id>).detail); addEventListener('pd-show', f); return () => removeEventListener('pd-show', f) }, [])
  const list = useMemo(() => (steps ? stepsOf(repo, m.id, locale).filter(s => s.kind !== 'rule') : []), [repo, m.id, locale]), above = repo.assignmentsTo(m.id).flatMap(a => repo.occsOfDef(a.ownerId)).filter((o, i, l) => l.findIndex(x => x.modelId === o.modelId) === i)
  const occ = repo.occsIn(m.id).find(o => o.defId === def), description = textOf(m.attrs.description, locale)
  return (
    <div className="portal-page">
      <header><div className="grow">{above.length > 0 && <p className="crumbs">{above.map(o => <a key={o.id} {...link(`/p/${dbId}/${o.modelId}`)}><ArrowLeft size={13} />{nameOf(repo.get(o.modelId), locale)}</a>)}</p>}<h1 dir="auto">{nameOf(m, locale)}</h1><p className="muted">{modelType(m.type).name}{info && ` · version ${info.number}, published ${dateTime(info.at)} by ${info.user}`}</p>{description && <p className="lead" dir="auto">{description}</p>}</div>
        {steps && <Segmented label="View" value={mode} onChange={setMode} options={[{ id: 'diagram', label: 'Diagram' }, { id: 'steps', label: 'Steps' }]} />}<IconButton label="Print" onClick={() => print()}><Printer size={16} /></IconButton></header>
      <div className="portal-body">
        {family === 'matrix' ? <MatrixTable repo={repo} modelId={m.id} locale={locale} /> : mode === 'diagram' ? <Viewer repo={repo} modelId={m.id} locale={locale} picked={occ?.id} label={nameOf(m, locale)} onPick={(o, assigned) => { const d = repo.as('occ', o)?.defId; const a = assigned && d ? repo.assignmentsOf(d).find(x => repo.has(x.modelId)) : undefined; if (a) go(`/p/${dbId}/${a.modelId}`); else setDef(repo.as('obj', d)?.type === 'rule' ? undefined : d) }} />
          : <ol className="portal-steps">{list.map(s => <li key={s.occId} className={`${s.kind} ${def === s.defId ? 'on' : ''}`} style={{ marginInlineStart: s.indent * 22 }}><button type="button" onClick={() => setDef(s.defId)}><span className="no">{s.no}</span><span className="grow"><strong dir="auto">{s.name || 'Unnamed step'}</strong>{s.kind === 'function' && <small>{[...s.cells.who.map(c => c.name), ...s.cells.system.map(c => c.name)].join(' · ')}</small>}{s.next.length > 1 && <small>Then {s.next.map(x => x.no).join(' or ')}</small>}</span></button></li>)}</ol>}
        {def && repo.has(def) && <ObjectCard repo={repo} id={def} dbId={dbId} locale={locale} at={m.id} onClose={() => setDef(undefined)} onShow={setDef} />}
      </div>
    </div>
  )
}
function ObjectCard({ repo, id, dbId, locale, at, onClose, onShow }: { repo: Repo; id: Id; dbId: string; locale: string; at: Id; onClose: () => void; onShow: (id: Id) => void }) {
  const o = repo.need('obj', id), details = repo.assignmentsOf(id).filter(a => repo.has(a.modelId)), elsewhere = [...new Set(repo.occsOfDef(id).map(x => x.modelId))].filter(x => x !== at)
  const attrs = Object.keys(o.attrs).filter(a => a !== 'name' && a !== 'description' && attributeTypes.has(a) && displayValue(a, o.attrs[a], locale)).sort((a, b) => attributeGroups.indexOf(attributeTypes.get(a)!.group) - attributeGroups.indexOf(attributeTypes.get(b)!.group))
  const rel = new Map<string, Id[]>(); for (const i of impactOf(repo, id, 1)) if (repo.as('obj', i.id)?.type !== 'rule' && !['leads to', 'activates', 'creates'].includes(i.relation)) rel.set(i.relation, [...(rel.get(i.relation) ?? []), i.id])
  return <aside className="object-card" aria-label="Details"><header><div className="grow"><p className="kind">{objectTypes.get(o.type)?.name}</p><h2 dir="auto">{nameOf(o, locale) || 'Unnamed'}</h2></div><IconButton label="Close" onClick={onClose}><X size={15} /></IconButton></header>
    {textOf(o.attrs.description, locale) && <p dir="auto">{textOf(o.attrs.description, locale)}</p>}
    {details.length > 0 && <section><h3>Details</h3><ul className="link-list">{details.map(a => <li key={a.id}><a {...link(`/p/${dbId}/${a.modelId}`)}><ModelIcon type={repo.need('model', a.modelId).type} /><span dir="auto">{nameOf(repo.get(a.modelId), locale)}</span></a></li>)}</ul></section>}
    {attrs.length > 0 && <dl className="facts-list">{attrs.map(a => { const v = displayValue(a, o.attrs[a], locale); return <div key={a}><dt>{attributeTypes.get(a)!.name}</dt><dd dir="auto">{/^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noreferrer noopener">{v}</a> : v}</dd></div> })}</dl>}
    {[...rel].map(([r, ids]) => <section key={r}><h3>{r[0]!.toUpperCase() + r.slice(1)}</h3><div className="chips">{ids.map(x => <button key={x} type="button" className="chip" dir="auto" onClick={() => onShow(x)}>{nameOf(repo.get(x), locale) || 'Unnamed'}</button>)}</div></section>)}
    {elsewhere.length > 0 && <section><h3>Also in</h3><ul className="link-list">{elsewhere.map(x => <li key={x}><a {...link(`/p/${dbId}/${x}?show=${id}`)}><ModelIcon type={repo.need('model', x).type} /><span dir="auto">{nameOf(repo.get(x), locale)}</span></a></li>)}</ul></section>}
  </aside>
}
