import { lower } from '@pd/core'
import { useEffect, useMemo, useState } from 'react'
import { Lock } from 'lucide-react'
import { attributeGroups, attributeTypes, connectionType, cxnAttrs, groupAttrs, modelAttrs, modelType, objectTypes, riskScore, type CommentEntity, type Entity, type Id } from '@pd/core'
import { ItemIcon } from '../explorer/Explorer.tsx'
import { label, openModel, setStatus } from '../lib/actions.ts'
import { plural, useRepo, useTopics, useWs } from '../lib/hooks.ts'
import { LOCALES, prefs, usePrefs } from '../lib/prefs.ts'
import { ui, useUi } from '../lib/ui.ts'
import type { Workspace } from '../lib/workspace.ts'
import { Checkbox, Tabs } from '../ui/ui.tsx'
import { AttributeInput } from './AttributeInput.tsx'
import { Comments } from './Comments.tsx'
import { Format } from './Format.tsx'
import { History } from './History.tsx'
import { Links } from './Links.tsx'

type Tab = 'properties' | 'links' | 'format' | 'comments' | 'history'

/** The items the inspector is about: definitions behind the selection, or the focused item, or the open model. */
export function subjects(ws: Workspace, selection: string[], focus: string | undefined, active: string | undefined): Entity[] {
  const out = new Map<Id, Entity>()
  for (const id of selection) { const e = ws.repo.get(id), d = e?.kind === 'occ' ? ws.repo.get(e.defId) : e?.kind === 'cxo' ? ws.repo.get(e.cxnId) : e; if (d) out.set(d.id, d) }
  if (!out.size) { const e = ws.repo.get(focus) ?? ws.repo.get(active); if (e) out.set(e.id, e) }
  return [...out.values()]
}

