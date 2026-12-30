import { isSymbolAllowed, modelType, ruleKind, symbolFor, symbolOf } from '../method/index.ts'
import { newId } from '../ids.ts'
import type { Repo } from '../repo/repo.ts'
import type { ConfigEntity, CxnEntity, CxoEntity, Id, ModelEntity, ObjEntity, OccEntity, Point, ShapeEntity } from '../types.ts'
import { boundsOf, isLocalized, nameOf } from '../util.ts'
import { descendants, reparent, setParent } from './containers.ts'
import type { Draft } from './draft.ts'
import { CommandError, type Ctx } from './edit.ts'

/** Self-contained copy of part of a model. Works across models and across databases. */
export interface Clip { format: 'pd-clip'; occs: OccEntity[]; cxos: CxoEntity[]; shapes: ShapeEntity[]; objs: ObjEntity[]; cxns: CxnEntity[] }
export const isClip = (v: unknown): v is Clip => typeof v === 'object' && v !== null && (v as Clip).format === 'pd-clip' && Array.isArray((v as Clip).occs)

/**
 * `occurrence`: the same definitions appear once more. `definition`: independent new definitions.
 * `variant`: new definitions that remember their master.
 */
export type CopyMode = 'occurrence' | 'definition' | 'variant'

export function copySelection(repo: Repo, ids: Iterable<Id>): Clip {
  const occs = new Map<Id, OccEntity>(), shapes: ShapeEntity[] = []
  for (const id of ids) {
    const e = repo.get(id)
    if (e?.kind === 'occ') { occs.set(id, e); for (const c of descendants(repo, id)) occs.set(c.id, c) }
    if (e?.kind === 'shape') shapes.push(e)
  }
  const cxos = [...occs.keys()].flatMap(id => repo.cxosFrom(id)).filter(c => occs.has(c.dstOcc))
  const objs = [...new Set([...occs.values()].map(o => o.defId))].map(id => repo.need('obj', id)).filter(o => !o.restricted)
  const known = new Set(objs.map(o => o.id))
  const cxns = [...new Set(cxos.map(c => c.cxnId))].map(id => repo.need('cxn', id))
  return {
    format: 'pd-clip', shapes, objs, cxns,
    occs: [...occs.values()].filter(o => known.has(o.defId)),
    cxos: cxos.filter(c => known.has(occs.get(c.srcOcc)!.defId) && known.has(occs.get(c.dstOcc)!.defId)),
  }
}

const strip = <T extends { lock?: unknown }>(e: T): T => { const c = { ...e }; delete c.lock; return c }

/** Nearest equivalent of a symbol in another model type. */
function translate(modelTypeId: string, objType: string, o: OccEntity, clip: Clip): string | undefined {
  const names: string[] = []
  if (objType === 'rule') { const k = ruleKind(o.symbol); names.push(...{ xor: ['ruleXor', 'bpmnXor'], and: ['ruleAnd', 'bpmnAnd'], or: ['ruleOr', 'bpmnOr'] }[k]) }
  if (objType === 'event') names.push(!clip.cxos.some(c => c.dstOcc === o.id) ? 'bpmnStart' : !clip.cxos.some(c => c.srcOcc === o.id) ? 'bpmnEnd' : 'bpmnIntermediate')
  return names.find(n => isSymbolAllowed(modelTypeId, n)) ?? symbolFor(modelTypeId, objType)
}

export interface PasteResult { ids: Id[]; skipped: number }

/** Pastes a clip. `at` is where the top left corner of the copied area goes; without it the original position is offset. */
export function paste(d: Draft, a: { modelId: Id; clip: Clip; mode: CopyMode; at?: Point; groupId?: Id }): PasteResult {
  const model = d.repo.need('model', a.modelId)
  if (model.type === 'matrix') throw new CommandError('Objects are added to a matrix through its rows and columns')
  const groupId = a.groupId ?? model.groupId
  const b = boundsOf([...a.clip.occs, ...a.clip.shapes])
  if (!b) return { ids: [], skipped: 0 }
  const occupied = new Set(d.repo.occsIn(a.modelId).map(o => `${o.x},${o.y}`))
  let dx = a.at ? a.at.x - b.x : 0, dy = a.at ? a.at.y - b.y : 0
  if (!a.at) while (a.clip.occs.some(o => occupied.has(`${o.x + dx},${o.y + dy}`))) { dx += 24; dy += 24 }

  const defs = new Map<Id, Id>(), occs = new Map<Id, Id>(), cxns = new Map<Id, Id>()
  const ids: Id[] = []
  let skipped = 0
  for (const o of a.clip.objs) {
    if (a.mode === 'occurrence') {
      defs.set(o.id, o.id)
      if (!d.repo.has(o.id)) { const e: ObjEntity = { ...strip(o), groupId }; if (e.masterId && !d.repo.has(e.masterId)) delete e.masterId; d.add(e) }
    } else {
      const id = newId(); defs.set(o.id, id)
      const e: ObjEntity = { ...strip(o), id, groupId }
      delete e.masterId
      if (a.mode === 'variant' && d.repo.has(o.id)) e.masterId = o.id
      d.add(e)
    }
  }
  const sorted = [...a.clip.occs].sort((p, q) => p.z - q.z)
  for (const o of sorted) {
    const def = a.clip.objs.find(x => x.id === o.defId)!
    const symbol = isSymbolAllowed(model.type, o.symbol) ? o.symbol : translate(model.type, def.type, o, a.clip)
    if (!symbol || !!symbolOf(o.symbol).container !== !!symbolOf(symbol).container) { skipped++; continue }
    const id = newId(); occs.set(o.id, id); ids.push(id)
    const e: OccEntity = { ...o, id, modelId: a.modelId, defId: defs.get(o.defId)!, symbol, x: o.x + dx, y: o.y + dy }
    if (symbol !== o.symbol) { const s = symbolOf(symbol); e.x += (e.w - s.w) / 2; e.y += (e.h - s.h) / 2; e.w = s.w; e.h = s.h }
    delete e.parentId
    d.add(e)
  }
  for (const o of sorted) { const id = occs.get(o.id), up = o.parentId && occs.get(o.parentId); if (id && up) setParent(d, id, up) }
  reparent(d, sorted.filter(o => occs.has(o.id) && !(o.parentId && occs.has(o.parentId)) && !symbolOf(o.symbol).container).map(o => occs.get(o.id)!))
  for (const c of a.clip.cxos) {
    const s = occs.get(c.srcOcc), t = occs.get(c.dstOcc), src = a.clip.cxns.find(x => x.id === c.cxnId)
    if (!s || !t || !src) continue
    const from = defs.get(src.src), to = defs.get(src.dst)
    if (!from || !to) continue
    let cxnId = cxns.get(c.cxnId)
    if (!cxnId) {
      cxnId = d.repo.findCxn(from, to, src.type)?.id ?? d.add<CxnEntity>({ kind: 'cxn', id: d.repo.has(src.id) || a.mode !== 'occurrence' ? newId() : src.id, type: src.type, src: from, dst: to, attrs: src.attrs }).id
      if (d.repo.need('cxn', cxnId).origin === 'container') d.set(cxnId, 'origin', undefined)
      cxns.set(c.cxnId, cxnId)
    }
    const e: CxoEntity = { ...c, id: newId(), modelId: a.modelId, cxnId, srcOcc: s, dstOcc: t }
    if (c.points) e.points = c.points.map(p => ({ x: p.x + dx, y: p.y + dy }))
    d.add(e)
  }
  for (const s of a.clip.shapes) ids.push(d.add<ShapeEntity>({ ...s, id: newId(), modelId: a.modelId, x: s.x + dx, y: s.y + dy }).id)
  return { ids, skipped }
}

