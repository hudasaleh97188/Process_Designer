import { implyRelationships, lineage, reparent } from '../commands/containers.ts'
import type { Draft } from '../commands/draft.ts'
import { newId } from '../ids.ts'
import type { Repo } from '../repo/repo.ts'
import { containmentRule, symbolOf } from '../method/index.ts'
import type { Attrs, CxnEntity, CxoEntity, DatabaseDump, Entity, Id, ModelEntity, ObjEntity, OccEntity } from '../types.ts'
import { isLocalized, nameOf, normalize } from '../util.ts'

export interface MergeOptions {
  /** Folder that receives the content. */
  groupId: Id
  /**
   * `merge`: items with the same identifier are the same thing; they are updated, the rest is added.
   * `copy`: everything is added as new.
   */
  mode: 'merge' | 'copy'
  /** Derive lane membership from positions, for files that do not state it. */
  contain?: boolean
  /** Replaces attributes and drawings of models by those of the source, as when going back to a version. */
  exact?: boolean
  /** `keep` leaves definitions that already exist untouched and only adds missing ones. */
  definitions?: 'update' | 'keep'
}
export interface MergeResult { models: Id[]; added: Record<string, number>; updated: Record<string, number>; groups: Id[] }

const mergeAttrs = (into: Attrs, from: Attrs): Attrs => {
  const out = { ...into }
  for (const [k, v] of Object.entries(from)) { const cur = out[k]; out[k] = isLocalized(v) && isLocalized(cur) ? { ...cur, ...v } : v }
  return out
}

/**
 * Brings foreign content into the database. Used by every import format and by database merge.
 * Folders match by path, models and objects by identifier, relationships by source, target and type.
 */
