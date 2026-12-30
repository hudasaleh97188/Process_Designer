import type { Point, Rect, Side } from '../types.ts'
import { center } from '../util.ts'

export interface RouteEnd { rect: Rect; side?: Side; outline?: 'rect' | 'ellipse' | 'diamond' }
export interface Route { points: Point[]; srcSide: Side; dstSide: Side }

const STUB = 14
const DIR: Record<Side, Point> = { N: { x: 0, y: -1 }, S: { x: 0, y: 1 }, E: { x: 1, y: 0 }, W: { x: -1, y: 0 } }
const OPP: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' }

export function port(r: Rect, side: Side): Point {
  const c = center(r)
  return side === 'N' ? { x: c.x, y: r.y } : side === 'S' ? { x: c.x, y: r.y + r.h } : side === 'E' ? { x: r.x + r.w, y: c.y } : { x: r.x, y: c.y }
}
const inflate = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d })

/** Does the axis-parallel segment a–b run through the interior of r? */
export function crosses(a: Point, b: Point, r: Rect): boolean {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
  return x0 < r.x + r.w - 0.5 && x1 > r.x + 0.5 && y0 < r.y + r.h - 0.5 && y1 > r.y + 0.5
}

export function simplify(pts: Point[]): Point[] {
  const out: Point[] = []
  for (const q of pts) {
    const last = out[out.length - 1]
    if (last && Math.abs(last.x - q.x) < 0.01 && Math.abs(last.y - q.y) < 0.01) continue
    const prev = out[out.length - 2]
    if (prev && last && ((Math.abs(prev.x - last.x) < 0.01 && Math.abs(last.x - q.x) < 0.01) || (Math.abs(prev.y - last.y) < 0.01 && Math.abs(last.y - q.y) < 0.01))) out[out.length - 1] = q
    else out.push(q)
  }
  return out
}

/** Natural sides for two boxes: facing sides along the axis with the larger gap. */
export function chooseSides(a: Rect, b: Rect): [Side, Side] {
  const gapDown = b.y - (a.y + a.h), gapUp = a.y - (b.y + b.h), gapRight = b.x - (a.x + a.w), gapLeft = a.x - (b.x + b.w)
  const v = Math.max(gapDown, gapUp), h = Math.max(gapRight, gapLeft)
  if (v >= h && v > -Infinity) return gapDown >= gapUp ? ['S', 'N'] : ['N', 'S']
  return gapRight >= gapLeft ? ['E', 'W'] : ['W', 'E']
}

/** Direct orthogonal connection between two ports, ignoring obstacles. */
function elbow(p1: Point, s1: Side, p2: Point, s2: Side): Point[] {
  const a = { x: p1.x + DIR[s1].x * STUB, y: p1.y + DIR[s1].y * STUB }
  const b = { x: p2.x + DIR[s2].x * STUB, y: p2.y + DIR[s2].y * STUB }
  const v1 = s1 === 'N' || s1 === 'S', v2 = s2 === 'N' || s2 === 'S'
  let mid: Point[]
  if (v1 && v2) {
    if (s1 !== s2 && (b.y - a.y) * DIR[s1].y >= 0) { const y = (p1.y + p2.y) / 2; return [p1, { x: p1.x, y }, { x: p2.x, y }, p2] }
    if (s1 === s2) { const y = s1 === 'S' ? Math.max(a.y, b.y) : Math.min(a.y, b.y); return [p1, { x: p1.x, y }, { x: p2.x, y }, p2] }
    const x = Math.abs(p1.x - p2.x) > 40 ? (p1.x + p2.x) / 2 : Math.max(p1.x, p2.x) + 110
    mid = [a, { x, y: a.y }, { x, y: b.y }, b]
  } else if (!v1 && !v2) {
    if (s1 !== s2 && (b.x - a.x) * DIR[s1].x >= 0) { const x = (p1.x + p2.x) / 2; return [p1, { x, y: p1.y }, { x, y: p2.y }, p2] }
    if (s1 === s2) { const x = s1 === 'E' ? Math.max(a.x, b.x) : Math.min(a.x, b.x); return [p1, { x, y: p1.y }, { x, y: p2.y }, p2] }
    const y = Math.abs(p1.y - p2.y) > 40 ? (p1.y + p2.y) / 2 : Math.max(p1.y, p2.y) + 60
    mid = [a, { x: a.x, y }, { x: b.x, y }, b]
  } else if (v1) {
    const direct = (p2.y - p1.y) * DIR[s1].y > 0 && (p1.x - p2.x) * DIR[s2].x > 0
    mid = direct ? [{ x: p1.x, y: p2.y }] : [a, { x: b.x, y: a.y }, b]
  } else {
    const direct = (p2.x - p1.x) * DIR[s1].x > 0 && (p1.y - p2.y) * DIR[s2].y > 0
    mid = direct ? [{ x: p2.x, y: p1.y }] : [a, { x: a.x, y: b.y }, b]
  }
  return [p1, ...mid, p2]
}