/** Copies a whole model. As a variant, the copy and its objects keep a link to the originals. */
export function duplicateModel(d: Draft, a: { modelId: Id; name: string; mode: CopyMode; groupId?: Id }, ctx: Ctx): Id {
  const m = d.repo.need('model', a.modelId)
  const e: ModelEntity = { ...strip(m), id: newId(), groupId: a.groupId ?? m.groupId, status: 'draft', createdAt: ctx.now ?? Date.now(), attrs: { ...m.attrs, name: { ...(isLocalized(m.attrs.name) ? m.attrs.name : {}), [ctx.locale]: a.name } } }
  delete e.masterId
  if (ctx.user) e.createdBy = ctx.user
  if (a.mode === 'variant') e.masterId = m.id
  d.add(e)
  if (m.type === 'matrix') return e.id
  const clip = copySelection(d.repo, [...d.repo.occsIn(m.id), ...d.repo.shapesIn(m.id)].map(x => x.id))
  const b = boundsOf([...clip.occs, ...clip.shapes])
  if (b) paste(d, { modelId: e.id, clip, mode: a.mode, at: { x: b.x, y: b.y }, groupId: e.groupId })
  return e.id
}

/** Creates a variant of an object definition. Attributes and assignments are copied; relationships are not. */
export function createObjectVariant(d: Draft, a: { objId: Id; name?: string; groupId?: Id }, ctx: Ctx): Id {
  const o = d.repo.need('obj', a.objId)
  const base = isLocalized(o.attrs.name) ? o.attrs.name : { [ctx.locale]: nameOf(o) }
  const e: ObjEntity = { ...strip(o), id: newId(), groupId: a.groupId ?? o.groupId, masterId: o.id, attrs: { ...o.attrs, name: { ...base, [ctx.locale]: a.name || `${nameOf(o, ctx.locale)} (variant)` } } }
  d.add(e)
  for (const x of d.repo.assignmentsOf(o.id)) d.add({ kind: 'assign', id: newId(), ownerId: e.id, modelId: x.modelId })
  return e.id
}

// ---- fragments ---------------------------------------------------------------------------------------------------

export interface FragmentData { modelType: string; clip: Clip }

export function saveFragment(d: Draft, a: { name: string; modelType: string; ids: Id[] }): Id {
  const clip = copySelection(d.repo, a.ids)
  if (!clip.occs.length && !clip.shapes.length) throw new CommandError('Select at least one object')
  const b = boundsOf([...clip.occs, ...clip.shapes])!
  const move = <T extends { x: number; y: number }>(e: T): T => ({ ...e, x: e.x - b.x, y: e.y - b.y })
  const data: FragmentData = { modelType: a.modelType, clip: { ...clip, occs: clip.occs.map(move), shapes: clip.shapes.map(move), cxos: clip.cxos.map(c => (c.points ? { ...c, points: c.points.map(p => ({ x: p.x - b.x, y: p.y - b.y })) } : c)) } }
  return d.add<ConfigEntity>({ kind: 'config', id: newId(), type: 'fragment', name: a.name, data }).id
}

/** Fragments always create new definitions, so that a template never becomes a shared object by accident. */
export function insertFragment(d: Draft, a: { fragmentId: Id; modelId: Id; at: Point }): PasteResult {
  const f = d.repo.need('config', a.fragmentId)
  const data = f.data as FragmentData
  if (f.type !== 'fragment' || !isClip(data.clip)) throw new CommandError('Not a fragment')
  modelType(data.modelType)
  return paste(d, { modelId: a.modelId, clip: data.clip, mode: 'definition', at: a.at })
}
