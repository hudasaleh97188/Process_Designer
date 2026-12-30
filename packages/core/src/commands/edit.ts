import {
  allowedConnections, assignableModelTypes, defaultSymbol, isConnectionAllowed, isSymbolAllowed, modelType, modelTypes, objectTypes, symbolFor, symbolOf, symbols,
} from '../method/index.ts'
import { newId } from '../ids.ts'
import type { Repo } from '../repo/repo.ts'
import type { AssignEntity, Attrs, AttrValue, CxnEntity, CxoEntity, Entity, Id, Localized, ModelEntity, ObjEntity, OccEntity, Rect, ShapeEntity, Side, Style } from '../types.ts'
import { center, intersects, isLocalized, nameOf, normalize } from '../util.ts'
import { attributeTypes } from '../method/attributes.ts'
import { boundaryHost, contentRect, descendants, reparent, setParent, shift, stackLanes } from './containers.ts'
import type { Draft } from './draft.ts'

export class CommandError extends Error {}

export interface Ctx { locale: string; userId?: string; user?: string; now?: number }
export const defaultCtx: Ctx = { locale: 'en' }

const localized = (text: string, locale: string): Localized => ({ [locale]: text })

// ---- repository items --------------------------------------------------------------------------------------------

export function createGroup(d: Draft, a: { parentId: Id | null; name: string }, ctx: Ctx): Id {
  if (a.parentId !== null) d.repo.need('group', a.parentId)
  const order = Math.max(0, ...d.repo.childGroups(a.parentId).map(g => g.order)) + 1
  return d.add({ kind: 'group', id: newId(), parentId: a.parentId, attrs: { name: localized(a.name, ctx.locale) }, order }).id
}

export function createModel(d: Draft, a: { type: string; name: string; groupId: Id; attrs?: Attrs }, ctx: Ctx): Id {
  if (!modelTypes.has(a.type)) throw new CommandError(`Unknown model type: ${a.type}`)
  d.repo.need('group', a.groupId)
  const m: ModelEntity = { kind: 'model', id: newId(), type: a.type, groupId: a.groupId, attrs: { ...a.attrs, name: localized(a.name, ctx.locale) }, status: 'draft', createdAt: ctx.now ?? Date.now() }
  if (ctx.user) m.createdBy = ctx.user
  if (a.type === 'matrix') m.matrix = { rowType: 'function', colType: 'role', cxnType: 'executes', rows: [], cols: [] }
  return d.add(m).id
}

export function createObject(d: Draft, a: { type: string; name: string; groupId: Id; symbol?: string; attrs?: Attrs }, ctx: Ctx): Id {
  if (!objectTypes.has(a.type)) throw new CommandError(`Unknown object type: ${a.type}`)
  d.repo.need('group', a.groupId)
  const e: ObjEntity = { kind: 'obj', id: newId(), type: a.type, groupId: a.groupId, attrs: { ...a.attrs, ...(a.name ? { name: localized(a.name, ctx.locale) } : {}) } }
  if (a.symbol && a.symbol !== defaultSymbol(a.type)) e.symbol = a.symbol
  return d.add(e).id
}

/** Sets one attribute; an empty value removes it. Language-dependent text goes into the given language. */
export function setAttribute(d: Draft, a: { id: Id; attr: string; value: AttrValue | null; locale?: string }, ctx: Ctx): void {
  const e = d.repo.get(a.id)
  if (!e || !('attrs' in e)) throw new CommandError('This item has no attributes')
  const type = attributeTypes.get(a.attr)
  if (!type) throw new CommandError(`Unknown attribute: ${a.attr}`)
  const empty = a.value === null || a.value === ''
  if (type.localized && !isLocalized(a.value)) {
    const locale = a.locale ?? ctx.locale
    const cur = e.attrs[a.attr]
    if (cur !== undefined && !isLocalized(cur)) d.set(a.id, ['attrs', a.attr], empty ? undefined : localized(String(a.value), locale))
    else d.set(a.id, ['attrs', a.attr, locale], empty ? undefined : String(a.value))
  } else d.set(a.id, ['attrs', a.attr], empty ? undefined : a.value)
}

export function moveItems(d: Draft, a: { ids: Id[]; groupId: Id | null }): void {
  for (const id of a.ids) {
    const e = d.repo.get(id)
    if (e?.kind === 'group') {
      if (a.groupId && d.repo.groupSubtree(id).includes(a.groupId)) throw new CommandError('A folder cannot be moved into itself')
      if (e.parentId !== a.groupId) d.set(id, 'parentId', a.groupId)
    } else if (e?.kind === 'model' || e?.kind === 'obj') {
      if (!a.groupId) throw new CommandError('Models and objects must be in a folder')
      d.repo.need('group', a.groupId)
      if (e.groupId !== a.groupId) d.set(id, 'groupId', a.groupId)
    }
  }
}

/**
 * Deletes repository items. With `withObjects`, definitions used only by the deleted models go too;
 * definitions that still occur in any other model are always kept.
 */
