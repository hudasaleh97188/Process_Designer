import { useState } from 'react'
import { Eye, FilePlus2, Plus, Unlink, X } from 'lucide-react'
import { assignableModelTypes, connectionType, modelType, objectTypes, relations, setRelationship, type CxnEntity, type Entity, type Id } from '@pd/core'
import { ItemIcon } from '../explorer/Explorer.tsx'
import { label, openModel, targetFolder } from '../lib/actions.ts'
import { useRepo, useTopics, useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { ui } from '../lib/ui.ts'
import { Button, IconButton, MenuButton } from '../ui/ui.tsx'
import { Picker, useObjectChoices } from '../ui/Picker.tsx'

export function Links({ e }: { e: Entity }) {
  const ws = useWs()
  useTopics(['kind:assign', 'kind:cxn', 'kind:obj', 'kind:model', 'kind:occ'])
  const locked = e.kind === 'cxn' ? undefined : ws.lockedBecause(e.id)
  const uses = e.kind === 'obj' ? [...new Set(ws.repo.occsOfDef(e.id).map(o => o.modelId))] : []
  const owners = e.kind === 'model' ? ws.repo.assignmentsTo(e.id) : []
  const variants = e.kind === 'obj' || e.kind === 'model' ? ws.repo.variantsOf(e.id) : []
  return (
    <div className="stack">
      {e.kind !== 'model' && <Details ownerId={e.id} type={e.kind === 'obj' ? e.type : ''} locked={locked} />}
      {owners.length > 0 && <section className="attr-group"><h3>Details</h3><ul className="link-list">{owners.map(a => { const o = ws.repo.get(a.ownerId); return <li key={a.id}><button onClick={() => { const at = ws.repo.occsOfDef(a.ownerId)[0]; if (at) openModel(ws, at.modelId, [at.id]); else ui.set({ focus: a.ownerId, selection: [] }) }}><ItemIcon e={o} /><span dir="auto">{o?.kind === 'cxn' ? connectionType(o.type).name : label(o)}</span></button></li> })}</ul></section>}
      {e.kind === 'obj' && <Relations id={e.id} type={e.type} locked={locked} />}
      {e.kind === 'obj' && <section className="attr-group"><h3>Used in</h3>{uses.length ? <ul className="link-list">{uses.map(m => <li key={m}><button onClick={() => openModel(ws, m, ws.repo.occsOfDef(e.id).filter(o => o.modelId === m).map(o => o.id))}><ModelIcon type={ws.repo.need('model', m).type} /><span dir="auto">{label(ws.repo.get(m))}</span></button></li>)}</ul> : <p className="muted">No model shows this object.</p>}</section>}
      {variants.length > 0 && <section className="attr-group"><h3>Variants</h3><ul className="link-list">{variants.map(v => <li key={v.id}><button onClick={() => (v.kind === 'model' ? openModel(ws, v.id) : ui.set({ focus: v.id, selection: [] }))}><ItemIcon e={v} /><span dir="auto">{label(v)}</span></button></li>)}</ul></section>}
      {e.kind === 'model' && <ModelFacts id={e.id} />}
    </div>
  )
}
function ModelFacts({ id }: { id: Id }) {
  const ws = useWs(), byType = useRepo([`model:${id}`], () => { const m = new Map<string, Set<Id>>(); for (const o of ws.repo.occsIn(id)) { const d = ws.repo.as('obj', o.defId); if (d && d.type !== 'rule') { const s = m.get(d.type) ?? new Set<Id>(); s.add(d.id); m.set(d.type, s) } } return [...m].sort((a, b) => b[1].size - a[1].size) }, [id])
  return byType.length ? <section className="attr-group"><h3>Contains</h3><ul className="link-list">{byType.map(([t, s]) => <li key={t}><button onClick={() => { openModel(ws, id, ws.repo.occsIn(id).filter(o => s.has(o.defId)).map(o => o.id)) }}><span>{objectTypes.get(t)?.plural}</span><small>{s.size}</small></button></li>)}</ul></section> : null
}

function Details({ ownerId, type, locked }: { ownerId: Id; type: string; locked: string | undefined }) {
  const ws = useWs(), list = ws.repo.assignmentsOf(ownerId)
  return (
    <section className="attr-group"><h3>Detail models<MenuButton className="icon-btn" label="Add detail model" align="end" disabled={!!locked} items={[...assignableModelTypes(type).map(t => ({ label: `New ${modelType(t).name}`, icon: <ModelIcon type={t} />, run: () => ui.dialog('new-model', { groupId: targetFolder(ws), type: t, ownerId, name: label(ws.repo.get(ownerId)) }) })), 'line', { label: 'Existing model…', icon: <FilePlus2 size={14} />, run: () => ui.dialog('assign', { ownerId }) }]}><Plus size={14} /></MenuButton></h3>
      {list.length ? <ul className="link-list">{list.map(a => { const m = ws.repo.as('model', a.modelId); return m && <li key={a.id}><button onClick={() => openModel(ws, m.id)}><ModelIcon type={m.type} /><span dir="auto">{label(m)}</span></button><IconButton label="Remove link" disabled={!!locked} onClick={() => ws.run('Removed detail model link', d => { d.del(a.id); return true })}><Unlink size={13} /></IconButton></li> })}</ul> : <p className="muted">None. A detail model explains this item step by step.</p>}
    </section>
  )
}

function Relations({ id, type, locked }: { id: Id; type: string; locked: string | undefined }) {
  const ws = useWs(), [adding, setAdding] = useState(false)
  const rows = [...ws.repo.cxnsFrom(id).map(c => ({ c, other: c.dst, name: connectionType(c.type).name, out: true })), ...ws.repo.cxnsTo(id).map(c => ({ c, other: c.src, name: connectionType(c.type).inverse, out: false }))].filter(r => { const o = ws.repo.as('obj', r.other); return o && !o.restricted && o.type !== 'rule' })
  const groups = new Map<string, typeof rows>(); for (const r of rows) groups.set(r.name, [...(groups.get(r.name) ?? []), r])
  const show = (c: CxnEntity) => { const x = ws.repo.cxosOfCxn(c.id)[0]; if (x) openModel(ws, x.modelId, [x.id]) }
  return (
    <section className="attr-group"><h3>Relationships<IconButton label="Add relationship" disabled={!!locked} active={adding} onClick={() => setAdding(!adding)}><Plus size={14} /></IconButton></h3>
      {adding && <AddRelation id={id} type={type} onDone={() => setAdding(false)} />}
      {[...groups].map(([name, l]) => <div key={name} className="rel"><h4>{name}</h4><ul className="link-list">{l.map(r => <li key={r.c.id}><button onClick={() => ui.set({ focus: r.other, selection: [] })}><ItemIcon e={ws.repo.get(r.other)} /><span dir="auto">{label(ws.repo.get(r.other))}</span></button>{ws.repo.cxosOfCxn(r.c.id).length ? <IconButton label="Show in model" onClick={() => show(r.c)}><Eye size={13} /></IconButton> : <IconButton label="Remove relationship" disabled={!!locked || r.c.origin === 'container'} onClick={() => ws.run('Removed relationship', d => { d.del(r.c.id); return true })}><X size={13} /></IconButton>}</li>)}</ul></div>)}
      {!rows.length && !adding && <p className="muted">No relationships yet.</p>}
    </section>
  )
}
function AddRelation({ id, type, onDone }: { id: Id; type: string; onDone: () => void }) {
  const ws = useWs(), [kind, setKind] = useState('')
  const kinds = new Map<string, { name: string; out: boolean; type: string; others: Set<string> }>()
  for (const r of relations) for (const out of [true, false]) if ((out ? r.src : r.dst) === type && (out ? r.dst : r.src) !== 'rule') { const t = connectionType(r.type); if (t.tag === 'flow') continue; const key = `${out ? '>' : '<'}${r.type}`; const k = kinds.get(key) ?? { name: out ? t.name : t.inverse, out, type: r.type, others: new Set<string>() }; k.others.add(out ? r.dst : r.src); kinds.set(key, k) }
  const chosen = kinds.get(kind), choices = useObjectChoices(chosen ? [...chosen.others] : [], [id])
  return (
    <div className="stack box">
      <select aria-label="Kind of relationship" value={kind} onChange={e => setKind(e.target.value)} autoFocus><option value="" disabled>Kind of relationship</option>{[...kinds].sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, v]) => <option key={k} value={k}>{v.name} ({[...v.others].map(o => objectTypes.get(o)?.name).slice(0, 2).join(', ')}{v.others.size > 2 ? ', …' : ''})</option>)}</select>
      {chosen && <Picker placeholder="Which object?" choices={choices} onPick={o => { ws.run('Added relationship', d => { setRelationship(d, { src: chosen.out ? id : o, dst: chosen.out ? o : id, type: chosen.type, on: true }); return true }); onDone() }} />}
      <div><Button small onClick={onDone}>Cancel</Button></div>
    </div>
  )
}