export function Inspector() {
  const ws = useWs(), { selection, focus, active, dialog } = useUi(), { locale } = usePrefs()
  const [tab, setTab] = useState<Tab>('properties')
  useTopics(['~status', 'kind:comment', ...selection])
  const list = subjects(ws, selection, focus, active), one = list.length === 1 ? list[0]! : undefined
  useTopics(list.map(e => e.id))
  useEffect(() => { if (dialog?.kind === 'inspector-tab') { setTab(dialog.tab as Tab); ui.close() } }, [dialog])
  if (!list.length) return <aside className="inspector" aria-label="Properties"><p className="muted pad">Select something to see its properties.</p></aside>
  const open = one ? threads(ws, one.id).filter(c => c.status === 'open').length : 0
  const drawn = selection.length > 0 || (one?.kind === 'model')
  const tabs = [{ id: 'properties' as const, label: 'Properties' }, ...(one && one.kind !== 'group' && one.kind !== 'shape' ? [{ id: 'links' as const, label: 'Links' }] : []), ...(drawn && (one?.kind !== 'model' || one.type !== 'matrix') ? [{ id: 'format' as const, label: 'Format' }] : []), ...(one && (one.kind === 'obj' || one.kind === 'model' || one.kind === 'group') ? [{ id: 'comments' as const, label: 'Comments', count: open }, { id: 'history' as const, label: 'History' }] : [])]
  const at = tabs.some(t => t.id === tab) ? tab : 'properties'
  return (
    <aside className="inspector" aria-label="Properties">
      <Heading items={list} />
      <div className="inspector-tabs"><Tabs value={at} tabs={tabs} onChange={setTab} /></div>
      <div className="inspector-body">
        {at === 'properties' && <Properties items={list} />}
        {at === 'links' && one && <Links key={one.id} e={one} />}
        {at === 'format' && <Format ids={selection} modelId={active} />}
        {at === 'comments' && one && <Comments key={one.id} targetId={one.id} />}
        {at === 'history' && one && <History key={one.id} id={one.id} />}
      </div>
      <footer className="inspector-foot"><label>Language of texts <select value={locale} onChange={e => prefs.set({ locale: e.target.value })}>{LOCALES.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label></footer>
    </aside>
  )
}
export const threads = (ws: Workspace, id: Id): CommentEntity[] => ws.repo.commentsOn(id).filter(c => !c.replyTo)

const STATUS = { draft: 'Draft', review: 'In review', approved: 'Approved', published: 'Published', retired: 'Retired' } as const
export const statusName = (s: keyof typeof STATUS) => STATUS[s]

function Heading({ items }: { items: Entity[] }) {
  const ws = useWs(), e = items[0]!
  if (items.length > 1) { const kinds = new Set(items.map(i => (i.kind === 'obj' ? lower(objectTypes.get(i.type)?.plural ?? 'object') : 'items'))); return <header className="inspector-head"><h2>{items.length} {kinds.size === 1 ? [...kinds][0] : 'items'} selected</h2><p className="muted">Changes apply to all of them.</p></header> }
  const why = ws.lockedBecause(e.id)
  if (e.kind === 'cxn') { const s = ws.repo.get(e.src), t = ws.repo.get(e.dst); return <header className="inspector-head"><h2 className="relation"><span dir="auto">{label(s)}</span><em>{connectionType(e.type).name}</em><span dir="auto">{label(t)}</span></h2></header> }
  if (e.kind === 'shape') return <header className="inspector-head"><h2>{{ text: 'Text', note: 'Note', rect: 'Rectangle', ellipse: 'Ellipse', image: 'Picture' }[e.shape]}</h2></header>
  const uses = e.kind === 'obj' ? ws.repo.occsOfDef(e.id) : [], models = new Set(uses.map(o => o.modelId)).size
  const risk = e.kind === 'obj' && e.type === 'risk' ? riskScore(e.attrs) : undefined
  return (
    <header className="inspector-head">
      <p className="kind"><ItemIcon e={e} />{e.kind === 'obj' ? objectTypes.get(e.type)?.name : e.kind === 'model' ? modelType(e.type).name : 'Folder'}</p>
      <h2 dir="auto">{label(e)}</h2>
      <p className="muted facts">
        {e.kind === 'obj' && <button className="link" onClick={() => ui.dialog('usage', { id: e.id })}>{uses.length ? `Used ${plural(uses.length, 'time')} in ${plural(models, 'model')}` : 'Not used in any model'}</button>}
        {e.kind === 'model' && <StatusSelect id={e.id} />}
        {risk && <span className={`risk ${risk.band}`}>Score {risk.score} · {risk.band}</span>}
        {'masterId' in e && e.masterId && ws.repo.has(e.masterId) && <button className="link" onClick={() => { const m = ws.repo.get(e.masterId); if (m?.kind === 'model') openModel(ws, m.id); else ui.set({ focus: e.masterId, selection: [] }) }}>Variant of “{label(ws.repo.get(e.masterId))}”</button>}
      </p>
      {why && <p className="why"><Lock size={13} />{why}</p>}
    </header>
  )
}

function StatusSelect({ id }: { id: Id }) {
  const ws = useWs(), m = useRepo([id], () => ws.repo.as('model', id), [id])
  if (!m) return null
  const manage = ws.access.can(m, 'manage'), write = ws.access.can(m, 'write')
  if (!write || ws.desktop) return <span className={`status ${m.status}`}>{STATUS[m.status]}</span>
  return <select className={`status ${m.status}`} aria-label="Status" value={m.status} onChange={e => { const v = e.target.value as typeof m.status; if (v === 'review') ui.dialog('review', { modelId: id }); else if (v === 'published') ui.dialog('publish', { modelId: id }); else if (m.status === 'published' && v === 'draft') setStatus(ws, id, 'draft'); else setStatus(ws, id, v) }}>
    {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map(s => <option key={s} value={s} disabled={s !== m.status && !manage && (s === 'approved' || s === 'published' || s === 'retired' || (m.status !== 'draft' && s === 'draft' && m.status !== 'published' && m.status !== 'review'))}>{STATUS[s]}</option>)}
  </select>
}

const SHORT = new Set(['name', 'description', 'identifier', 'owner', 'link'])
const own = (e: Entity): string[] => (e.kind === 'obj' ? objectTypes.get(e.type)?.attrs ?? ['name'] : e.kind === 'model' ? modelAttrs : e.kind === 'group' ? groupAttrs : e.kind === 'cxn' ? cxnAttrs.filter(a => (a === 'probability' || a === 'condition' ? connectionType(e.type).tag === 'flow' : a === 'cardinality' ? connectionType(e.type).tag === 'erm' : true)) : [])

function Properties({ items }: { items: Entity[] }) {
  const ws = useWs(), [all, setAll] = useState(false), many = items.length > 1
  const filter = useRepo(['kind:config'], () => { const s = ws.repo.configs('settings')[0]?.data as { filterId?: string } | undefined; const f = ws.repo.as('config', s?.filterId)?.data as { attributes?: string[] } | undefined; return f?.attributes })
  const attrs = useMemo(() => own(items[0]!).filter(a => items.every(e => own(e).includes(a)) && !(many && a === 'name') && (!filter || filter.includes(a) || a === 'name')), [items.map(i => i.id).join(), filter])
  const locked = items.map(e => (e.kind === 'cxn' ? ws.lockedBecause(e.src) && ws.lockedBecause(e.dst) : ws.lockedBecause(e.id))).find(Boolean)
  const has = (a: string) => items.some(e => 'attrs' in e && e.attrs[a] !== undefined && e.attrs[a] !== '')
  // Specific attributes matter more than the ones every object has.
  const visible = attrs.filter(a => all || SHORT.has(a) || has(a) || !['General', 'Governance'].includes(attributeTypes.get(a)!.group))
  if (!attrs.length) return <p className="muted">No properties. Use Format to change its appearance.</p>
  return (
    <div className="stack">
      {attributeGroups.map(g => { const l = visible.filter(a => attributeTypes.get(a)!.group === g); return l.length > 0 && <section key={g} className="attr-group">{g !== 'General' && <h3>{g}</h3>}{l.map(a => { const t = attributeTypes.get(a)!, id = `a-${a}`; return <div key={a} className={`attr ${t.type === 'longtext' || a === 'name' || t.type === 'link' ? 'wide' : ''}`}><span id={id} {...(t.help ? { 'data-tip': t.help } : {})}>{t.name}</span><div><AttributeInput id={items.map(i => i.id)} attr={a} labelledBy={id} disabled={!!locked} /></div></div> })}</section> })}
      {attrs.length > visible.length || all ? <Checkbox checked={all} onChange={setAll}>Show all attributes</Checkbox> : null}
    </div>
  )
}

