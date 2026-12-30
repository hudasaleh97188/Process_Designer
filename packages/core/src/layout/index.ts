import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js'
import { BOX_HEADER, LANE_HEADER } from '../geometry/shapes.ts'
import { textWidth } from '../geometry/text.ts'
import { DATA_TYPES, modelType, ORG_TYPES, symbolOf } from '../method/index.ts'
import { reparent } from '../commands/containers.ts'
import type { Draft } from '../commands/draft.ts'
import type { Repo } from '../repo/repo.ts'
import type { CxoEntity, Id, OccEntity, Point, Rect } from '../types.ts'
import { boundsOf } from '../util.ts'
import { layoutTree, type EdgeRoute, type Size, type TreeEdge } from './tree.ts'

type Dir = 'DOWN' | 'RIGHT'
export interface LayoutOptions { ids?: Iterable<Id>; dir?: Dir }
export interface LayoutResult { boxes: Map<Id, Rect>; routes: Map<Id, EdgeRoute> }

/** Relationship types in which the source hangs below the target in a tree. */
const CHILD_IS_SOURCE = new Set([
  'occupies', 'performsRole', 'belongsTo', 'managerOf', 'subObjective', 'criticalFor', 'contributesToObjective', 'measures', 'ownsObjective',
  'realizes', 'enables', 'inDomain', 'hasKnowledge', 'responsibleForSystem', 'uses', 'occursAt', 'influences', 'locatedAt', 'termPart', 'termSpecial', 'subtypeOf',
])
const isLane = (o: OccEntity) => { const c = symbolOf(o.symbol).container; return !!c && c !== 'box' && o.symbol !== 'bpmnPool' }

/** An object with its satellites, laid out as one unit. */
interface Block extends Size { id: Id; /** Centre of the main object inside the block. */ cx: number; cy: number; parts: Map<Id, Point> }
interface Placed extends Size { at: Map<Id, Rect>; routes: Map<Id, EdgeRoute> }

const elk = new ELK()

class Layouter {
  private repo: Repo
  private dir: Dir
  private kind: string
  private structural: Set<string>
  private family: string
  private occs = new Map<Id, OccEntity>()
  private cxos: CxoEntity[]
  private size = new Map<Id, Size>()

  constructor(repo: Repo, modelId: Id, opts: LayoutOptions) {
    const mt = modelType(repo.need('model', modelId).type)
    this.repo = repo
    this.kind = mt.layout.kind; this.family = mt.family
    this.dir = opts.dir ?? mt.layout.dir
    this.structural = new Set(mt.structural)
    const ids = opts.ids ? new Set(opts.ids) : undefined
    for (const o of repo.occsIn(modelId)) if (!ids || (ids.has(o.id) && !symbolOf(o.symbol).container)) this.occs.set(o.id, ids ? { ...o, parentId: undefined } as unknown as OccEntity : o)
    for (const o of this.occs.values()) this.size.set(o.id, { w: o.w, h: o.h })
    this.cxos = repo.cxosIn(modelId).filter(c => this.occs.has(c.srcOcc) && this.occs.has(c.dstOcc))
  }

  private typeOf(id: Id): string { return this.repo.as('obj', this.occs.get(id)!.defId)?.type ?? 'generic' }
  private cxnType(c: CxoEntity): string { return this.repo.as('cxn', c.cxnId)?.type ?? '' }
  private children(id: Id | undefined): OccEntity[] {
    return [...this.occs.values()].filter(o => o.parentId === id || (id === undefined && !!o.parentId && !this.occs.has(o.parentId)))
  }

  /** Ancestor-or-self of `id` that is one of `scope`; boundary events resolve to their activity. */
  private lift(id: Id, scope: ReadonlySet<Id>): Id | undefined {
    for (let o = this.occs.get(id), n = 0; o && n < 20; o = o.parentId ? this.occs.get(o.parentId) : undefined, n++) if (scope.has(o.id)) return o.id
    return undefined
  }
  private edgesWithin(scope: ReadonlySet<Id>): { c: CxoEntity; s: Id; t: Id; direct: boolean }[] {
    const out = []
    for (const c of this.cxos) {
      const s = this.lift(c.srcOcc, scope), t = this.lift(c.dstOcc, scope)
      if (s && t && s !== t) out.push({ c, s, t, direct: s === c.srcOcc && t === c.dstOcc })
    }
    return out
  }