export function deleteItems(d: Draft, a: { ids: Id[]; withObjects?: boolean }): void {
  const models = new Set<Id>()
  for (const id of a.ids) {
    const e = d.repo.get(id)
    if (e?.kind === 'model') models.add(id)
    if (e?.kind === 'group') for (const g of d.repo.groupSubtree(id)) for (const m of d.repo.modelsIn(g)) models.add(m.id)
  }
  const defs = new Set<Id>()
  if (a.withObjects) for (const m of models) for (const o of d.repo.occsIn(m)) defs.add(o.defId)
  const cxns = new Set([...models].flatMap(m => d.repo.cxosIn(m).map(c => c.cxnId)))
  d.del(...a.ids)
  dropUndrawn(d, cxns)
  for (const id of defs) if (d.repo.has(id) && d.repo.occsOfDef(id).length === 0) d.del(id)
}

/** Removes relationships whose last drawing is gone, unless they were stated explicitly. */
export function dropUndrawn(d: Draft, cxnIds: Iterable<Id>): void {
  for (const id of cxnIds) {
    const c = d.repo.as('cxn', id)
    if (c && !c.origin && d.repo.cxosOfCxn(id).length === 0 && !stillContained(d, c)) d.del(id)
  }
}
function stillContained(d: Draft, c: CxnEntity): boolean {
  const inside = (outer: Id, inner: Id) => d.repo.occsOfDef(inner).some(o => { for (let q = d.repo.as('occ', o.parentId), n = 0; q && n < 20; q = d.repo.as('occ', q.parentId), n++) if (q.defId === outer) return true; return false })
  const kept = inside(c.src, c.dst) || inside(c.dst, c.src)
  if (kept) d.set(c.id, 'origin', 'container')
  return kept
}

// ---- diagram contents --------------------------------------------------------------------------------------------

export interface PlaceArgs {
  modelId: Id; symbol: string; x: number; y: number
  /** Existing definition to show. Without it a new one is created. */
  defId?: Id; name?: string; groupId?: Id; w?: number; h?: number; attrs?: Attrs
}

const topZ = (repo: Repo, modelId: Id) => Math.max(0, ...repo.occsIn(modelId).map(o => o.z)) + 1

/** Places an object; `x`/`y` is the centre. Returns the occurrence id. */
export function placeObject(d: Draft, a: PlaceArgs, ctx: Ctx): Id {
  const model = d.repo.need('model', a.modelId)
  let symbol = a.symbol
  if (!symbols.has(symbol)) throw new CommandError(`Unknown symbol: ${symbol}`)
  if (a.defId) {
    const def = d.repo.need('obj', a.defId)
    if (symbolOf(symbol).type !== def.type) symbol = symbolFor(model.type, def.type, def.symbol) ?? symbol
    if (symbolOf(symbol).type !== def.type) throw new CommandError(`${objectTypes.get(def.type)?.name ?? 'This object'} cannot be placed in a ${modelType(model.type).name}`)
  }
  if (!isSymbolAllowed(model.type, symbol)) throw new CommandError(`${symbolOf(symbol).name} is not allowed in a ${modelType(model.type).name}`)
  const sym = symbolOf(symbol)
  const defId = a.defId ?? createObject(d, { type: sym.type, name: a.name ?? '', groupId: a.groupId ?? model.groupId, symbol, ...(a.attrs ? { attrs: a.attrs } : {}) }, ctx)
  const w = a.w ?? sym.w, h = a.h ?? sym.h
  const occ = d.add<OccEntity>({ kind: 'occ', id: newId(), modelId: a.modelId, defId, symbol, x: Math.round(a.x - w / 2), y: Math.round(a.y - h / 2), w, h, z: sym.container ? 0 : topZ(d.repo, a.modelId) })
  if (sym.container === 'row' || sym.container === 'column') { fitLane(d, occ.id); stackLanes(d, a.modelId); adopt(d, occ.id) }
  else { snapToHost(d, occ.id); reparent(d, [occ.id]); if (sym.container) adopt(d, occ.id) }
  return occ.id
}

