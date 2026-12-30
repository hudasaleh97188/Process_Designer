import type { Id, Point, Side } from '../types.ts'

export interface Size { w: number; h: number }
export interface EdgeRoute { points?: Point[]; srcSide?: Side; dstSide?: Side }
export interface TreeEdge { id: Id; parent: Id; child: Id; /** The connection points from child to parent. */ up: boolean }

const GAP_X = 28, GAP_Y = 52, HANG_X = 26, HANG_Y = 14

/**
 * Tidy top-down tree. Long lists of leaves hang vertically below their parent, which keeps wide organisations readable.
 * Edges that would create a second parent or a cycle are left to the automatic router.
 */
export function layoutTree(nodes: Map<Id, Size>, edges: TreeEdge[]): { at: Map<Id, Point>; routes: Map<Id, EdgeRoute> } {
  const parent = new Map<Id, TreeEdge>(), kids = new Map<Id, TreeEdge[]>()
  const isAbove = (a: Id, b: Id) => { for (let x: Id | undefined = b, n = 0; x && n < 10000; x = parent.get(x)?.parent, n++) if (x === a) return true; return false }
  for (const e of edges) {
    if (e.parent === e.child || parent.has(e.child) || !nodes.has(e.parent) || !nodes.has(e.child) || isAbove(e.child, e.parent)) continue
    parent.set(e.child, e); kids.set(e.parent, [...(kids.get(e.parent) ?? []), e])
  }
  const at = new Map<Id, Point>(), routes = new Map<Id, EdgeRoute>()
  const hangs = (id: Id) => { const k = kids.get(id) ?? []; return k.length > 3 && k.every(e => !kids.has(e.child)) }
  const widths = new Map<Id, number>()
  const width = (id: Id): number => {
    const own = nodes.get(id)!.w
    const k = kids.get(id) ?? []
    let w = own
    if (hangs(id)) w = Math.max(own, own / 2 + HANG_X + Math.max(...k.map(e => nodes.get(e.child)!.w)))
    else if (k.length) w = Math.max(own, k.reduce((t, e) => t + width(e.child), 0) + GAP_X * (k.length - 1))
    widths.set(id, w)
    return w
  }
  const route = (e: TreeEdge, down: Point[], parentSide: Side, childSide: Side) =>
    routes.set(e.id, e.up ? { points: [...down].reverse(), srcSide: childSide, dstSide: parentSide } : { points: down, srcSide: parentSide, dstSide: childSide })
  const place = (id: Id, x: number, y: number) => {
    const s = nodes.get(id)!, w = widths.get(id)!, k = kids.get(id) ?? []
    if (hangs(id)) {
      at.set(id, { x, y })
      const cx = x + s.w / 2
      let cy = y + s.h + GAP_Y / 2
      for (const e of k) {
        const c = nodes.get(e.child)!
        at.set(e.child, { x: cx + HANG_X, y: cy })
        route(e, [{ x: cx, y: cy + c.h / 2 }], 'S', 'W')
        cy += c.h + HANG_Y
      }
      return
    }
    const total = k.reduce((t, e) => t + widths.get(e.child)!, 0) + GAP_X * Math.max(0, k.length - 1)
    let cx = x + (w - total) / 2
    const childY = y + s.h + GAP_Y
    for (const e of k) { place(e.child, cx, childY); cx += widths.get(e.child)! + GAP_X }
    // Centre the parent above its children rather than above their subtrees.
    const mid = k.length ? (centerX(k[0]!.child) + centerX(k[k.length - 1]!.child)) / 2 : x + w / 2
    const px = Math.min(Math.max(mid - s.w / 2, x), x + w - s.w)
    at.set(id, { x: px, y })
    const bus = y + s.h + GAP_Y / 2
    for (const e of k) {
      const c = centerX(e.child), p = px + s.w / 2
      route(e, Math.abs(c - p) < 1 ? [] : [{ x: p, y: bus }, { x: c, y: bus }], 'S', 'N')
    }
  }
  const centerX = (id: Id) => at.get(id)!.x + nodes.get(id)!.w / 2
  const roots = [...nodes.keys()].filter(id => !parent.has(id))
  let x = 0
  const single: Id[] = []
  for (const r of roots) {
    if (!kids.has(r)) { single.push(r); continue }
    const w = width(r); place(r, x, 0); x += w + 60
  }
  // Unconnected objects go into a grid underneath.
  const bottom = Math.max(0, ...[...at].map(([id, p]) => p.y + nodes.get(id)!.h + 60))
  let gx = 0, gy = at.size ? bottom : 0, rowH = 0
  const maxW = Math.max(x - 60, 900)
  for (const id of single) {
    const s = nodes.get(id)!
    if (gx > 0 && gx + s.w > maxW) { gx = 0; gy += rowH + 28; rowH = 0 }
    at.set(id, { x: gx, y: gy }); gx += s.w + 28; rowH = Math.max(rowH, s.h)
  }
  return { at, routes }
}