export function mergeEntities(d: Draft, src: Entity[], o: MergeOptions): MergeResult {
  const r: MergeResult = { models: [], added: {}, updated: {}, groups: [] }
  const count = (m: Record<string, number>, k: string) => { m[k] = (m[k] ?? 0) + 1 }
  const ids = new Map<Id, Id>()
  const of = <K extends Entity['kind']>(k: K) => src.filter((e): e is Extract<Entity, { kind: K }> => e.kind === k)
  const fresh = (id: Id) => (o.mode === 'copy' || d.repo.has(id) ? newId() : id)

  const groups = of('group'), known = new Set(groups.map(g => g.id))
  const roots = groups.filter(g => !g.parentId || !known.has(g.parentId))
  // A single top folder stands for the target folder itself.
  const collapse = roots.length === 1
  const visit = (id: Id, parent: Id) => {
    const g = groups.find(x => x.id === id)!
    let to: Id
    if (collapse && id === roots[0]!.id) to = parent
    else {
      const same = o.mode === 'merge' ? d.repo.childGroups(parent).find(x => normalize(nameOf(x)) === normalize(nameOf(g))) : undefined
      if (same) to = same.id
      else { to = d.add({ ...g, id: fresh(g.id), parentId: parent, order: Math.max(0, ...d.repo.childGroups(parent).map(x => x.order)) + 1 }).id; count(r.added, 'group'); r.groups.push(to) }
    }
    ids.set(id, to)
    for (const c of groups.filter(x => x.parentId === id).sort((a, b) => a.order - b.order)) visit(c.id, to)
  }
  for (const g of roots.sort((a, b) => a.order - b.order)) visit(g.id, o.groupId)
  const groupFor = (id: Id) => ids.get(id) ?? o.groupId

  const upsert = (e: ObjEntity | ModelEntity) => {
    const cur = o.mode === 'merge' ? d.repo.get(e.id) : undefined
    if (cur && cur.kind === e.kind && cur.type === e.type) {
      const attrs = e.kind === 'obj' && o.definitions === 'keep' ? cur.attrs : o.exact ? e.attrs : mergeAttrs(cur.attrs, e.attrs)
      if (JSON.stringify(attrs) !== JSON.stringify(cur.attrs)) { d.patch(cur.id, { attrs }); count(r.updated, e.kind) }
      ids.set(e.id, cur.id)
      return cur.id
    }
    const id = fresh(e.id)
    const copy = { ...e, id, groupId: groupFor(e.groupId) }
    delete copy.lock; delete copy.masterId
    // An approval counts only in the database where it was given.
    if (copy.kind === 'model' && copy.status !== 'retired') copy.status = 'draft'
    d.add(copy); ids.set(e.id, id); count(r.added, e.kind)
    return id
  }
  for (const e of of('obj')) if (!e.restricted) upsert(e)
  const models = of('model')
  for (const m of models) {
    const existed = o.mode === 'merge' && d.repo.has(m.id)
    const id = upsert(m)
    r.models.push(id)
    if (existed && ids.get(m.id) === m.id) {
      const before = signature(d.repo.occsIn(id), d.repo.cxosIn(id))
      const after = signature(src.filter((e): e is OccEntity => e.kind === 'occ' && e.modelId === m.id), src.filter((e): e is CxoEntity => e.kind === 'cxo' && e.modelId === m.id))
      if (before === after && !o.exact) { ids.set(`skip:${m.id}`, id); continue }
      const cxns = new Set(d.repo.cxosIn(id).map(c => c.cxnId))
      d.del(...[...d.repo.occsIn(id), ...d.repo.shapesIn(id)].map(x => x.id))
      // Relationships that were only drawn here come back with the new drawing, if it still contains them.
      for (const c of cxns) { const x = d.repo.as('cxn', c); if (x && !x.origin && !d.repo.cxosOfCxn(c).length) d.del(c) }
      count(r.updated, 'content')
    }
  }
  for (const e of [...of('obj'), ...models]) { const id = ids.get(e.id), master = e.masterId ? ids.get(e.masterId) ?? (d.repo.has(e.masterId) ? e.masterId : undefined) : undefined; if (id && master && master !== id) d.patch(id, { masterId: master }) }

  const skipped = (modelId: Id) => ids.has(`skip:${modelId}`)
  for (const c of of('cxn')) {
    const s = ids.get(c.src), t = ids.get(c.dst)
    if (!s || !t) continue
    const cur = d.repo.findCxn(s, t, c.type)
    if (cur) { ids.set(c.id, cur.id); const attrs = o.exact ? c.attrs : mergeAttrs(cur.attrs, c.attrs); if (JSON.stringify(attrs) !== JSON.stringify(cur.attrs)) { d.patch(cur.id, { attrs }); count(r.updated, 'cxn') } continue }
    const e: CxnEntity = { ...c, id: fresh(c.id), src: s, dst: t }
    d.add(e); ids.set(c.id, e.id); count(r.added, 'cxn')
  }
  const occs = of('occ').filter(x => ids.has(x.modelId) && ids.has(x.defId) && !skipped(x.modelId))
  for (const x of occs) {
    const e: OccEntity = { ...x, id: fresh(x.id), modelId: ids.get(x.modelId)!, defId: ids.get(x.defId)! }
    delete e.parentId
    d.add(e); ids.set(x.id, e.id); count(r.added, 'occ')
  }
  for (const x of occs) { const p = x.parentId && ids.get(x.parentId); if (p) d.set(ids.get(x.id)!, 'parentId', p) }
  for (const x of of('cxo')) {
    const s = ids.get(x.srcOcc), t = ids.get(x.dstOcc), c = ids.get(x.cxnId)
    if (skipped(x.modelId) || !s || !t || !c || !d.repo.has(s) || !d.repo.has(t)) continue
    d.add({ ...x, id: fresh(x.id), modelId: ids.get(x.modelId)!, cxnId: c, srcOcc: s, dstOcc: t })
  }
  for (const x of of('shape')) if (ids.has(x.modelId) && !skipped(x.modelId)) d.add({ ...x, id: fresh(x.id), modelId: ids.get(x.modelId)! })
  for (const x of of('assign')) {
    const owner = ids.get(x.ownerId), m = ids.get(x.modelId)
    if (owner && m && !d.repo.assignmentsOf(owner).some(q => q.modelId === m)) d.add({ ...x, id: fresh(x.id), ownerId: owner, modelId: m })
  }
  for (const m of models) if (m.matrix) d.patch(ids.get(m.id)!, { matrix: { ...m.matrix, rows: m.matrix.rows.flatMap(x => ids.get(x) ?? []), cols: m.matrix.cols.flatMap(x => ids.get(x) ?? []) } })
  for (const x of of('comment')) { const t = ids.get(x.targetId); if (t && !d.repo.has(x.id) && (!x.replyTo || ids.has(x.replyTo))) { const e = { ...x, id: fresh(x.id), targetId: t }; if (x.replyTo) e.replyTo = ids.get(x.replyTo)!; if (x.modelId) { const m = ids.get(x.modelId); if (m) e.modelId = m; else delete e.modelId } d.add(e); ids.set(x.id, e.id) } }
  for (const x of of('config')) if (!d.repo.configs(x.type).some(c => c.id === x.id || (c.name === x.name && c.type === x.type)) && x.type !== 'settings') { d.add({ ...x, id: fresh(x.id) }); count(r.added, 'config') }

  for (const m of r.models) {
    const list = d.repo.occsIn(m)
    if (!list.some(x => symbolOf(x.symbol).container)) continue
    if (o.contain) reparent(d, list.filter(x => x.symbol !== 'bpmnPool').sort((a, b) => b.w * b.h - a.w * a.h).map(x => x.id))
    implyRelationships(d, m)
    // A relationship that follows from the lane is tied to the lane again.
    for (const x of d.repo.occsIn(m)) for (const c of lineage(d.repo, x)) {
      const rule = containmentRule(d.repo.need('obj', c.defId).type, d.repo.need('obj', x.defId).type)
      const cxn = rule && (rule.into ? d.repo.findCxn(x.defId, c.defId, rule.type) : d.repo.findCxn(c.defId, x.defId, rule.type))
      if (cxn?.origin === 'stated' && !d.repo.cxosOfCxn(cxn.id).length) d.set(cxn.id, 'origin', 'container')
    }
  }
  return r
}