/** A new lane joins the pool under it, or continues the existing row of lanes. */
function fitLane(d: Draft, id: Id): void {
  const o = d.repo.need('occ', id)
  const kind = symbolOf(o.symbol).container
  const others = d.repo.occsIn(o.modelId).filter(q => q.id !== id && symbolOf(q.symbol).container === kind)
  if (o.symbol === 'bpmnPool') {
    const last = others.filter(q => q.symbol === 'bpmnPool').sort((a, b) => b.y + b.h - a.y - a.h)[0]
    if (last && others.some(q => intersects(q, o))) { shift(d, [id], last.x - o.x, last.y + last.h + 40 - o.y); d.patch(id, { w: last.w }) }
    return
  }
  const c = center(o)
  const pools = others.filter(q => q.symbol === 'bpmnPool')
  const pool = pools.find(q => intersects(q, { x: c.x, y: c.y, w: 1, h: 1 })) ?? (o.symbol.startsWith('bpmn') && pools.length === 1 ? pools[0] : undefined)
  if (pool) {
    const lanes = d.repo.childOccs(pool.id).filter(q => symbolOf(q.symbol).container === 'row')
    const inner = contentRect(pool)
    setParent(d, id, pool.id)
    if (!lanes.length) d.patch(id, { x: inner.x, y: inner.y, w: inner.w, h: inner.h })
    else { const before = lanes.filter(l => l.y + l.h / 2 <= c.y); const y = before.length ? Math.max(...before.map(l => l.y + l.h)) : inner.y; d.patch(id, { x: inner.x, y: y + 1, w: inner.w }) }
    return
  }
  const lanes = others.filter(q => q.symbol !== 'bpmnPool' && !q.parentId)
  if (!lanes.length) return
  if (kind === 'column') d.patch(id, { x: Math.max(...lanes.filter(l => l.x + l.w / 2 <= c.x).map(l => l.x + l.w), Math.min(...lanes.map(l => l.x)) - o.w) + 1, y: lanes[0]!.y, h: lanes[0]!.h })
  else d.patch(id, { y: Math.max(...lanes.filter(l => l.y + l.h / 2 <= c.y).map(l => l.y + l.h), Math.min(...lanes.map(l => l.y)) - o.h) + 1, x: lanes[0]!.x, w: lanes[0]!.w })
}

/** Symbols already lying where a container is placed become its contents. */
function adopt(d: Draft, containerId: Id): void {
  const c = d.repo.need('occ', containerId)
  reparent(d, d.repo.occsIn(c.modelId).filter(o => o.id !== containerId && !symbolOf(o.symbol).container).map(o => o.id))
}

/** An intermediate event dropped on the border of an activity is centred on that border. */
function snapToHost(d: Draft, id: Id): void {
  const o = d.repo.need('occ', id)
  const host = boundaryHost(d.repo, o)
  if (!host) return
  const c = center(o)
  const edges = [Math.abs(c.y - host.y - host.h), Math.abs(c.y - host.y), Math.abs(c.x - host.x - host.w), Math.abs(c.x - host.x)]
  const i = edges.indexOf(Math.min(...edges))
  const x = i < 2 ? c.x : i === 2 ? host.x + host.w : host.x, y = i === 0 ? host.y + host.h : i === 1 ? host.y : c.y
  d.patch(id, { x: Math.round(x - o.w / 2), y: Math.round(y - o.h / 2) })
}

export interface ConnectArgs { modelId: Id; srcOcc: Id; dstOcc: Id; type?: string; srcSide?: Side; dstSide?: Side; attrs?: Attrs; flow?: 'default' | 'conditional' }

/** Connects two occurrences. The relationship itself is reused if it already exists in the repository. */
export function connect(d: Draft, a: ConnectArgs): Id {
  const model = d.repo.need('model', a.modelId)
  const s = d.repo.need('occ', a.srcOcc), t = d.repo.need('occ', a.dstOcc)
  if (s.id === t.id) throw new CommandError('An object cannot be connected with itself')
  if (s.modelId !== a.modelId || t.modelId !== a.modelId) throw new CommandError('Both objects must be in this model')
  let src = d.repo.need('obj', s.defId), dst = d.repo.need('obj', t.defId)
  let from = s, to = t
  let type = a.type
  const forward = allowedConnections(model.type, src.type, dst.type)
  if (!type) {
    if (forward.length) type = forward[0]!.id
    else {
      const back = allowedConnections(model.type, dst.type, src.type)
      if (!back.length) throw new CommandError(`The method does not allow a connection between ${objectTypes.get(src.type)?.name} and ${objectTypes.get(dst.type)?.name} here`)
      type = back[0]!.id; [src, dst] = [dst, src]; [from, to] = [to, from]
    }
  } else if (!isConnectionAllowed(model.type, src.type, type, dst.type)) {
    if (!isConnectionAllowed(model.type, dst.type, type, src.type)) throw new CommandError(`This connection is not allowed in a ${modelType(model.type).name}`)
    ;[src, dst] = [dst, src]; [from, to] = [to, from]
  }
  const swapped = from !== s
  const dup = d.repo.cxosFrom(from.id).find(c => c.dstOcc === to.id && d.repo.as('cxn', c.cxnId)?.type === type)
  if (dup) return dup.id
  // Branches out of one rule can lead to several occurrences of the same definition; those stay one relationship.
  const known = d.repo.findCxn(src.id, dst.id, type)
  const cxnId = known?.id ?? d.add({ kind: 'cxn', id: newId(), type, src: src.id, dst: dst.id, attrs: a.attrs ?? {} }).id
  if (known?.origin === 'container') d.set(known.id, 'origin', undefined)
  const e: CxoEntity = { kind: 'cxo', id: newId(), modelId: a.modelId, cxnId, srcOcc: from.id, dstOcc: to.id }
  const [ss, ds] = swapped ? [a.dstSide, a.srcSide] : [a.srcSide, a.dstSide]
  if (ss) e.srcSide = ss
  if (ds) e.dstSide = ds
  if (a.flow) e.flow = a.flow
  return d.add(e).id
}