const collides = (pts: Point[], obstacles: Rect[]): boolean => {
  for (let i = 1; i < pts.length; i++) for (const o of obstacles) if (crosses(pts[i - 1]!, pts[i]!, o)) return true
  return false
}
const lengthOf = (pts: Point[]): number => pts.reduce((s, q, i) => (i ? s + Math.abs(q.x - pts[i - 1]!.x) + Math.abs(q.y - pts[i - 1]!.y) : 0), 0)

/** Shortest orthogonal path with few bends over the grid spanned by obstacle edges. */
function search(p1: Point, s1: Side, p2: Point, s2: Side, obstacles: Rect[]): Point[] | null {
  const a = { x: p1.x + DIR[s1].x * STUB, y: p1.y + DIR[s1].y * STUB }
  const b = { x: p2.x + DIR[s2].x * STUB, y: p2.y + DIR[s2].y * STUB }
  const xs = new Set([a.x, b.x, (a.x + b.x) / 2]), ys = new Set([a.y, b.y, (a.y + b.y) / 2])
  for (const o of obstacles) { const f = inflate(o, 12); xs.add(f.x); xs.add(f.x + f.w); ys.add(f.y); ys.add(f.y + f.h) }
  const X = [...xs].sort((m, k) => m - k), Y = [...ys].sort((m, k) => m - k)
  if (X.length * Y.length > 12000) return null
  const W = X.length
  const idx = (i: number, j: number) => j * W + i
  const si = X.indexOf(a.x), sj = Y.indexOf(a.y), ti = X.indexOf(b.x), tj = Y.indexOf(b.y)
  const blocked = obstacles.map(o => inflate(o, 5))
  const free = (m: Point, k: Point) => !blocked.some(o => crosses(m, k, o))
  // State: node × incoming direction (0 horizontal, 1 vertical).
  const N = W * Y.length * 2
  const dist = new Float64Array(N).fill(Infinity)
  const from = new Int32Array(N).fill(-1)
  const heap: [number, number][] = []
  const push = (k: number, v: number) => { heap.push([k, v]); let i = heap.length - 1; while (i > 0) { const q = (i - 1) >> 1; if (heap[q]![0] <= heap[i]![0]) break; [heap[q], heap[i]] = [heap[i]!, heap[q]!]; i = q } }
  const pop = () => { const top = heap[0]!; const last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l; if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m } } return top }
  const start = idx(si, sj) * 2 + (s1 === 'N' || s1 === 'S' ? 1 : 0)
  dist[start] = 0; push(0, start)
  const endDir = s2 === 'N' || s2 === 'S' ? 1 : 0
  const BEND = 60
  const h = (i: number, j: number) => Math.abs(X[i]! - X[ti]!) + Math.abs(Y[j]! - Y[tj]!)
  let goal = -1
  while (heap.length) {
    const [f, st] = pop()
    const d = st & 1, node = st >> 1, i = node % W, j = (node - i) / W
    if (f > dist[st]! + h(i, j) + 0.01) continue
    if (i === ti && j === tj) { if (d === endDir) { goal = st; break } const q = st ^ 1; if (dist[st]! + BEND < dist[q]!) { dist[q] = dist[st]! + BEND; from[q] = st; push(dist[q]!, q) } continue }
    for (const [di, dj, nd] of [[1, 0, 0], [-1, 0, 0], [0, 1, 1], [0, -1, 1]] as const) {
      const ni = i + di, nj = j + dj
      if (ni < 0 || nj < 0 || ni >= W || nj >= Y.length) continue
      if (!free({ x: X[i]!, y: Y[j]! }, { x: X[ni]!, y: Y[nj]! })) continue
      const g = dist[st]! + Math.abs(X[ni]! - X[i]!) + Math.abs(Y[nj]! - Y[j]!) + (nd === d ? 0 : BEND)
      const q = idx(ni, nj) * 2 + nd
      if (g < dist[q]!) { dist[q] = g; from[q] = st; push(g + h(ni, nj), q) }
    }
  }
  if (goal < 0) return null
  const path: Point[] = []
  for (let s = goal; s >= 0; s = from[s]!) { const node = s >> 1; path.push({ x: X[node % W]!, y: Y[Math.floor(node / W)]! }) }
  path.reverse()
  return [p1, ...path, p2]
}

