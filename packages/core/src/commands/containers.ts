import { containmentRule, isSymbolAllowed, symbolOf } from '../method/index.ts'
import { BOX_HEADER, LANE_HEADER } from '../geometry/shapes.ts'
import type { Repo } from '../repo/repo.ts'
import { newId } from '../ids.ts'
import type { Id, OccEntity, Point, Rect } from '../types.ts'
import { center } from '../util.ts'
import type { Draft } from './draft.ts'

export const MIN_LANE = 90
const isContainer = (o: OccEntity) => !!symbolOf(o.symbol).container
const isLane = (o: OccEntity) => { const c = symbolOf(o.symbol).container; return (c === 'row' || c === 'column') && o.symbol !== 'bpmnPool' }

/** All occurrences inside `id`, at any depth. */
export function descendants(repo: Repo, id: Id): OccEntity[] {
  const out: OccEntity[] = []
  const walk = (q: Id) => { for (const c of repo.childOccs(q)) { out.push(c); walk(c.id) } }
  walk(id)
  return out
}

/** Area of a container in which contents live. */
export function contentRect(o: OccEntity): Rect {
  const c = symbolOf(o.symbol).container
  if (c === 'row') return { x: o.x + LANE_HEADER, y: o.y, w: o.w - LANE_HEADER, h: o.h }
  if (c === 'column') return { x: o.x, y: o.y + LANE_HEADER, w: o.w, h: o.h - LANE_HEADER }
  return { x: o.x, y: o.y + BOX_HEADER, w: o.w, h: o.h - BOX_HEADER }
}

const ACTIVITY = new Set(['roundRect', 'taskThick', 'taskPlus', 'box'])
/** Activity on whose border an intermediate event sits, if any. */
export function boundaryHost(repo: Repo, o: OccEntity): OccEntity | undefined {
  if (!o.symbol.startsWith('bpmnCatch') && o.symbol !== 'bpmnIntermediate') return undefined
  const c = center(o)
  return repo.occsIn(o.modelId).find(q => q.id !== o.id && q.symbol.startsWith('bpmn') && symbolOf(q.symbol).type === 'function' && ACTIVITY.has(symbolOf(q.symbol).shape) &&
    c.x >= q.x - 10 && c.x <= q.x + q.w + 10 && c.y >= q.y - 10 && c.y <= q.y + q.h + 10 &&
    (Math.abs(c.x - q.x) <= 14 || Math.abs(c.x - q.x - q.w) <= 14 || Math.abs(c.y - q.y) <= 14 || Math.abs(c.y - q.y - q.h) <= 14))
}

/** Innermost container that should own an occurrence at its current position. */
export function findParent(repo: Repo, o: OccEntity): OccEntity | undefined {
  const host = boundaryHost(repo, o)
  if (host) return host
  const c = center(o)
  const own = new Set(descendants(repo, o.id).map(q => q.id))
  let best: OccEntity | undefined
  for (const q of repo.occsIn(o.modelId)) {
    if (q.id === o.id || !isContainer(q) || own.has(q.id)) continue
    if (isContainer(o) && q.w * q.h <= o.w * o.h) continue
    if (isLane(o) && q.symbol !== 'bpmnPool' && !(isLane(q) && q.parentId)) continue
    if (c.x < q.x || c.x > q.x + q.w || c.y < q.y || c.y > q.y + q.h) continue
    if (!best || q.w * q.h < best.w * best.h) best = q
  }
  return best
}

/** Creates or removes the relationship implied by containment. */
function setImplicit(d: Draft, container: OccEntity | undefined, child: OccEntity, on: boolean): void {
  if (!container) return
  const a = d.repo.as('obj', container.defId), b = d.repo.as('obj', child.defId)
  if (!a || !b || a.id === b.id) return
  const rule = containmentRule(a.type, b.type)
  if (!rule) return
  const [src, dst] = rule.into ? [b.id, a.id] : [a.id, b.id]
  const cxn = d.repo.findCxn(src, dst, rule.type)
  if (on) { if (!cxn) d.add({ kind: 'cxn', id: newId(), type: rule.type, src, dst, attrs: {}, origin: 'container' }); return }
  if (cxn?.origin !== 'container' || d.repo.cxosOfCxn(cxn.id).length) return
  const elsewhere = d.repo.occsOfDef(b.id).some(o => o.id !== child.id && lineage(d.repo, o).some(q => q.defId === a.id))
  if (!elsewhere) d.del(cxn.id)
}
/** Containers around an occurrence, innermost first. */
export function lineage(repo: Repo, o: OccEntity): OccEntity[] {
  const out: OccEntity[] = []
  for (let q = repo.as('occ', o.parentId); q && out.length < 20; q = repo.as('occ', q.parentId)) out.push(q)
  return out
}

/** Moves an occurrence into a container (or out, when undefined) and maintains implied relationships. */
export function setParent(d: Draft, occId: Id, parentId: Id | undefined): void {
  const o = d.repo.need('occ', occId)
  if (o.parentId === parentId) return
  const before = lineage(d.repo, o)
  d.set(occId, 'parentId', parentId)
  const after = lineage(d.repo, d.repo.need('occ', occId))
  const moved = d.repo.need('occ', occId)
  for (const c of before) if (!after.includes(c)) setImplicit(d, c, moved, false)
  for (const c of after) if (!before.includes(c)) setImplicit(d, c, moved, true)
}