/** Changes the relationship type of a drawn connection. */
export function changeConnectionType(d: Draft, a: { cxoId: Id; type: string }): void {
  const c = d.repo.need('cxo', a.cxoId), cxn = d.repo.need('cxn', c.cxnId)
  if (cxn.type === a.type) return
  const model = d.repo.need('model', c.modelId)
  const s = d.repo.need('obj', cxn.src), t = d.repo.need('obj', cxn.dst)
  if (!isConnectionAllowed(model.type, s.type, a.type, t.type)) throw new CommandError('This connection type is not allowed here')
  const target = d.repo.findCxn(cxn.src, cxn.dst, a.type)
  const id = target?.id ?? d.add({ kind: 'cxn', id: newId(), type: a.type, src: cxn.src, dst: cxn.dst, attrs: cxn.attrs }).id
  d.set(c.id, 'cxnId', id)
  dropUndrawn(d, [cxn.id])
}

export function reverseConnection(d: Draft, a: { cxoId: Id }): Id {
  const c = d.repo.need('cxo', a.cxoId), cxn = d.repo.need('cxn', c.cxnId)
  const model = d.repo.need('model', c.modelId)
  const s = d.repo.need('obj', cxn.src), t = d.repo.need('obj', cxn.dst)
  const options = allowedConnections(model.type, t.type, s.type)
  if (!options.length) throw new CommandError('The method does not allow the opposite direction')
  const type = (options.find(o => o.id === cxn.type) ?? options[0]!).id
  d.del(c.id)
  dropUndrawn(d, [cxn.id])
  return connect(d, { modelId: c.modelId, srcOcc: c.dstOcc, dstOcc: c.srcOcc, type, attrs: cxn.attrs })
}

/** Attaches one end of a connection to another occurrence. */
export function reconnect(d: Draft, a: { cxoId: Id; end: 'src' | 'dst'; occId: Id; side?: Side }): Id {
  const c = d.repo.need('cxo', a.cxoId), cxn = d.repo.need('cxn', c.cxnId)
  const same = (a.end === 'src' ? c.srcOcc : c.dstOcc) === a.occId
  if (same) { d.patch(c.id, { [a.end === 'src' ? 'srcSide' : 'dstSide']: a.side, points: undefined }); return c.id }
  const srcOcc = a.end === 'src' ? a.occId : c.srcOcc, dstOcc = a.end === 'dst' ? a.occId : c.dstOcc
  const model = d.repo.need('model', c.modelId)
  const st = d.repo.need('obj', d.repo.need('occ', srcOcc).defId).type, dt = d.repo.need('obj', d.repo.need('occ', dstOcc).defId).type
  const options = allowedConnections(model.type, st, dt)
  if (!options.length) throw new CommandError('The method does not allow this connection')
  const type = (options.find(o => o.id === cxn.type) ?? options[0]!).id
  d.del(c.id)
  dropUndrawn(d, [cxn.id])
  return connect(d, { modelId: c.modelId, srcOcc, dstOcc, type, attrs: cxn.attrs, ...(a.side ? { [a.end === 'src' ? 'srcSide' : 'dstSide']: a.side } : {}) })
}

/** Moves occurrences and graphics, taking container contents along. */
export function moveOccurrences(d: Draft, a: { ids: Id[]; dx: number; dy: number }): void {
  const occs = a.ids.map(id => d.repo.as('occ', id)).filter(o => o !== undefined)
  for (const id of a.ids) { const s = d.repo.as('shape', id); if (s) d.patch(id, { x: s.x + a.dx, y: s.y + a.dy }) }
  if (!occs.length) return
  // Boundary events travel with their activity.
  const inside = new Set(occs.flatMap(o => descendants(d.repo, o.id).map(q => q.id)))
  const top = occs.filter(o => !inside.has(o.id))
  shift(d, top.map(o => o.id), a.dx, a.dy)
  const plain = top.filter(o => !isLaneSymbol(o.symbol)).map(o => o.id)
  for (const id of plain) snapToHost(d, id)
  reparent(d, plain)
  if (top.some(o => symbolOf(o.symbol).container)) stackLanes(d, top[0]!.modelId)
}
const isLaneSymbol = (s: string) => { const c = symbolOf(s).container; return (c === 'row' || c === 'column') && s !== 'bpmnPool' }