/**
 * Route between two symbols. Sides are chosen automatically unless fixed.
 * `obstacles` should hold the other symbols nearby; they are avoided where possible.
 */
export function route(src: RouteEnd, dst: RouteEnd, obstacles: Rect[] = []): Route {
  const [ps, pd] = chooseSides(src.rect, dst.rect)
  const s1 = src.side ?? ps, s2 = dst.side ?? pd
  const p1 = port(src.rect, s1), p2 = port(dst.rect, s2)
  // Nearly aligned ports: shift into one straight line instead of drawing a tiny step.
  if (OPP[s1] === s2 && !src.side && !dst.side) {
    const vertical = s1 === 'N' || s1 === 'S'
    const lo = vertical ? Math.max(src.rect.x, dst.rect.x) : Math.max(src.rect.y, dst.rect.y)
    const hi = vertical ? Math.min(src.rect.x + src.rect.w, dst.rect.x + dst.rect.w) : Math.min(src.rect.y + src.rect.h, dst.rect.y + dst.rect.h)
    const off = vertical ? Math.abs(p1.x - p2.x) : Math.abs(p1.y - p2.y)
    if (off > 0 && off <= 12 && hi - lo > 12 && src.outline === 'rect' && dst.outline === 'rect') {
      const m = vertical ? (p1.x + p2.x) / 2 : (p1.y + p2.y) / 2
      const line = vertical ? [{ x: m, y: p1.y }, { x: m, y: p2.y }] : [{ x: p1.x, y: m }, { x: p2.x, y: m }]
      if (!collides(line, obstacles)) return { points: line, srcSide: s1, dstSide: s2 }
    }
  }
  const near = obstacles
  const candidates: { pts: Point[]; s1: Side; s2: Side }[] = []
  const first = simplify(elbow(p1, s1, p2, s2))
  const own = [inflate(src.rect, -1), inflate(dst.rect, -1)]
  if (!collides(first, near) && !collides(first, own)) return { points: first, srcSide: s1, dstSide: s2 }
  candidates.push({ pts: first, s1, s2 })
  const sides1: Side[] = src.side ? [src.side] : ['N', 'E', 'S', 'W'], sides2: Side[] = dst.side ? [dst.side] : ['N', 'E', 'S', 'W']
  let best: { pts: Point[]; s1: Side; s2: Side; cost: number } | null = null
  for (const a of sides1) for (const b of sides2) {
    const pts = simplify(elbow(port(src.rect, a), a, port(dst.rect, b), b))
    if (collides(pts, near) || collides(pts, own)) continue
    const cost = lengthOf(pts) + pts.length * 40 + (a === s1 ? 0 : 30) + (b === s2 ? 0 : 30)
    if (!best || cost < best.cost) best = { pts, s1: a, s2: b, cost }
  }
  if (best) return { points: best.pts, srcSide: best.s1, dstSide: best.s2 }
  const found = search(p1, s1, p2, s2, [...near, src.rect, dst.rect])
  if (found) return { points: simplify(found), srcSide: s1, dstSide: s2 }
  return { points: candidates[0]!.pts, srcSide: s1, dstSide: s2 }
}