/** Records the relationships that follow from the containers of a model, for content that was not placed step by step. */
export function implyRelationships(d: Draft, modelId: Id): void {
  for (const o of d.repo.occsIn(modelId)) for (const c of lineage(d.repo, o)) setImplicit(d, c, o, true)
}

/** Re-evaluates which container each occurrence belongs to after it was placed or moved. */
export function reparent(d: Draft, ids: Iterable<Id>): void {
  for (const id of ids) {
    const o = d.repo.as('occ', id)
    if (o) setParent(d, id, findParent(d.repo, o)?.id)
  }
}

/** Shifts occurrences with everything inside them, and the bends of connections that lie entirely within. */
export function shift(d: Draft, ids: Iterable<Id>, dx: number, dy: number): Set<Id> {
  const all = new Set<Id>()
  for (const id of ids) { if (!d.repo.as('occ', id)) continue; all.add(id); for (const c of descendants(d.repo, id)) all.add(c.id) }
  if (!dx && !dy) return all
  for (const id of all) { const o = d.repo.need('occ', id); if (dx) d.set(id, 'x', o.x + dx); if (dy) d.set(id, 'y', o.y + dy) }
  const seen = new Set<Id>()
  for (const id of all) for (const c of [...d.repo.cxosFrom(id), ...d.repo.cxosTo(id)]) {
    if (seen.has(c.id) || !c.points?.length) continue
    seen.add(c.id)
    const s = all.has(c.srcOcc), t = all.has(c.dstOcc)
    if (s && t) d.set(c.id, 'points', c.points.map(p => ({ x: p.x + dx, y: p.y + dy })))
    else {
      const pts = stretch(c.points, s, dx, dy, d.repo.need('occ', s ? c.srcOcc : c.dstOcc))
      // Without its bends the connection is routed afresh, sides included.
      if (pts) d.set(c.id, 'points', pts); else d.patch(c.id, { points: undefined, srcSide: undefined, dstSide: undefined })
    }
  }
  return all
}

/** Keeps a manual route orthogonal when only one of its ends moves. */
function stretch(points: Point[], atStart: boolean, dx: number, dy: number, moved: Rect): Point[] | undefined {
  const pts = points.map(p => ({ ...p }))
  const i = atStart ? 0 : pts.length - 1
  const p = pts[i]!
  const before = { x: moved.x - dx, y: moved.y - dy, w: moved.w, h: moved.h }
  const leavesVertically = p.x >= before.x && p.x <= before.x + before.w
  if (leavesVertically) p.x += dx; else p.y += dy
  if (pts.length === 1) return pts
  const q = pts[atStart ? 1 : pts.length - 2]!
  // Moving the first bend must not break the next segment.
  if (Math.abs(p.x - q.x) > 0.5 && Math.abs(p.y - q.y) > 0.5) return undefined
  return pts
}

/** Lines lanes up without gaps, equalises their length, and fits the surrounding pool. */
export function stackLanes(d: Draft, modelId: Id): void {
  const occs = d.repo.occsIn(modelId)
  const groups = new Map<string, OccEntity[]>()
  for (const o of occs) {
    if (!isLane(o)) continue
    const parent = d.repo.as('occ', o.parentId)
    if (parent && !isContainer(parent)) continue
    const key = `${o.parentId ?? ''}|${symbolOf(o.symbol).container}`
    groups.set(key, [...(groups.get(key) ?? []), o])
  }
  // Innermost pools first, so that outer sizes follow inner ones.
  for (const [key, lanes] of [...groups].sort((a, b) => b[0].length - a[0].length)) {
    const column = key.endsWith('|column')
    const pool = d.repo.as('occ', key.split('|')[0] || undefined)
    const free = !pool && !column
    if (free && lanes.length === 1) continue
    const sorted = lanes.sort((a, b) => (column ? a.x + a.w / 2 - (b.x + b.w / 2) : a.y + a.h / 2 - (b.y + b.h / 2)))
    const area = pool ? contentRect(pool) : undefined
    let x = area ? area.x : Math.min(...lanes.map(l => l.x)), y = area ? area.y : Math.min(...lanes.map(l => l.y))
    const long = column ? (area?.h ?? Math.max(...lanes.map(l => l.h))) : (area?.w ?? Math.max(...lanes.map(l => l.w)))
    for (const l of sorted) {
      shift(d, [l.id], x - l.x, y - l.y)
      if (column) { d.patch(l.id, { w: Math.max(MIN_LANE, l.w), h: long }); x += Math.max(MIN_LANE, l.w) }
      else { d.patch(l.id, { h: Math.max(MIN_LANE, l.h), w: long }); y += Math.max(MIN_LANE, l.h) }
    }
    if (pool) {
      if (column) d.patch(pool.id, { w: x - pool.x }); else d.patch(pool.id, { h: y - pool.y })
    }
  }
}

/** Lane symbol to use for an object type in a model type. */
export const laneSymbolFor = (modelType: string, objType: string): string | undefined =>
  ['bpmnOrgLane', 'bpmnRoleLane', 'bpmnSystemLane', 'bpmnLane', 'orgLane', 'roleLane', 'systemLane', 'stage', 'perspective']
    .find(s => symbolOf(s).type === objType && isSymbolAllowed(modelType, s))