export function resizeOccurrence(d: Draft, a: { id: Id } & Rect): void {
  const e = d.repo.get(a.id)
  if (e?.kind === 'shape') { d.patch(a.id, { x: a.x, y: a.y, w: Math.max(8, a.w), h: Math.max(8, a.h) }); return }
  const o = d.repo.need('occ', a.id)
  const sym = symbolOf(o.symbol)
  const min = sym.container ? { w: 120, h: 80 } : { w: Math.min(20, sym.w), h: Math.min(20, sym.h) }
  const next = { x: Math.round(a.x), y: Math.round(a.y), w: Math.max(min.w, Math.round(a.w)), h: Math.max(min.h, Math.round(a.h)) }
  d.patch(a.id, next)
  if (sym.container === 'row' || sym.container === 'column') {
    // The pool follows its lanes, and lanes follow their pool.
    if (o.symbol === 'bpmnPool') {
      const lanes = d.repo.childOccs(o.id).filter(q => isLaneSymbol(q.symbol)).sort((p, q) => p.y - q.y)
      const last = lanes[lanes.length - 1]
      if (last) d.patch(last.id, { h: Math.max(90, last.h + next.h - o.h) })
    } else if (o.parentId) { const p = d.repo.as('occ', o.parentId); if (p?.symbol === 'bpmnPool' && next.w !== o.w) d.patch(p.id, { w: p.w + next.w - o.w }) }
    else if (sym.container === 'column') for (const q of d.repo.occsIn(o.modelId)) if (q.id !== o.id && !q.parentId && symbolOf(q.symbol).container === 'column') d.patch(q.id, { h: next.h, y: next.y })
    stackLanes(d, o.modelId)
  }
  if (sym.container) adopt(d, o.id)
}

/**
 * Removes occurrences, connections and graphics from a model.
 * Definitions stay in the repository unless `definitions` is set, and even then only unused ones go.
 */
export function removeFromModel(d: Draft, a: { ids: Id[]; definitions?: boolean }): Id[] {
  const cxns = new Set<Id>(), defs = new Set<Id>()
  let modelId: Id | undefined, lanes = false
  const occs: Id[] = [], others: Id[] = []
  for (const id of a.ids) {
    const e = d.repo.get(id)
    if (e?.kind === 'occ') {
      occs.push(id); defs.add(e.defId); modelId = e.modelId
      lanes ||= !!symbolOf(e.symbol).container
      for (const c of [...d.repo.cxosFrom(id), ...d.repo.cxosTo(id)]) cxns.add(c.cxnId)
    } else if (e?.kind === 'cxo') { cxns.add(e.cxnId); others.push(id) } else if (e?.kind === 'shape') others.push(id)
  }
  d.del(...others)
  for (const id of occs) {
    // Detach first, so that relationships implied by containment are maintained.
    const o = d.repo.as('occ', id)
    if (!o) continue
    const up = d.repo.as('occ', o.parentId)?.id
    for (const c of d.repo.childOccs(id)) setParent(d, c.id, occs.includes(up ?? '') ? undefined : up)
    setParent(d, id, undefined)
    d.del(id)
  }
  dropUndrawn(d, cxns)
  if (lanes && modelId) { stackLanes(d, modelId); reparent(d, d.repo.occsIn(modelId).filter(o => !symbolOf(o.symbol).container).map(o => o.id)) }
  const unused = [...defs].filter(id => d.repo.has(id) && d.repo.occsOfDef(id).length === 0)
  if (a.definitions) { for (const id of unused) d.del(id); return [] }
  return unused
}

/** Drops an object into an existing connection: A → B becomes A → X → B. */
export function insertOnConnection(d: Draft, a: { cxoId: Id; symbol: string; name?: string; defId?: Id; occId?: Id }, ctx: Ctx): Id {
  const c = d.repo.need('cxo', a.cxoId), cxn = d.repo.need('cxn', c.cxnId)
  const s = d.repo.need('occ', c.srcOcc), t = d.repo.need('occ', c.dstOcc)
  const model = d.repo.need('model', c.modelId)
  const type = a.occId ? d.repo.need('obj', d.repo.need('occ', a.occId).defId).type : symbolOf(a.symbol).type
  const st = d.repo.need('obj', s.defId).type, tt = d.repo.need('obj', t.defId).type
  if (!allowedConnections(model.type, st, type).length || !allowedConnections(model.type, type, tt).length) throw new CommandError('This object cannot be inserted into the connection')
  const down = Math.abs(center(t).y - center(s).y) >= Math.abs(center(t).x - center(s).x)
  const sym = symbolOf(a.symbol)
  const size = a.occId ? d.repo.need('occ', a.occId) : sym
  const gap = 40
  const room = down ? t.y - (s.y + s.h) : t.x - (s.x + s.w)
  const need = (down ? size.h : size.w) + 2 * gap - room
  if (room >= 0 && need > 0) makeRoom(d, c.modelId, down ? 'y' : 'x', down ? s.y + s.h : s.x + s.w, need, s.id)
  const t2 = d.repo.need('occ', t.id)
  const x = down ? center(s).x : (s.x + s.w + t2.x) / 2, y = down ? (s.y + s.h + t2.y) / 2 : center(s).y
  const id = a.occId ?? placeObject(d, { modelId: c.modelId, symbol: a.symbol, x, y, ...(a.name !== undefined ? { name: a.name } : {}), ...(a.defId ? { defId: a.defId } : {}) }, ctx)
  if (a.occId) { const o = d.repo.need('occ', a.occId); moveOccurrences(d, { ids: [a.occId], dx: Math.round(x - center(o).x), dy: Math.round(y - center(o).y) }) }
  d.del(c.id); dropUndrawn(d, [cxn.id])
  const keep = type === 'rule' || st === 'rule' ? cxn.attrs : {}
  connect(d, { modelId: c.modelId, srcOcc: s.id, dstOcc: id, attrs: keep }); connect(d, { modelId: c.modelId, srcOcc: id, dstOcc: t.id })
  return id
}

