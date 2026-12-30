import { connectionType, modelType, symbolOf, templateFrom, type SymbolDef, type Swatch, type Template } from '../method/index.ts'
import { midpoint, pathOf, route, routeVia, type RouteEnd } from '../geometry/routing.ts'
import { outlineInset, shapeOf, type Shape } from '../geometry/shapes.ts'
import { textWidth, wrapText } from '../geometry/text.ts'
import type { Repo } from '../repo/repo.ts'
import type { Anchor, CxnEntity, CxoEntity, Id, ObjEntity, OccEntity, Point, Rect, ShapeEntity } from '../types.ts'
import { attributeTypes } from '../method/attributes.ts'
import { boundsOf, intersects, nameOf } from '../util.ts'
import { displayValue } from './display.ts'

export interface SceneText { lines: string[]; x: number; y: number; size: number; anchor: 'start' | 'middle' | 'end'; lineHeight: number }
export interface SceneNode {
  id: Id; occ: OccEntity; def: ObjEntity; sym: SymbolDef; rect: Rect; shape: Shape; swatch: Swatch; strokeWidth: number
  name: string; label: SceneText; labelAngle: number; placements: SceneText[]
  /** Number of models assigned to the definition. */
  assigned: number
  depth: number
}
export interface SceneEdge {
  id: Id; cxo: CxoEntity; cxn: CxnEntity; points: Point[]; d: string
  stroke: string; width: number; dash: 'solid' | 'dash' | 'dot'; start: string; end: string
  label?: { text: string; x: number; y: number }
  /** What the route depends on, so that it can be kept while nothing of it changes. */
  basis: { s: SceneNode; t: SceneNode; near: SceneNode[]; bends: Point[] | undefined; nth: number }
}
export interface Scene { modelId: Id; template: Template; locale: string; nodes: SceneNode[]; edges: SceneEdge[]; shapes: ShapeEntity[]; bounds: Rect | null }

export interface SceneOptions {
  locale?: string
  template?: string
  /** Temporary geometry while dragging or resizing. */
  override?: Map<Id, Rect>
  /** Temporary bend points while a connection is being edited. */
  bends?: Map<Id, Point[]>
  hidden?: Set<Id>
  /** Earlier scene of the same model. Parts that did not change are taken over, and keep their identity. */
  previous?: Scene
}

function labelOf(sym: SymbolDef, shape: Shape, rect: Rect, name: string, size: number, bold: boolean, align: 'left' | 'center' | 'right', angle: number): SceneText {
  const lh = Math.round(size * 1.28)
  if (sym.labelBelow) {
    const lines = wrapText(name, Math.max(108, rect.w + 40), size, 4, bold)
    return { lines, x: rect.w / 2, y: rect.h + lh * 0.95, size, anchor: 'middle', lineHeight: lh }
  }
  const b = shape.label
  const across = shape.verticalLabel || angle ? { w: b.h, h: b.w } : b
  const max = Math.max(1, Math.floor(across.h / lh))
  // Shrink a little before cutting the name off.
  let fs = size, lines = wrapText(name, across.w, fs, 99, bold), l = lh
  while (lines.length * l > across.h + 1 && fs > size - 3) { fs -= 0.5; l = Math.round(fs * 1.2); lines = wrapText(name, across.w, fs, 99, bold) }
  if (lines.length * l > across.h + 1) lines = wrapText(name, across.w, fs, Math.max(1, Math.floor((across.h + 1) / l) || max), bold)
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2
  const anchor = angle || shape.verticalLabel || align === 'center' ? 'middle' : align === 'left' ? 'start' : 'end'
  const x = anchor === 'middle' ? cx : align === 'left' ? b.x : b.x + b.w
  return { lines, x, y: cy - ((lines.length - 1) * l) / 2 + fs * 0.35, size: fs, anchor, lineHeight: l }
}

function placementsOf(occ: OccEntity, def: ObjEntity, sym: SymbolDef, rect: Rect, nameLines: number, locale: string): SceneText[] {
  if (!occ.placements?.length) return []
  const out: SceneText[] = []
  const at = new Map<Anchor, string[]>()
  for (const q of occ.placements) {
    const text = displayValue(q.attr, def.attrs[q.attr], locale)
    if (!text) continue
    const label = q.withName ? `${attributeTypes.get(q.attr)?.name ?? q.attr}: ${text}` : text
    at.set(q.at, [...(at.get(q.at) ?? []), label])
  }
  const size = 10.5, lh = 13
  for (const [a, texts] of at) {
    const lines = texts.flatMap(t => wrapText(t, Math.max(120, rect.w), size, 4))
    const below = sym.labelBelow ? nameLines * 15 + 4 : 0
    const base = { lines, size, lineHeight: lh }
    if (a === 'below') out.push({ ...base, x: rect.w / 2, y: rect.h + below + 12, anchor: 'middle' })
    else if (a === 'above') out.push({ ...base, x: rect.w / 2, y: -5 - (lines.length - 1) * lh, anchor: 'middle' })
    else if (a === 'right') out.push({ ...base, x: rect.w + 6, y: rect.h / 2 - ((lines.length - 1) * lh) / 2 + 4, anchor: 'start' })
    else if (a === 'left') out.push({ ...base, x: -6, y: rect.h / 2 - ((lines.length - 1) * lh) / 2 + 4, anchor: 'end' })
    else if (a === 'inside-top') out.push({ ...base, x: rect.w / 2, y: 11, anchor: 'middle' })
    else out.push({ ...base, x: rect.w / 2, y: rect.h - 5 - (lines.length - 1) * lh, anchor: 'middle' })
  }
  return out
}