  // ---- satellites ------------------------------------------------------------------------------------------------

  private side(sat: Id, main: Id): 'N' | 'S' | 'E' | 'W' {
    const type = this.typeOf(sat)
    const org = (ORG_TYPES as readonly string[]).includes(type)
    if (this.family === 'fad') {
      if (org) return 'N'
      const output = this.cxos.some(c => c.srcOcc === main && c.dstOcc === sat)
      if ((DATA_TYPES as readonly string[]).includes(type) || type === 'product' || type === 'event') return output ? 'E' : 'W'
      return ['risk', 'control', 'policy', 'regulation', 'businessRule'].includes(type) ? 'W' : ['kpi', 'objective'].includes(type) ? 'E' : 'S'
    }
    return this.dir === 'DOWN' ? (org ? 'E' : 'W') : org ? 'N' : 'S'
  }

  /** Splits objects into the backbone and the satellites that travel with it. */
  private blocks(ids: Id[]): Map<Id, Block> {
    const scope = new Set(ids)
    let main = ids.filter(id => this.structural.has(this.typeOf(id)) || symbolOf(this.occs.get(id)!.symbol).container)
    if (!main.length) main = ids
    const mains = new Set(main)
    const owner = new Map<Id, Id>(), chain = new Map<Id, Id[]>()
    const rest = ids.filter(id => !mains.has(id))
    const neighbours = (id: Id) => this.cxos.flatMap(c => (c.srcOcc === id ? [c.dstOcc] : c.dstOcc === id ? [c.srcOcc] : [])).filter(x => scope.has(x))
    for (const id of rest) { const m = neighbours(id).find(x => mains.has(x)); if (m) owner.set(id, m) }
    for (const id of rest) {
      if (owner.has(id)) continue
      const via = neighbours(id).find(x => owner.has(x) && mains.has(owner.get(x)!))
      if (via) chain.set(via, [...(chain.get(via) ?? []), id])
    }
    const chained = new Set([...chain.values()].flat())
    const out = new Map<Id, Block>()
    for (const id of [...main, ...rest.filter(x => !owner.has(x) && !chained.has(x))]) {
      const sides = { N: [] as Id[], S: [] as Id[], E: [] as Id[], W: [] as Id[] }
      for (const [sat, m] of owner) if (m === id) sides[this.side(sat, id)].push(sat)
      out.set(id, this.block(id, sides, chain))
    }
    return out
  }