/** Pushes everything beyond a line outwards to create space (or closes up with a negative amount). */
export function makeRoom(d: Draft, modelId: Id, axis: 'x' | 'y', from: number, amount: number, except?: Id): void {
  const occs = d.repo.occsIn(modelId)
  const size = axis === 'x' ? 'w' : 'h'
  for (const o of occs) {
    if (o.id === except) continue
    if (o[axis] >= from - 0.5) d.set(o.id, axis, o[axis] + amount)
    else if (symbolOf(o.symbol).container && o[axis] + o[size] > from) d.set(o.id, size, Math.max(MIN, o[size] + amount))
  }
  for (const s of d.repo.shapesIn(modelId)) if (s[axis] >= from) d.set(s.id, axis, s[axis] + amount)
  for (const c of d.repo.cxosIn(modelId)) if (c.points?.some(p => p[axis] >= from)) d.set(c.id, 'points', c.points.map(p => (p[axis] >= from ? { ...p, [axis]: p[axis] + amount } : p)))
}
const MIN = 80

/** Adds an object next to an existing one and connects the two, finding a free spot. */
export function appendObject(d: Draft, a: { fromOcc: Id; symbol: string; side?: Side; name?: string; defId?: Id; type?: string }, ctx: Ctx): { occId: Id; cxoId: Id } {
  const from = d.repo.need('occ', a.fromOcc)
  const model = d.repo.need('model', from.modelId)
  const mt = modelType(model.type)
  const sym = symbolOf(a.symbol)
  const ft = d.repo.need('obj', from.defId).type
  const backbone = mt.structural.includes(sym.type) && mt.structural.includes(ft)
  const side: Side = a.side ?? (backbone ? (mt.layout.dir === 'DOWN' ? 'S' : 'E') : satelliteSide(mt.layout.dir, sym.type))
  const gap = backbone ? 48 : 40
  const c = center(from)
  const place = (n: number): { x: number; y: number } => {
    // Try the natural spot first, then alternate to either side of it.
    const off = Math.ceil(n / 2) * (n % 2 ? 1 : -1)
    if (side === 'S' || side === 'N') return { x: c.x + off * (sym.w + 30), y: side === 'S' ? from.y + from.h + gap + sym.h / 2 : from.y - gap - sym.h / 2 }
    return { x: side === 'E' ? from.x + from.w + gap + sym.w / 2 : from.x - gap - sym.w / 2, y: c.y + off * (sym.h + 24) }
  }
  const taken = d.repo.occsIn(from.modelId).filter(o => !symbolOf(o.symbol).container)
  let spot = place(0)
  for (let n = 0; n < 24; n++) {
    const q = place(n)
    if (!taken.some(o => intersects({ x: o.x - 8, y: o.y - 8, w: o.w + 16, h: o.h + 16 }, { x: q.x - sym.w / 2, y: q.y - sym.h / 2, w: sym.w, h: sym.h }))) { spot = q; break }
  }
  const occId = placeObject(d, { modelId: from.modelId, symbol: a.symbol, ...spot, ...(a.name !== undefined ? { name: a.name } : {}), ...(a.defId ? { defId: a.defId } : {}) }, ctx)
  growContainers(d, occId)
  const cxoId = connect(d, { modelId: from.modelId, srcOcc: from.id, dstOcc: occId, ...(a.type ? { type: a.type } : {}) })
  return { occId, cxoId }
}
const satelliteSide = (dir: 'DOWN' | 'RIGHT', type: string): Side => {
  const org = ['orgUnit', 'role', 'position', 'person', 'group', 'orgUnitType'].includes(type)
  return dir === 'DOWN' ? (org ? 'E' : 'W') : org ? 'N' : 'S'
}