export const rectOf = (o: Rect): Rect => ({ x: o.x, y: o.y, w: o.w, h: o.h })

export function depthOf(repo: Repo, occ: OccEntity): number {
  let d = 0
  for (let q = repo.as('occ', occ.parentId); q && d < 20; q = repo.as('occ', q.parentId)) d++
  return d
}

/** Text sits above the last stretch, where branches have already separated, or else halfway along. */
function labelPoint(points: Point[], text: string): Point {
  const a = points[points.length - 2], b = points[points.length - 1], w = textWidth(text, 10.5)
  if (points.length > 2 && a && b && Math.abs(a.y - b.y) < 0.5 && Math.abs(b.x - a.x) > w + 22) return { x: b.x - Math.sign(b.x - a.x) * (w / 2 + 14), y: b.y - 8 }
  const m = midpoint(points)
  return { x: m.p.x, y: m.p.y - (m.horizontal ? 8 : 0) }
}

/** A pool is wide: connections meet it opposite the other end instead of at its middle. */
function facing(n: SceneNode, other: SceneNode): Rect {
  if (n.occ.symbol !== 'bpmnPool' || other.occ.symbol === 'bpmnPool') return n.rect
  const x = Math.min(Math.max(other.rect.x + other.rect.w / 2, n.rect.x + 40), n.rect.x + n.rect.w - 8)
  return { x: x - 1, y: n.rect.y, w: 2, h: n.rect.h }
}

/** Where the assignment icon sits: the lower right corner, or the matching point on a round outline. */
export function assignmentAt(n: SceneNode): Point {
  const round = outlineInset(n.sym.shape) === 'ellipse'
  return round ? { x: n.rect.w * 0.854 - 7, y: n.rect.h * 0.854 - 7 } : { x: n.rect.w - 9, y: n.rect.h - 9 }
}