  private block(id: Id, sides: Record<'N' | 'S' | 'E' | 'W', Id[]>, chain: Map<Id, Id[]>): Block {
    const s = this.size.get(id)!
    const parts = new Map<Id, Point>([[id, { x: 0, y: 0 }]])
    const GAP = 34, STEP = 14
    const rects: Rect[] = [{ x: 0, y: 0, ...s }]
    const below = this.belowLabel(id)
    if (below) rects.push({ x: s.w / 2 - 54, y: 0, w: 108, h: s.h + below })
    for (const e of ['E', 'W'] as const) {
      const rows = sides[e].map(q => { const kids = chain.get(q) ?? []; const z = this.size.get(q)!; return { q, z, kids, h: Math.max(z.h, kids.reduce((t, k) => t + this.size.get(k)!.h + STEP, -STEP)) } })
      let y = s.h / 2 - (rows.reduce((t, r) => t + r.h, 0) + STEP * (rows.length - 1)) / 2
      for (const r of rows) {
        const x = e === 'E' ? s.w + GAP : -GAP - r.z.w
        put(r.q, x, y + (r.h - r.z.h) / 2, r.z)
        let ky = y
        for (const k of r.kids) { const z = this.size.get(k)!; put(k, e === 'E' ? x + r.z.w + GAP : x - GAP - z.w, ky, z); ky += z.h + STEP }
        y += r.h + STEP
      }
    }
    // Rows above and below keep clear of the columns at the sides.
    const reach = Math.max(0, ...rects.map(r => Math.max(-r.y, r.y + r.h - s.h)))
    for (const e of ['N', 'S'] as const) {
      const GAP_Y = Math.max(GAP, reach + STEP - (e === 'S' ? below : 0))
      const cols = sides[e].map(q => ({ q, z: this.size.get(q)!, kids: chain.get(q) ?? [] }))
      let x = s.w / 2 - (cols.reduce((t, c) => t + c.z.w, 0) + 20 * (cols.length - 1)) / 2
      for (const c of cols) {
        let y = e === 'S' ? s.h + below + GAP_Y : -GAP_Y - c.z.h
        put(c.q, x, y, c.z)
        for (const k of c.kids) { const z = this.size.get(k)!; y = e === 'S' ? y + c.z.h + STEP : y - STEP - z.h; put(k, x, y, z) }
        x += c.z.w + 20
      }
    }
    function put(q: Id, x: number, y: number, z: Size) { parts.set(q, { x, y }); rects.push({ x, y, ...z }) }
    const b = boundsOf(rects)!
    for (const p of parts.values()) { p.x -= b.x; p.y -= b.y }
    return { id, w: b.w, h: b.h, cx: s.w / 2 - b.x, cy: s.h / 2 - b.y, parts }
  }
  /** Space for a name drawn under the symbol. */
  private belowLabel(id: Id): number { return symbolOf(this.occs.get(id)!.symbol).labelBelow ? 30 : 0 }

  // ---- arrangements ----------------------------------------------------------------------------------------------