/** Full polyline for a connection with stored bend points: attaches both ends at the side facing the nearest bend. */
export function routeVia(src: RouteEnd, dst: RouteEnd, bends: Point[]): Route {
  const end = (e: RouteEnd, q: Point): { pt: Point; side: Side } => {
    const r = e.rect, c = center(r)
    const inX = q.x >= r.x && q.x <= r.x + r.w, inY = q.y >= r.y && q.y <= r.y + r.h
    const side: Side = e.side ?? (inX && !inY ? (q.y < c.y ? 'N' : 'S') : inY && !inX ? (q.x < c.x ? 'W' : 'E')
      : Math.abs(q.x - c.x) / r.w > Math.abs(q.y - c.y) / r.h ? (q.x < c.x ? 'W' : 'E') : (q.y < c.y ? 'N' : 'S'))
    const pt = port(r, side)
    // Follow the bend along the edge so that the first segment stays straight.
    if (e.outline === 'rect' && !e.side) { if ((side === 'N' || side === 'S') && inX) pt.x = q.x; else if ((side === 'E' || side === 'W') && inY) pt.y = q.y }
    return { pt, side }
  }
  const a = end(src, bends[0]!), b = end(dst, bends[bends.length - 1]!)
  const pts = [a.pt, ...bends, b.pt]
  // Keep the end segments orthogonal.
  const fix = (i: number, j: number, side: Side) => {
    const p1 = pts[i]!, p2 = pts[j]!
    if (Math.abs(p1.x - p2.x) < 0.5 || Math.abs(p1.y - p2.y) < 0.5) return
    const corner = side === 'N' || side === 'S' ? { x: p1.x, y: p2.y } : { x: p2.x, y: p1.y }
    pts.splice(Math.max(i, j), 0, corner)
  }
  fix(0, 1, a.side); fix(pts.length - 1, pts.length - 2, b.side)
  return { points: simplify(pts), srcSide: a.side, dstSide: b.side }
}

/** Point halfway along a polyline, and whether the segment there is horizontal. */
export function midpoint(pts: Point[]): { p: Point; horizontal: boolean } {
  let left = lengthOf(pts) / 2
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!
    const l = Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
    if (l >= left && l > 0) { const t = left / l; return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, horizontal: Math.abs(a.y - b.y) < 0.5 } }
    left -= l
  }
  return { p: pts[0] ?? { x: 0, y: 0 }, horizontal: true }
}

/** SVG path with rounded corners. */
export function pathOf(pts: Point[], radius = 6): string {
  if (pts.length < 2) return ''
  const f = (v: number) => String(Math.round(v * 10) / 10)
  let d = `M${f(pts[0]!.x)} ${f(pts[0]!.y)}`
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!
    const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y)
    const r = Math.min(radius, l1 / 2, l2 / 2)
    if (r < 0.5) { d += `L${f(b.x)} ${f(b.y)}`; continue }
    d += `L${f(b.x + ((a.x - b.x) / l1) * r)} ${f(b.y + ((a.y - b.y) / l1) * r)}Q${f(b.x)} ${f(b.y)} ${f(b.x + ((c.x - b.x) / l2) * r)} ${f(b.y + ((c.y - b.y) / l2) * r)}`
  }
  const z = pts[pts.length - 1]!
  return d + `L${f(z.x)} ${f(z.y)}`
}