/** Everything needed to draw a model, independent of the drawing technology. */
export function buildScene(repo: Repo, modelId: Id, opts: SceneOptions = {}): Scene {
  const locale = opts.locale ?? 'en'
  const model = repo.need('model', modelId)
  const wanted = opts.template ?? model.template, template = templateFrom(wanted, repo.as('config', wanted))
  const isBpmn = modelType(model.type).family === 'bpmn'
  const nodes: SceneNode[] = []
  const byId = new Map<Id, SceneNode>()
  const last = opts.previous?.modelId === modelId && opts.previous.template === template && opts.previous.locale === locale ? opts.previous : undefined
  const lastNodes = new Map(last?.nodes.map(n => [n.id, n])), lastEdges = new Map(last?.edges.map(e => [e.id, e]))
  for (const occ of repo.occsIn(modelId)) {
    if (opts.hidden?.has(occ.id)) continue
    const def = repo.as('obj', occ.defId)
    if (!def) continue
    const sym = symbolOf(occ.symbol)
    const rect = opts.override?.get(occ.id) ?? rectOf(occ)
    const assigned = occ.hideAssignment ? 0 : repo.assignmentsOf(def.id).length, depth = depthOf(repo, occ)
    const old = lastNodes.get(occ.id)
    if (old && old.occ === occ && old.def === def && old.assigned === assigned && old.depth === depth && old.rect.x === rect.x && old.rect.y === rect.y && old.rect.w === rect.w && old.rect.h === rect.h) { nodes.push(old); byId.set(occ.id, old); continue }
    const shape = shapeOf(sym.shape, rect.w, rect.h, { icon: !!sym.icon, radius: template.radius })
    const base = template.colors[sym.color]
    const st = occ.style ?? {}
    const swatch: Swatch = { fill: st.fill ?? base.fill, stroke: st.stroke ?? base.stroke, text: st.color ?? base.text }
    const name = def.restricted ? 'No access' : nameOf(def, locale)
    const angle = occ.textAngle ?? 0
    const label = labelOf(sym, shape, rect, name, st.fontSize ?? template.fontSize, !!st.bold || !!sym.container, st.align ?? 'center', angle)
    const node: SceneNode = {
      id: occ.id, occ, def, sym, rect, shape, swatch, strokeWidth: st.strokeWidth ?? template.symbolWidth, name,
      label, labelAngle: shape.verticalLabel ? -90 : angle ? (angle === 90 ? 90 : -90) : 0,
      placements: placementsOf(occ, def, sym, rect, label.lines.length, locale),
      assigned, depth,
    }
    nodes.push(node); byId.set(occ.id, node)
  }
  nodes.sort((a, b) => a.depth - b.depth || a.occ.z - b.occ.z)

  const solid = nodes.filter(q => !q.sym.container)
  const edges: SceneEdge[] = []
  const pairs = new Map<string, number>()
  for (const cxo of repo.cxosIn(modelId)) {
    const s = byId.get(cxo.srcOcc), t = byId.get(cxo.dstOcc), cxn = repo.as('cxn', cxo.cxnId)
    if (!s || !t || !cxn) continue
    const type = connectionType(cxn.type)
    const src: RouteEnd = { rect: facing(s, t), outline: outlineInset(s.sym.shape), ...(cxo.srcSide ? { side: cxo.srcSide } : {}) }
    const dst: RouteEnd = { rect: facing(t, s), outline: outlineInset(t.sym.shape), ...(cxo.dstSide ? { side: cxo.dstSide } : {}) }
    const bends = opts.bends?.get(cxo.id) ?? cxo.points
    let near: SceneNode[] = [], nth = 0
    if (!bends?.length) {
      const area = boundsOf([s.rect, t.rect])!
      const zone = { x: area.x - 90, y: area.y - 90, w: area.w + 180, h: area.h + 180 }
      near = solid.filter(q => q !== s && q !== t && intersects(q.rect, zone) && q.occ.parentId !== s.id && q.occ.parentId !== t.id && s.occ.parentId !== q.id && t.occ.parentId !== q.id)
      const key = cxo.srcOcc < cxo.dstOcc ? cxo.srcOcc + cxo.dstOcc : cxo.dstOcc + cxo.srcOcc
      nth = pairs.get(key) ?? 0
      pairs.set(key, nth + 1)
    }
    const old = lastEdges.get(cxo.id), b = old?.basis
    if (old && b && old.cxo === cxo && old.cxn === cxn && b.s === s && b.t === t && b.bends === bends && b.nth === nth && b.near.length === near.length && b.near.every((q, i) => q === near[i])) { edges.push(old); continue }
    let points: Point[]
    if (bends?.length) points = routeVia(src, dst, bends).points
    else {
      points = route(src, dst, near.map(q => q.rect)).points
      // Separate several relationships between the same two symbols.
      if (nth > 0 && points.length === 2) {
        const off = (nth % 2 ? 1 : -1) * Math.ceil(nth / 2) * 11
        const vertical = Math.abs(points[0]!.x - points[1]!.x) < 0.5
        points = points.map(q => (vertical ? { x: q.x + off, y: q.y } : { x: q.x, y: q.y + off }))
      }
    }
    const texts: string[] = []
    if (cxo.showType) texts.push(type.name)
    const prob = cxn.attrs.probability
    if (prob !== undefined) texts.push(displayValue('probability', prob, locale))
    if (cxn.attrs.cardinality !== undefined) texts.push(displayValue('cardinality', cxn.attrs.cardinality))
    if (isBpmn && cxn.attrs.condition !== undefined) texts.push(displayValue('condition', cxn.attrs.condition, locale))
    const mid = texts.length ? labelPoint(points, texts.join(' · ')) : { x: 0, y: 0 }
    edges.push({
      id: cxo.id, cxo, cxn, points, d: pathOf(points),
      stroke: cxo.style?.stroke ?? template.line, width: cxo.style?.strokeWidth ?? template.lineWidth, dash: cxo.style?.dash ?? type.dash ?? 'solid',
      start: cxo.flow === 'default' ? 'default' : cxo.flow === 'conditional' ? 'conditional' : type.start ?? 'none', end: type.end ?? 'none',
      ...(texts.length ? { label: { text: texts.join(' · '), ...mid } } : {}), basis: { s, t, near, bends, nth },
    })
  }
  const shapes = repo.shapesIn(modelId).map(x => (opts.override?.has(x.id) ? { ...x, ...opts.override.get(x.id)! } : x)).sort((a, b) => a.z - b.z)
  const extents: Rect[] = [...nodes.map(q => {
    const extra = q.sym.labelBelow ? q.label.lines.length * q.label.lineHeight + 4 : 0
    const lw = q.sym.labelBelow ? Math.max(0, 54 - q.rect.w / 2) : 0
    return { x: q.rect.x - lw, y: q.rect.y, w: q.rect.w + 2 * lw, h: q.rect.h + extra }
  }), ...shapes, ...edges.flatMap(e => e.points.map(q => ({ x: q.x, y: q.y, w: 0, h: 0 })))]
  return { modelId, template, locale, nodes, edges, shapes, bounds: boundsOf(extents) }
}