  private async layered(ids: Id[], dir: Dir, everything = false): Promise<Placed> {
    const blocks = everything ? new Map(ids.map(id => [id, this.block(id, { N: [], S: [], E: [], W: [] }, new Map())])) : this.blocks(ids)
    const scope = new Set(blocks.keys())
    const edges = this.edgesWithin(scope)
    const order = this.flowOrder([...scope], edges)
    const between = dir === 'RIGHT' ? Math.max(44, ...edges.map(e => this.labelWidth(e.c))) : 44
    const [out, inn] = dir === 'DOWN' ? (['SOUTH', 'NORTH'] as const) : (['EAST', 'WEST'] as const)
    const graph: ElkNode = {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered', 'elk.direction': dir, 'elk.edgeRouting': 'ORTHOGONAL',
        'elk.spacing.nodeNode': '36', 'elk.layered.spacing.nodeNodeBetweenLayers': String(Math.round(between)), 'elk.spacing.edgeNode': '22', 'elk.layered.spacing.edgeNodeBetweenLayers': '18', 'elk.spacing.edgeEdge': '14', 'elk.spacing.componentComponent': '60',
        'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF', 'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
        'elk.layered.cycleBreaking.strategy': 'DEPTH_FIRST', 'elk.layered.considerModelOrder.strategy': 'PREFER_EDGES', 'elk.padding': '[left=0,top=0,right=0,bottom=0]',
      },
      children: order.map(id => {
        const b = blocks.get(id)!
        const port = (side: string) => ({ id: `${id}:${side}`, width: 0, height: 0, x: side === 'EAST' ? b.w : side === 'WEST' ? 0 : b.cx, y: side === 'SOUTH' ? b.h : side === 'NORTH' ? 0 : b.cy, layoutOptions: { 'elk.port.side': side } })
        return { id, width: b.w, height: b.h, ports: [port(out), port(inn)], layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } }
      }),
      edges: edges.map(e => ({ id: e.c.id, sources: [`${e.s}:${out}`], targets: [`${e.t}:${inn}`] })),
    }
    const r = await elk.layout(graph)
    const at = new Map<Id, Rect>(), routes = new Map<Id, EdgeRoute>()
    for (const n of r.children ?? []) this.unpack(blocks.get(n.id)!, n.x!, n.y!, at)
    const direct = new Map(edges.map(e => [e.c.id, e.direct]))
    for (const e of r.edges ?? []) {
      const pts = e.sections?.[0]?.bendPoints?.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }))
      if (pts?.length && direct.get(e.id)) routes.set(e.id, { points: pts, ...(dir === 'DOWN' ? { srcSide: 'S', dstSide: 'N' } as const : { srcSide: 'E', dstSide: 'W' } as const) })
    }
    return { at, routes, w: r.width ?? 0, h: r.height ?? 0 }
  }

  /** Width of the text on a connection, so that short stretches still have room for it. */
  private labelWidth(c: CxoEntity): number {
    const a = this.repo.as('cxn', c.cxnId)?.attrs ?? {}
    const text = [a.probability !== undefined ? `${a.probability} %` : '', this.family === 'bpmn' && a.condition ? String(a.condition) : ''].filter(Boolean).join(' · ')
    return text ? textWidth(text, 10.5) + 34 : 0
  }

  private unpack(b: Block, x: number, y: number, at: Map<Id, Rect>): void {
    for (const [id, p] of b.parts) at.set(id, { x: Math.round(x + p.x), y: Math.round(y + p.y), ...this.size.get(id)! })
  }

  /** Objects in reading order, starting from those nothing leads to. */
  private flowOrder(ids: Id[], edges: { s: Id; t: Id }[]): Id[] {
    const next = new Map<Id, Id[]>(), indeg = new Map<Id, number>()
    for (const e of edges) { next.set(e.s, [...(next.get(e.s) ?? []), e.t]); indeg.set(e.t, (indeg.get(e.t) ?? 0) + 1) }
    const byPos = [...ids].sort((a, b) => { const p = this.occs.get(a)!, q = this.occs.get(b)!; return this.dir === 'DOWN' ? p.y - q.y || p.x - q.x : p.x - q.x || p.y - q.y })
    const seen = new Set<Id>(), out: Id[] = []
    const visit = (root: Id) => { const st = [root]; while (st.length) { const x = st.pop()!; if (seen.has(x)) continue; seen.add(x); out.push(x); st.push(...(next.get(x) ?? []).filter(y => !seen.has(y)).reverse()) } }
    for (const id of byPos) if (!indeg.get(id)) visit(id)
    for (const id of byPos) visit(id)
    return out
  }

  private layersOf(ids: Id[], edges: { s: Id; t: Id }[]): Map<Id, number> {
    const next = new Map<Id, Id[]>()
    for (const e of edges) next.set(e.s, [...(next.get(e.s) ?? []), e.t])
    const order = this.flowOrder(ids, edges)
    // Drop edges that close a cycle, found by depth-first search from the start of the process.
    const state = new Map<Id, 1 | 2>(), post: Id[] = [], back = new Set<string>()
    for (const root of order) {
      if (state.has(root)) continue
      const st: [Id, number][] = [[root, 0]]
      state.set(root, 1)
      while (st.length) {
        const top = st[st.length - 1]!
        const n = (next.get(top[0]) ?? [])[top[1]++]
        if (n === undefined) { state.set(top[0], 2); post.push(top[0]); st.pop(); continue }
        if (state.get(n) === 1) back.add(`${top[0]}>${n}`)
        else if (!state.has(n)) { state.set(n, 1); st.push([n, 0]) }
      }
    }
    const layer = new Map<Id, number>(ids.map(id => [id, 0]))
    for (const id of post.reverse()) for (const n of next.get(id) ?? []) if (!back.has(`${id}>${n}`)) layer.set(n, Math.max(layer.get(n)!, layer.get(id)! + 1))
    // Pull late starters next to what they lead to.
    const hasPred = new Set(edges.map(e => e.t))
    for (const id of ids) if (!hasPred.has(id) && next.get(id)?.length) layer.set(id, Math.max(0, Math.min(...next.get(id)!.map(n => layer.get(n)!)) - 1))
    return layer
  }

  /** Lanes side by side; the flow axis is shared, so that work done at the same step lines up across lanes. */
  private async lanes(lanes: OccEntity[], horizontal: boolean): Promise<Placed> {
    const laneOf = new Map<Id, Id>()
    const ids: Id[] = []
    for (const l of lanes) for (const o of this.children(l.id)) { await this.prepare(o); laneOf.set(o.id, l.id); ids.push(o.id) }
    const all = this.blocks(ids)
    // A satellite whose owner lives in another lane still belongs to that owner's block; its lane follows.
    const nodes = [...all.keys()]
    const edges = this.edgesWithin(new Set(nodes))
    const layer = this.layersOf(nodes, edges)
    const order = this.flowOrder(nodes, edges).sort((a, b) => layer.get(a)! - layer.get(b)!)
    const flowSize = (b: Block) => (horizontal ? b.w : b.h), crossSize = (b: Block) => (horizontal ? b.h : b.w)
    const flowAt = (b: Block) => (horizontal ? b.cx : b.cy), crossAt = (b: Block) => (horizontal ? b.cy : b.cx)

    const track = new Map<Id, number>(), used = new Map<string, Set<number>>()
    for (const id of order) {
      const lane = laneOf.get(id)!
      const preds = edges.filter(e => e.t === id && laneOf.get(e.s) === lane && track.has(e.s))
      const siblings = preds.length === 1 ? edges.filter(e => e.s === preds[0]!.s && laneOf.get(e.t) === lane && layer.get(e.t) === layer.get(id)).map(e => e.t) : []
      let want = preds.length ? preds.reduce((t, e) => t + track.get(e.s)!, 0) / preds.length : 0
      if (siblings.length > 1) want += siblings.indexOf(id) - (siblings.length - 1) / 2
      const taken = used.get(`${lane}|${layer.get(id)}`) ?? new Set()
      let best = Math.round(want)
      for (let n = 0; taken.has(best); n++) best = Math.round(want) + (n % 2 ? -1 : 1) * (Math.floor(n / 2) + 1)
      taken.add(best); used.set(`${lane}|${layer.get(id)}`, taken); track.set(id, best)
    }
    const max = Math.max(0, ...layer.values())
    const line: number[] = []
    let pos = 36
    for (let l = 0; l <= max; l++) {
      const bs = order.filter(id => layer.get(id) === l).map(id => all.get(id)!)
      const before = Math.max(20, ...bs.map(flowAt)), after = Math.max(20, ...bs.map(b => flowSize(b) - flowAt(b)))
      const labels = horizontal ? edges.filter(e => layer.get(e.s) === l).map(e => this.labelWidth(e.c)) : []
      line.push(pos + before); pos += before + after + Math.round(Math.max(52, ...labels))
    }
    const length = Math.max(pos - 16, horizontal ? 480 : 320)
    const at = new Map<Id, Rect>()
    let cross = 0
    for (const l of lanes) {
      const own = order.filter(id => laneOf.get(id) === l.id)
      const tracks = [...new Set(own.map(id => track.get(id)!))].sort((a, b) => a - b)
      const start = cross
      let c = cross + 24
      for (const t of tracks) {
        const bs = own.filter(id => track.get(id) === t).map(id => all.get(id)!)
        const before = Math.max(...bs.map(crossAt)), after = Math.max(...bs.map(b => crossSize(b) - crossAt(b)))
        for (const b of bs) { const f = line[layer.get(b.id)!]! - flowAt(b), q = c + before - crossAt(b); if (horizontal) this.unpack(b, LANE_HEADER + f, q, at); else this.unpack(b, q, LANE_HEADER + f, at) }
        c += before + after + 24
      }
      const size = Math.max(tracks.length ? c - start : 0, horizontal ? 110 : 200)
      // Centre the contents when the lane is larger than they need.
      const slack = Math.round((size - (c - start)) / 2)
      if (slack > 0) for (const b of own.map(id => all.get(id)!)) for (const p of b.parts.keys()) { const r = at.get(p)!; if (horizontal) r.y += slack; else r.x += slack }
      at.set(l.id, horizontal ? { x: 0, y: start, w: LANE_HEADER + length, h: size } : { x: start, y: 0, w: size, h: LANE_HEADER + length })
      cross += size
    }
    return { at, routes: new Map(), w: horizontal ? LANE_HEADER + length : cross, h: horizontal ? cross : LANE_HEADER + length }
  }

  private tree(ids: Id[]): Placed {
    const scope = new Set(ids)
    const edges: TreeEdge[] = this.edgesWithin(scope).filter(e => e.direct).map(e => { const up = CHILD_IS_SOURCE.has(this.cxnType(e.c)); return { id: e.c.id, parent: up ? e.t : e.s, child: up ? e.s : e.t, up } })
      .sort((a, b) => this.occs.get(a.child)!.x - this.occs.get(b.child)!.x)
    const r = layoutTree(new Map(ids.map(id => [id, this.size.get(id)!])), edges)
    const at = new Map<Id, Rect>()
    for (const [id, p] of r.at) at.set(id, { x: Math.round(p.x), y: Math.round(p.y), ...this.size.get(id)! })
    const b = boundsOf(at.values()) ?? { x: 0, y: 0, w: 0, h: 0 }
    return { at, routes: r.routes, w: b.w, h: b.h }
  }

  /** Lays out the inside of a container and stores the resulting size. */
  private inner = new Map<Id, Placed>()
  private async prepare(o: OccEntity): Promise<void> {
    const kids = this.children(o.id)
    if (symbolOf(o.symbol).container !== 'box' || !kids.length) return
    const p = await this.scope(kids)
    this.inner.set(o.id, p)
    this.size.set(o.id, { w: Math.max(160, p.w + 40), h: Math.max(90, p.h + BOX_HEADER + 36) })
  }

  private async scope(items: OccEntity[]): Promise<Placed> {
    const pools = items.filter(o => o.symbol === 'bpmnPool'), lanes = items.filter(isLane)
    if (pools.length) {
      const parts: { id: Id; p: Placed }[] = []
      for (const o of pools.sort((a, b) => a.y - b.y)) {
        const kids = this.children(o.id)
        const inner = kids.filter(isLane)
        const p = inner.length ? await this.lanes(inner.sort((a, b) => a.y - b.y), true) : await this.padded(kids)
        parts.push({ id: o.id, p })
      }
      const rest = items.filter(o => o.symbol !== 'bpmnPool')
      const w = Math.max(...parts.map(q => q.p.w))
      const at = new Map<Id, Rect>(), routes = new Map<Id, EdgeRoute>()
      let y = 0
      for (const { id, p } of parts) {
        const h = Math.max(100, p.h)
        for (const [k, r] of p.at) at.set(k, { ...r, x: r.x + LANE_HEADER, y: r.y + y, ...(isLane(this.occs.get(k)!) ? { w } : {}) })
        for (const [k, r] of p.routes) routes.set(k, moved(r, LANE_HEADER, y))
        at.set(id, { x: 0, y, w: w + LANE_HEADER, h }); y += h + 44
      }
      if (rest.length) { const p = await this.free(rest); for (const [k, r] of p.at) at.set(k, { ...r, y: r.y + y }); for (const [k, r] of p.routes) routes.set(k, moved(r, 0, y)); y += p.h + 44 }
      return { at, routes, w: w + LANE_HEADER, h: y - 44 }
    }
    if (lanes.length) {
      const horizontal = symbolOf(lanes[0]!.symbol).container === 'row'
      const p = await this.lanes(lanes.sort((a, b) => (horizontal ? a.y - b.y : a.x - b.x)), horizontal)
      const rest = items.filter(o => !isLane(o))
      if (rest.length) { const q = await this.free(rest); const y = p.h + 50; for (const [k, r] of q.at) p.at.set(k, { ...r, y: r.y + y }); for (const [k, r] of q.routes) p.routes.set(k, moved(r, 0, y)); p.h = y + q.h; p.w = Math.max(p.w, q.w) }
      return p
    }
    return this.free(items)
  }
  private async padded(kids: OccEntity[]): Promise<Placed> {
    if (!kids.length) return { at: new Map(), routes: new Map(), w: 600, h: 100 }
    const p = await this.free(kids)
    const at = new Map([...p.at].map(([k, r]) => [k, { ...r, x: r.x + 30, y: r.y + 26 }]))
    return { at, routes: new Map([...p.routes].map(([k, r]) => [k, moved(r, 30, 26)])), w: p.w + 60, h: p.h + 52 }
  }
  private async free(items: OccEntity[]): Promise<Placed> {
    const ids = items.filter(o => !this.isBoundary(o)).map(o => o.id)
    for (const o of items) await this.prepare(o)
    if (this.kind === 'tree') return this.tree(ids)
    if (this.kind === 'network' && this.family !== 'fad') return this.layered(ids, this.dir, true)
    return this.layered(ids, this.family === 'fad' ? 'DOWN' : this.dir)
  }
  private isBoundary(o: OccEntity): boolean { const p = o.parentId ? this.occs.get(o.parentId) : undefined; return !!p && !symbolOf(p.symbol).container }

  async run(): Promise<LayoutResult> {
    const before = boundsOf(this.occs.values())
    if (!before || this.kind === 'fixed') return { boxes: new Map(), routes: new Map() }
    const r = await this.scope(this.children(undefined))
    // Contents of nested boxes are placed relative to where the box ended up.
    for (let more = true; more;) {
      more = false
      for (const [id, p] of this.inner) {
        const box = r.at.get(id)
        if (!box) continue
        const dx = box.x + (box.w - p.w) / 2, dy = box.y + BOX_HEADER + 16
        for (const [k, q] of p.at) r.at.set(k, { ...q, x: Math.round(q.x + dx), y: Math.round(q.y + dy) })
        for (const [k, q] of p.routes) r.routes.set(k, moved(q, Math.round(dx), Math.round(dy)))
        this.inner.delete(id); more = true
      }
    }
    for (const o of this.occs.values()) {
      if (r.at.has(o.id) || !this.isBoundary(o)) continue
      const host = this.occs.get(o.parentId!)!, to = r.at.get(host.id)
      if (to) r.at.set(o.id, { x: to.x + o.x - host.x, y: to.y + o.y - host.y, w: o.w, h: o.h })
    }
    const after = boundsOf(r.at.values())!
    const dx = Math.round(before.x - after.x), dy = Math.round(before.y - after.y)
    return {
      boxes: new Map([...r.at].map(([k, q]) => [k, { ...q, x: q.x + dx, y: q.y + dy }])),
      routes: new Map([...this.cxos].map(c => [c.id, r.routes.has(c.id) ? moved(r.routes.get(c.id)!, dx, dy) : {}])),
    }
  }
}
const moved = (r: EdgeRoute, dx: number, dy: number): EdgeRoute => (r.points ? { ...r, points: r.points.map(p => ({ x: p.x + dx, y: p.y + dy })) } : r)

/** Calculates an automatic layout. Nothing is changed until the result is applied. */
export const computeLayout = (repo: Repo, modelId: Id, opts: LayoutOptions = {}): Promise<LayoutResult> => new Layouter(repo, modelId, opts).run()

export function applyLayout(d: Draft, r: LayoutResult): void {
  for (const [id, b] of r.boxes) if (d.repo.as('occ', id)) d.patch(id, { x: b.x, y: b.y, w: b.w, h: b.h })
  for (const [id, e] of r.routes) if (d.repo.as('cxo', id)) d.patch(id, { points: e.points?.length ? e.points : undefined, srcSide: e.points?.length ? e.srcSide : undefined, dstSide: e.points?.length ? e.dstSide : undefined })
  reparent(d, [...r.boxes.keys()].filter(id => { const o = d.repo.as('occ', id); return !!o && !symbolOf(o.symbol).container }))
}