/** Enlarges surrounding lanes and pools so that a new symbol fits. */
export function growContainers(d: Draft, occId: Id): void {
  const o = d.repo.need('occ', occId)
  // The symbol may lie just outside its neighbour's lane; find lanes that nearly contain it.
  const pad = 24
  const lanes = d.repo.occsIn(o.modelId).filter(q => symbolOf(q.symbol).container && q.id !== occId)
  let grown = false
  for (const l of lanes) {
    if (l.symbol === 'bpmnSubprocessOpen') continue
    const row = symbolOf(l.symbol).container === 'row'
    const c = center(o)
    if (row && c.y > l.y && c.y < l.y + l.h && o.x + o.w + pad > l.x + l.w && o.x < l.x + l.w + 400) { d.set(l.id, 'w', o.x + o.w + pad - l.x); grown = true }
    if (!row && symbolOf(l.symbol).container === 'column' && c.x > l.x && c.x < l.x + l.w && o.y + o.h + pad > l.y + l.h && o.y < l.y + l.h + 400) {
      const h = o.y + o.h + pad - l.y
      for (const q of lanes) if (symbolOf(q.symbol).container === 'column') d.set(q.id, 'h', h)
      grown = true
    }
  }
  if (grown) { stackLanes(d, o.modelId); reparent(d, [occId]) }
}

/** Lets an occurrence show another definition of the same type. Its connections follow. */
export function showDefinition(d: Draft, a: { occId: Id; defId: Id }): void {
  const o = d.repo.need('occ', a.occId), before = d.repo.need('obj', o.defId), def = d.repo.need('obj', a.defId)
  if (o.defId === a.defId) return
  if (before.type !== def.type) throw new CommandError('Both objects must be of the same type')
  const parent = o.parentId, inside = d.repo.childOccs(o.id).map(q => q.id)
  for (const id of [o.id, ...inside]) setParent(d, id, undefined)
  const lines = [...d.repo.cxosFrom(o.id), ...d.repo.cxosTo(o.id)].map(c => ({ c, cxn: d.repo.need('cxn', c.cxnId) }))
  for (const { c, cxn } of lines) { d.del(c.id); dropUndrawn(d, [cxn.id]) }
  d.set(o.id, 'defId', a.defId)
  for (const { c, cxn } of lines) {
    const id = connect(d, { modelId: o.modelId, srcOcc: c.srcOcc, dstOcc: c.dstOcc, type: cxn.type, attrs: cxn.attrs })
    d.patch(id, { points: c.points, srcSide: c.srcSide, dstSide: c.dstSide, style: c.style, showType: c.showType, flow: c.flow })
  }
  setParent(d, o.id, parent)
  for (const id of inside) setParent(d, id, o.id)
  // A definition that was only just created and never named leaves nothing behind.
  if (!d.repo.occsOfDef(before.id).length && !nameOf(before) && !d.repo.cxnsFrom(before.id).length && !d.repo.cxnsTo(before.id).length) d.del(before.id)
}

/** Shows an occurrence with another symbol of the same object type, keeping its centre. */
export function changeSymbol(d: Draft, a: { occId: Id; symbol: string }): void {
  const o = d.repo.need('occ', a.occId)
  const def = d.repo.need('obj', o.defId)
  const next = symbolOf(a.symbol), cur = symbolOf(o.symbol)
  if (next.type !== def.type) throw new CommandError('This symbol belongs to another object type')
  const model = d.repo.need('model', o.modelId)
  if (!isSymbolAllowed(model.type, a.symbol)) throw new CommandError(`${next.name} is not allowed in a ${modelType(model.type).name}`)
  d.set(o.id, 'symbol', a.symbol)
  if (cur.w !== next.w || cur.h !== next.h) { const c = center(o); d.patch(o.id, { x: Math.round(c.x - next.w / 2), y: Math.round(c.y - next.h / 2), w: next.w, h: next.h }) }
  // A rule keeps one symbol for all of its occurrences: its logic is a property of the definition.
  if (def.type === 'rule') d.set(def.id, 'symbol', a.symbol)
}

export function setStyle(d: Draft, a: { ids: Id[]; style: Partial<Record<keyof Style, unknown>> }): void {
  for (const id of a.ids) {
    const e = d.repo.get(id)
    if (e?.kind !== 'occ' && e?.kind !== 'cxo' && e?.kind !== 'shape') continue
    for (const [k, v] of Object.entries(a.style)) if (JSON.stringify((e.style as Record<string, unknown> | undefined)?.[k]) !== JSON.stringify(v ?? undefined)) d.set(id, ['style', k], v ?? undefined)
  }
}

export function addShape(d: Draft, a: Omit<ShapeEntity, 'kind' | 'id' | 'z'> & { z?: number }): Id {
  d.repo.need('model', a.modelId)
  return d.add<ShapeEntity>({ ...a, kind: 'shape', id: newId(), z: a.z ?? (a.shape === 'rect' || a.shape === 'ellipse' ? -1 : 1) }).id
}