/** Content fingerprint of a model, so that a repeated import changes nothing. */
function signature(occs: OccEntity[], cxos: CxoEntity[]): string {
  const at = new Map(occs.map(o => [o.id, `${o.defId}@${o.symbol},${Math.round(o.x)},${Math.round(o.y)},${Math.round(o.w)},${Math.round(o.h)}`]))
  return [...at.values()].sort().join('|') + '#' + cxos.map(c => `${at.get(c.srcOcc)}>${at.get(c.dstOcc)}`).sort().join('|')
}

export function toDump(name: string, entities: Iterable<Entity>): DatabaseDump {
  return { format: 'process-designer', version: 1, name, exportedAt: new Date().toISOString(), entities: [...entities] }
}
export function parseDump(text: string): DatabaseDump {
  const v = JSON.parse(text) as Partial<DatabaseDump>
  if (v?.format !== 'process-designer' || v.version !== 1 || !Array.isArray(v.entities)) throw new Error('This is not a Process Designer file')
  return v as DatabaseDump
}

/** Models with everything needed to understand them on their own: definitions, relationships, details and folders. */
export function subsetOf(repo: Repo, modelIds: Iterable<Id>): Entity[] {
  const out = new Map<Id, Entity>()
  const put = (e: Entity | undefined) => { if (e) out.set(e.id, e) }
  const models = [...new Set(modelIds)].map(id => repo.as('model', id)).filter(m => m !== undefined)
  const defs = new Set<Id>()
  for (const m of models) {
    for (const x of repo.occsIn(m.id)) { put(x); defs.add(x.defId) }
    for (const x of repo.cxosIn(m.id)) { put(x); put(repo.as('cxn', x.cxnId)) }
    for (const x of repo.shapesIn(m.id)) put(x)
    for (const x of [...(m.matrix?.rows ?? []), ...(m.matrix?.cols ?? [])]) defs.add(x)
    put(m)
  }
  for (const id of defs) { put(repo.as('obj', id)); for (const c of repo.cxnsFrom(id)) if (defs.has(c.dst)) put(c) }
  const list = [...out.values()]
  for (const e of list) if (e.kind === 'obj' || e.kind === 'model') for (const g of repo.groupPath(e.groupId)) put(g)
  for (const e of list) if (e.kind === 'obj' || e.kind === 'cxn') for (const a of repo.assignmentsOf(e.id)) if (out.has(a.modelId)) put(a)
  return [...out.values()].filter(e => !(e.kind === 'obj' && e.restricted))
}