export function alignOccurrences(d: Draft, a: { ids: Id[]; mode: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spread-h' | 'spread-v' | 'same-size' }): void {
  const items = a.ids.map(id => d.repo.get(id)).filter((e): e is OccEntity | ShapeEntity => e?.kind === 'occ' || e?.kind === 'shape')
  if (items.length < 2) return
  const ref = items[0]!
  const to = new Map<Id, { x: number; y: number }>()
  if (a.mode === 'same-size') { for (const i of items.slice(1)) resizeOccurrence(d, { id: i.id, x: i.x + (i.w - ref.w) / 2, y: i.y + (i.h - ref.h) / 2, w: ref.w, h: ref.h }); return }
  if (a.mode === 'spread-h' || a.mode === 'spread-v') {
    const [p, s] = a.mode === 'spread-h' ? (['x', 'w'] as const) : (['y', 'h'] as const)
    const sorted = [...items].sort((m, n) => m[p] - n[p])
    const first = sorted[0]!, last = sorted[sorted.length - 1]!
    const free = last[p] + last[s] - first[p] - sorted.reduce((t, i) => t + i[s], 0)
    const gap = free / (sorted.length - 1)
    let at = first[p]
    for (const i of sorted) { to.set(i.id, { x: i.x, y: i.y, [p]: Math.round(at) }); at += i[s] + gap }
  } else for (const i of items.slice(1)) {
    const c = center(ref)
    const x = a.mode === 'left' ? ref.x : a.mode === 'right' ? ref.x + ref.w - i.w : a.mode === 'center' ? c.x - i.w / 2 : i.x
    const y = a.mode === 'top' ? ref.y : a.mode === 'bottom' ? ref.y + ref.h - i.h : a.mode === 'middle' ? c.y - i.h / 2 : i.y
    to.set(i.id, { x: Math.round(x), y: Math.round(y) })
  }
  for (const [id, q] of to) { const i = d.repo.get(id) as OccEntity; moveOccurrences(d, { ids: [id], dx: q.x - i.x, dy: q.y - i.y }) }
}

export function reorder(d: Draft, a: { ids: Id[]; to: 'front' | 'back' }): void {
  for (const id of a.ids) {
    const e = d.repo.get(id)
    if (e?.kind !== 'occ' && e?.kind !== 'shape') continue
    const peers = e.kind === 'occ' ? d.repo.occsIn(e.modelId) : d.repo.shapesIn(e.modelId)
    d.set(id, 'z', a.to === 'front' ? Math.max(...peers.map(p => p.z)) + 1 : Math.min(...peers.map(p => p.z)) - 1)
  }
}

// ---- assignments -------------------------------------------------------------------------------------------------

export function assignModel(d: Draft, a: { ownerId: Id; modelId: Id }): Id {
  const owner = d.repo.get(a.ownerId)
  if (owner?.kind !== 'obj' && owner?.kind !== 'cxn') throw new CommandError('Models can be assigned to objects and connections only')
  const m = d.repo.need('model', a.modelId)
  if (owner.kind === 'obj' && !assignableModelTypes(owner.type).includes(m.type) && m.type !== 'general' && m.type !== 'matrix')
    throw new CommandError(`A ${modelType(m.type).name} cannot be assigned to ${objectTypes.get(owner.type)?.name ?? 'this object'}`)
  const known = d.repo.assignmentsOf(a.ownerId).find(x => x.modelId === a.modelId)
  return known?.id ?? d.add<AssignEntity>({ kind: 'assign', id: newId(), ownerId: a.ownerId, modelId: a.modelId }).id
}

/** Creates a model that details an object, starts it with that object where useful, and assigns it. */
export function createAssignedModel(d: Draft, a: { ownerId: Id; type: string; name?: string; groupId?: Id }, ctx: Ctx): Id {
  const o = d.repo.need('obj', a.ownerId)
  const modelId = createModel(d, { type: a.type, name: a.name || nameOf(o, ctx.locale) || modelType(a.type).name, groupId: a.groupId ?? o.groupId }, ctx)
  assignModel(d, { ownerId: a.ownerId, modelId })
  const symbol = symbolFor(a.type, o.type, o.symbol)
  if (symbol && ['fad', 'functionTree', 'orgChart', 'applications', 'riskControl', 'productTree', 'capabilityMap', 'knowledgeMap', 'terms', 'kpiTree', 'objectives'].includes(a.type))
    placeObject(d, { modelId, symbol, defId: o.id, x: 400, y: 120 }, ctx)
  return modelId
}

// ---- stated relationships (matrix, forms) ------------------------------------------------------------------------

/** Records or removes a relationship without drawing it. */
export function setRelationship(d: Draft, a: { src: Id; dst: Id; type: string; on: boolean }): void {
  const known = d.repo.findCxn(a.src, a.dst, a.type)
  d.repo.need('obj', a.src); d.repo.need('obj', a.dst)
  if (a.on) {
    if (!known) d.add({ kind: 'cxn', id: newId(), type: a.type, src: a.src, dst: a.dst, attrs: {}, origin: 'stated' })
  } else if (known) d.del(known.id)
}

/** Definitions whose name equals `name`, ignoring case, accents and spacing. */
export function findByName(repo: Repo, type: string, name: string): ObjEntity[] {
  const n = normalize(name)
  if (!n) return []
  return repo.objsOfType(type).filter(o => {
    const v = o.attrs.name
    return isLocalized(v) ? Object.values(v).some(x => normalize(x) === n) : normalize(String(v ?? '')) === n
  })
}

export type { Entity }
