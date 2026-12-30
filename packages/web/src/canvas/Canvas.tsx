import { lower } from '@pd/core'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  addShape, allowedConnections, appendObject, assignModel, boundsOf, buildScene, center, clamp, connect, contains, descendants, insertFragment, insertOnConnection, intersects, makeRoom, modelType, moveOccurrences, placeObject,
  reconnect, resizeOccurrence, symbolFor, symbolOf, type Id, type Point, type Rect, type Scene, type SceneEdge, type SceneNode, type ShapeEntity, type Side,
} from '@pd/core'
import { label, openModel } from '../lib/actions.ts'
import { useLatest, useSize, useTopics, useWs } from '../lib/hooks.ts'
import { usePrefs } from '../lib/prefs.ts'
import { ui, useUi } from '../lib/ui.ts'
import { toast } from '../ui/toast.tsx'
import { Floating, MenuList, toneOf, type MenuEntry } from '../ui/ui.tsx'
import { MiniBar } from './MiniBar.tsx'
import { Minimap } from './Minimap.tsx'
import { contextMenu, modelChooser } from './menus.tsx'
import { NameEditor } from './NameEditor.tsx'
import { arrange, canvas, copy, duplicateSelection, nextSymbols, nudge, pasteFormat, copyFormat, pasteInto, placeFromClipboardImage, removeSelection, selectAll } from './ops.ts'
import { SceneView } from './SceneView.tsx'
import { SymbolThumb } from './Thumb.tsx'
import { TextEditor } from './TextEditor.tsx'

interface View { x: number; y: number; k: number }
const views = new Map<Id, View>()
const SIDES: Side[] = ['N', 'E', 'S', 'W']
const portOf = (r: Rect, s: Side, off = 0): Point => (s === 'N' ? { x: r.x + r.w / 2, y: r.y - off } : s === 'S' ? { x: r.x + r.w / 2, y: r.y + r.h + off } : s === 'E' ? { x: r.x + r.w + off, y: r.y + r.h / 2 } : { x: r.x - off, y: r.y + r.h / 2 })
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
type Handle = (typeof HANDLES)[number]
const handleAt = (r: Rect, h: Handle): Point => ({ x: h.includes('w') ? r.x : h.includes('e') ? r.x + r.w : r.x + r.w / 2, y: h.includes('n') ? r.y : h.includes('s') ? r.y + r.h : r.y + r.h / 2 })

interface Guide { axis: 'x' | 'y'; at: number; from: number; to: number }
interface Preview {
  override?: Map<Id, Rect>; bends?: Map<Id, Point[]>; marquee?: Rect; guides?: Guide[]
  link?: { from: Point; to: Point; target?: Id | undefined; ok: boolean; hint?: string }
  room?: { axis: 'x' | 'y'; from: number; amount: number }; insert?: Id | undefined
}
type Drag = { start: Point; screen: Point; moved: boolean; id: number } & (
  | { t: 'pan'; view: View }
  | { t: 'marquee'; base: string[] }
  | { t: 'move'; hit: string; ids: Id[]; rects: Map<Id, Rect>; solo: boolean; copy: boolean; dx: number; dy: number }
  | { t: 'resize'; target: Id; handle: Handle; rect: Rect; next: Rect }
  | { t: 'link'; from: SceneNode; side: Side }
  | { t: 'relink'; edge: SceneEdge; end: 'src' | 'dst' }
  | { t: 'segment'; edge: SceneEdge; i: number; bends: Point[] }
  | { t: 'room' })

export function Canvas({ modelId }: { modelId: Id }) {
  const ws = useWs(), { locale, showGrid, showMinimap } = usePrefs()
  const host = useRef<HTMLDivElement>(null), size = useSize(host)
  const v = useTopics([`model:${modelId}`, modelId, 'kind:config']), status = useTopics(['~status'])
  const { selection, placing, editing, reveal, heat, diff, spotlight, issues, panel } = useUi()
  const [view, setViewState] = useState<View>(() => views.get(modelId) ?? { x: 0, y: 0, k: 0 })
  const setView = (f: View | ((v: View) => View)) => setViewState(old => { const n = typeof f === 'function' ? f(old) : f; views.set(modelId, n); return n })
  const [preview, setPreview] = useState<Preview>({}), [hover, setHover] = useState<Id | undefined>(), [ghost, setGhost] = useState<Point | undefined>()
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[] } | undefined>(), [space, setSpace] = useState(false), [seed, setSeed] = useState<string | undefined>()
  const drag = useRef<Drag | undefined>(undefined), touches = useRef(new Map<number, Point>()), pinch = useRef<{ d: number; view: View; mid: Point } | undefined>(undefined)
  const last = useRef<Scene | undefined>(undefined), pointer = useRef<Point>({ x: 0, y: 0 })
  const model = ws.repo.as('model', modelId)!
  const locked = useMemo(() => ws.lockedBecause(modelId), [v, status])
  const scene = useMemo(() => (last.current = buildScene(ws.repo, modelId, { locale, ...(last.current ? { previous: last.current } : {}), ...(preview.override ? { override: preview.override } : {}), ...(preview.bends ? { bends: preview.bends } : {}) })), [v, locale, preview.override, preview.bends])
  const byId = useMemo(() => new Map(scene.nodes.map(n => [n.id, n])), [scene]), edgeById = useMemo(() => new Map(scene.edges.map(e => [e.id, e])), [scene])
  const chosen = useMemo(() => new Set(selection), [selection])

  // ---- view ------------------------------------------------------------------------------------------------------
  const at = (e: { clientX: number; clientY: number }): Point => { const r = host.current!.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k } }
  const toScreen = (r: Rect): Rect => ({ x: r.x * view.k + view.x, y: r.y * view.k + view.y, w: r.w * view.k, h: r.h * view.k })
  const fit = useLatest((max: number = 1.25): void => {
    const b = scene.bounds, { clientWidth: w, clientHeight: h } = host.current!
    if (!b) { setView({ x: w / 2 - 300, y: 60, k: 1 }); return }
    const k = clamp(Math.min((w - 90) / b.w, (h - 90) / b.h), 0.1, max)
    setView({ k, x: w / 2 - (b.x + b.w / 2) * k, y: h / 2 - (b.y + b.h / 2) * k })
  })
  const zoomAt = useLatest((k: number, p?: Point) => setView(o => { const n = clamp(k, 0.08, 5), q = p ?? { x: size.w / 2, y: size.h / 2 }; return { k: n, x: q.x - ((q.x - o.x) / o.k) * n, y: q.y - ((q.y - o.y) / o.k) * n } }))
  const show = useLatest((r: Rect) => {
    const s = toScreen(r), pad = 40
    if (s.x >= pad && s.y >= pad && s.x + s.w <= size.w - pad && s.y + s.h <= size.h - pad) return
    const k = Math.min(Math.max(view.k, 0.7), Math.max(0.1, Math.min((size.w - 2 * pad) / r.w, (size.h - 2 * pad) / r.h)))
    setView({ k, x: size.w / 2 - (r.x + r.w / 2) * k, y: size.h / 2 - (r.y + r.h / 2) * k })
  })
  useLayoutEffect(() => {
    if (view.k || !size.w) return
    // Large models open at a readable size, at their beginning.
    const b = scene.bounds
    fit(1)
    if (!b || Math.min((size.w - 90) / b.w, (size.h - 90) / b.h) >= 0.55) return
    const k = 0.7, down = modelType(model.type).layout.dir === 'DOWN', first = scene.nodes.filter(n => !n.sym.container).sort((p, q) => (down ? p.rect.y - q.rect.y : p.rect.x - q.rect.x))[0]?.rect ?? b
    // Along the reading direction from the start; across it centred, or at the first symbol when there is no room.
    const across = (lo: number, len: number, room: number, f: number, fl: number) => (len * k < room ? room / 2 - (lo + len / 2) * k : clamp(room / 2 - (f + fl / 2) * k, room - 40 - (lo + len) * k, 40 - lo * k))
    setView({ k, x: down ? across(b.x, b.w, size.w, first.x, first.w) : 40 - b.x * k, y: down ? 40 - b.y * k : across(b.y, b.h, size.h, first.y, first.h) })
  }, [size.w])
  // A panel that opens or closes leaves the same place in the middle.
  const width = useRef(0)
  useLayoutEffect(() => { const by = size.w - width.current; if (width.current && size.w && by) setView(o => (o.k ? { ...o, x: o.x + by / 2 } : o)); if (size.w) width.current = size.w }, [size.w])
  useEffect(() => { if (!reveal || !size.w || !view.k) return; const r = boundsOf(reveal.ids.map(id => byId.get(id)?.rect ?? ws.repo.as('shape', id) ?? boundsOf(edgeById.get(id)?.points.map(p => ({ ...p, w: 1, h: 1 })) ?? [])).filter(x => !!x)); if (r) show(r) }, [reveal?.n, !!size.w])

  const glide = useLatest((change: () => void) => {
    const before = new Map(scene.nodes.map(n => [n.id, n.rect]))
    change()
    const after = ws.repo.occsIn(modelId).map(o => ({ id: o.id, to: { x: o.x, y: o.y, w: o.w, h: o.h }, from: before.get(o.id) })).filter(q => q.from && (q.from.x !== q.to.x || q.from.y !== q.to.y))
    if (!after.length || after.length > 250 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t0 = performance.now()
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 260), e = 1 - (1 - p) ** 3
      setPreview(p < 1 ? { override: new Map(after.map(q => [q.id, { ...q.to, x: q.from!.x + (q.to.x - q.from!.x) * e, y: q.from!.y + (q.to.y - q.from!.y) * e }])) } : {})
      if (p < 1) requestAnimationFrame(step)
    }
    step(t0)
  })
  useEffect(() => {
    canvas.current = { modelId, fit: () => fit(), zoom: z => zoomAt(z === 'in' ? view.k * 1.25 : z === 'out' ? view.k / 1.25 : z), center: () => ({ x: (size.w / 2 - view.x) / view.k, y: (size.h / 2 - view.y) / view.k }), glide, element: host.current! }
    return () => { if (canvas.current?.modelId === modelId) canvas.current = undefined }
  })

  // ---- finding things --------------------------------------------------------------------------------------------
  const nodeAt = (p: Point, skip?: Set<Id>, areas = false): SceneNode | undefined => { for (let i = scene.nodes.length - 1; i >= 0; i--) { const n = scene.nodes[i]!; if ((areas || !n.sym.container) && !skip?.has(n.id) && p.x >= n.rect.x - 2 && p.x <= n.rect.x + n.rect.w + 2 && p.y >= n.rect.y - 2 && p.y <= n.rect.y + n.rect.h + 2) return n } return undefined }
  const edgeAt = (p: Point): SceneEdge | undefined => {
    const reach = 8 / Math.min(1, view.k)
    return scene.edges.find(e => e.points.some((b, i) => { const a = e.points[i - 1]; if (!a) return false; const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l, 0, 1) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) < reach }))
  }
  const connectable = (a: SceneNode, b: SceneNode) => a.id !== b.id && (allowedConnections(model.type, a.def.type, b.def.type).length > 0 || allowedConnections(model.type, b.def.type, a.def.type).length > 0)
  const insertable = (e: SceneEdge, type: string) => allowedConnections(model.type, e.basis.s.def.type, type).length > 0 && allowedConnections(model.type, type, e.basis.t.def.type).length > 0

  // ---- placing ---------------------------------------------------------------------------------------------------
  const place = useLatest((p: Point, what: NonNullable<typeof placing>, keep = false) => {
    if (locked) { toast(locked, 'error'); return }
    let id: Id | undefined
    if (what.fragment) { const r = ws.run('Inserted fragment', d => insertFragment(d, { fragmentId: what.fragment!, modelId, at: p })); if (r) ui.select(r.ids) }
    else if (what.shape) {
      const [w, h] = what.shape === 'text' ? [180, 28] : [180, 100]
      id = ws.run('Added graphic', d => addShape(d, { modelId, shape: what.shape!, x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2), w, h }))
      if (id) { ui.select([id]); if (what.shape === 'text' || what.shape === 'note') ui.set({ editing: id }) }
    } else {
      const sym = symbolOf(what.symbol), edge = sym.container ? undefined : edgeAt(p)
      const grid = snapPoint(p, sym.w, sym.h)
      id = ws.run(what.defId ? `Placed “${label(ws.repo.get(what.defId))}”` : `Added ${lower(sym.name)}`, d => edge && insertable(edge, sym.type) ? insertOnConnection(d, { cxoId: edge.id, symbol: what.symbol, ...(what.defId ? { defId: what.defId } : {}) }, ws.ctx()) : placeObject(d, { modelId, symbol: what.symbol, x: grid.x, y: grid.y, ...(what.defId ? { defId: what.defId } : {}) }, ws.ctx()))
      if (id) { ui.select([id]); if (!what.defId && !keep && sym.type !== 'rule') { setSeed(undefined); ui.set({ editing: id }) } }
    }
    if (!keep) ui.set({ placing: undefined })
    host.current?.focus({ preventScroll: true })
  })
  /** Centre position aligned with neighbours, or on the grid. */
  const snapPoint = (p: Point, w: number, h: number): Point => { const g = guidesFor({ x: p.x - w / 2, y: p.y - h / 2, w, h }, new Set()); return { x: p.x + g.dx, y: p.y + g.dy } }
  const guidesFor = (r: Rect, skip: Set<Id>, free = false): { dx: number; dy: number; guides: Guide[] } => {
    if (free) return { dx: 0, dy: 0, guides: [] }
    const reach = 6 / view.k, near = { x: r.x - 900, y: r.y - 900, w: r.w + 1800, h: r.h + 1800 }
    const best = (axis: 'x' | 'y') => {
      const s = axis === 'x' ? 'w' : 'h', o = axis === 'x' ? 'y' : 'x', os = axis === 'x' ? 'h' : 'w'
      let hit: { d: number; at: number; n: Rect } | undefined
      for (const n of scene.nodes) {
        if (skip.has(n.id) || n.sym.container || !intersects(n.rect, near)) continue
        for (const [mine, theirs] of [[r[axis] + r[s] / 2, n.rect[axis] + n.rect[s] / 2], [r[axis], n.rect[axis]], [r[axis] + r[s], n.rect[axis] + n.rect[s]]] as const) { const d = theirs - mine; if (Math.abs(d) < reach && (!hit || Math.abs(d) < Math.abs(hit.d) - 0.01)) hit = { d, at: theirs, n: n.rect } }
      }
      if (!hit) { const q = r[axis] + r[s] / 2; return { d: Math.round(q / 5) * 5 - q, guide: undefined } }
      return { d: hit.d, guide: { axis, at: hit.at, from: Math.min(r[o], hit.n[o]) - 12, to: Math.max(r[o] + r[os], hit.n[o] + hit.n[os]) + 12 } }
    }
    const x = best('x'), y = best('y')
    return { dx: x.d, dy: y.d, guides: [x.guide, y.guide].filter(g => g !== undefined) }
  }
  const append = (from: Id, symbol: string, side?: Side) => {
    const r = ws.run(`Added ${lower(symbolOf(symbol).name)}`, d => appendObject(d, { fromOcc: from, symbol, ...(side ? { side } : {}) }, ws.ctx()))
    if (!r) return
    ui.select([r.occId]); setSeed(undefined)
    if (symbolOf(symbol).type !== 'rule') ui.set({ editing: r.occId })
    const o = ws.repo.as('occ', r.occId); if (o) requestAnimationFrame(() => show(o))
  }

  // ---- pointer ---------------------------------------------------------------------------------------------------
  const down = (e: React.PointerEvent) => {
    if ((e.target as Element).closest('.canvas-ui')) return
    host.current!.focus({ preventScroll: true }); setMenu(undefined)
    const p = at(e), base = { start: p, screen: { x: e.clientX, y: e.clientY }, moved: false, id: e.pointerId }
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.current.size === 2) { const [a, b] = [...touches.current.values()] as [Point, Point]; const r = host.current!.getBoundingClientRect(); pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), view, mid: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top } }; drag.current = undefined; setPreview({}); return }
    }
    if (e.button !== 2) host.current!.setPointerCapture(e.pointerId)
    if (e.button === 1 || (e.button === 0 && space)) { e.preventDefault(); drag.current = { ...base, t: 'pan', view }; return }
    if (e.button === 2) return
    if (placing && !roomMode) { place(p, placing, e.shiftKey); return }
    const el = e.target as Element, part = el.closest('[data-part]')?.getAttribute('data-part')
    if (part && !locked) {
      const [kind, a, b] = part.split(':') as [string, string, string]
      if (kind === 'port') { drag.current = { ...base, t: 'link', from: byId.get(a)!, side: b as Side }; return }
      if (kind === 'size') { const t = byId.get(a)?.rect ?? ws.repo.as('shape', a)!; drag.current = { ...base, t: 'resize', target: a, handle: b as Handle, rect: { x: t.x, y: t.y, w: t.w, h: t.h }, next: { x: t.x, y: t.y, w: t.w, h: t.h } }; return }
      if (kind === 'end') { drag.current = { ...base, t: 'relink', edge: edgeById.get(a)!, end: b as 'src' | 'dst' }; return }
      if (kind === 'segment') { const edge = edgeById.get(a)!; drag.current = { ...base, t: 'segment', edge, i: Number(b), bends: [] }; return }
    }
    if (el.closest('[data-assigned]') && !e.shiftKey) { const n = byId.get(el.closest('[data-id]')!.getAttribute('data-id')!)!; const items = modelChooser(ws, n.def.id); if (items.length === 1) openModel(ws, ws.repo.assignmentsOf(n.def.id)[0]!.modelId); else setMenu({ x: e.clientX, y: e.clientY, items }); return }
    const id = el.closest('[data-id]')?.getAttribute('data-id') ?? undefined
    if (roomMode && !locked) { drag.current = { ...base, t: 'room' }; return }
    if (!id) {
      if (e.pointerType === 'touch') { drag.current = { ...base, t: 'pan', view }; return }
      drag.current = { ...base, t: 'marquee', base: e.shiftKey || e.metaKey || e.ctrlKey ? selection : [] }
      return
    }
    const add = e.shiftKey || e.metaKey || e.ctrlKey
    let ids = selection
    if (add) { ids = chosen.has(id) ? selection.filter(x => x !== id) : [...selection, id]; ui.select(ids) } else if (!chosen.has(id)) { ids = [id]; ui.select(ids) }
    if (locked || edgeById.has(id)) { drag.current = undefined; return }
    const move = ids.filter(x => byId.has(x) || ws.repo.as('shape', x)), rects = new Map<Id, Rect>()
    for (const x of move) { const s = ws.repo.as('shape', x); if (s) { rects.set(x, { x: s.x, y: s.y, w: s.w, h: s.h }); continue } const o = ws.repo.need('occ', x); for (const q of [o, ...descendants(ws.repo, x)]) rects.set(q.id, { x: q.x, y: q.y, w: q.w, h: q.h }) }
    drag.current = { ...base, t: 'move', hit: id, ids: move, rects, solo: !add && selection.length > 1 && chosen.has(id), copy: e.altKey, dx: 0, dy: 0 }
  }

  const move = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinch.current && touches.current.size === 2) { const [a, b] = [...touches.current.values()] as [Point, Point], q = pinch.current, r = host.current!.getBoundingClientRect(), k = clamp(q.view.k * Math.hypot(a.x - b.x, a.y - b.y) / q.d, 0.08, 5), m = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }; setView({ k, x: m.x - ((q.mid.x - q.view.x) / q.view.k) * k, y: m.y - ((q.mid.y - q.view.y) / q.view.k) * k }); return }
    }
    const p = at(e), d = drag.current
    pointer.current = p; sendPointer(p)
    if (placing) setGhost(p)
    if (!d) { const id = (e.target as Element).closest('[data-id]')?.getAttribute('data-id') ?? (e.target as Element).closest('[data-part]')?.getAttribute('data-part')?.split(':')[1]; if (id !== hover) setHover(id); return }
    if (!d.moved && Math.hypot(e.clientX - d.screen.x, e.clientY - d.screen.y) < 4) return
    d.moved = true
    const dx = p.x - d.start.x, dy = p.y - d.start.y
    if (d.t === 'pan') setView({ ...d.view, x: d.view.x + e.clientX - d.screen.x, y: d.view.y + e.clientY - d.screen.y })
    else if (d.t === 'marquee') {
      const r = { x: Math.min(p.x, d.start.x), y: Math.min(p.y, d.start.y), w: Math.abs(dx), h: Math.abs(dy) }
      setPreview({ marquee: r })
      const inside = [...scene.nodes.filter(n => (n.sym.container ? contains(r, n.rect) : intersects(r, n.rect))).map(n => n.id), ...scene.shapes.filter(s => contains(r, s)).map(s => s.id)]
      ui.select([...new Set([...d.base, ...inside])])
    } else if (d.t === 'move') {
      const all = new Set(d.rects.keys()), first = d.rects.get(d.hit) ?? boundsOf(d.rects.values())!
      const lockX = e.shiftKey && Math.abs(dy) > Math.abs(dx), lockY = e.shiftKey && !lockX
      const g = guidesFor({ ...first, x: first.x + dx, y: first.y + dy }, all, e.ctrlKey || e.metaKey)
      d.dx = lockX ? 0 : Math.round(dx + g.dx); d.dy = lockY ? 0 : Math.round(dy + g.dy); d.copy = e.altKey
      const o = d.ids.length === 1 ? byId.get(d.ids[0]!) : undefined
      const c = o && !o.sym.container && !ws.repo.cxosFrom(o.id).length && !ws.repo.cxosTo(o.id).length ? edgeAt(center({ ...first, x: first.x + d.dx, y: first.y + d.dy })) : undefined
      setPreview({ override: new Map([...d.rects].map(([id, r]) => [id, { ...r, x: r.x + d.dx, y: r.y + d.dy }])), guides: g.guides, insert: c && insertable(c, o!.def.type) ? c.id : undefined })
    } else if (d.t === 'resize') {
      const r = { ...d.rect }, h = d.handle, fixed = e.shiftKey && !h.match(/^[nsew]$/)
      if (h.includes('e')) r.w += dx; if (h.includes('s')) r.h += dy
      if (h.includes('w')) { r.x += dx; r.w -= dx } if (h.includes('n')) { r.y += dy; r.h -= dy }
      if (fixed) { const k = Math.max(r.w / d.rect.w, r.h / d.rect.h); const w = d.rect.w * k, hh = d.rect.h * k; if (h.includes('w')) r.x = d.rect.x + d.rect.w - w; if (h.includes('n')) r.y = d.rect.y + d.rect.h - hh; r.w = w; r.h = hh }
      const min = 14
      if (r.w < min) { if (h.includes('w')) r.x -= min - r.w; r.w = min } if (r.h < min) { if (h.includes('n')) r.y -= min - r.h; r.h = min }
      d.next = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }
      setPreview({ override: new Map([[d.target, d.next]]) })
    } else if (d.t === 'link') {
      const t = nodeAt(p, new Set([d.from.id])) ?? (d.from.sym.container ? nodeAt(p, new Set([d.from.id]), true) : undefined), ok = !!t && connectable(d.from, t)
      setPreview({ link: { from: portOf(d.from.rect, d.side), to: p, target: t?.id, ok: !t || ok, ...(t && !ok ? { hint: 'These cannot be connected here' } : {}) } })
    } else if (d.t === 'relink') {
      const other = d.end === 'src' ? d.edge.basis.t : d.edge.basis.s, t = nodeAt(p, new Set([other.id])), ok = !!t && connectable(other, t)
      setPreview({ link: { from: d.end === 'src' ? d.edge.points.at(-1)! : d.edge.points[0]!, to: p, target: t?.id, ok: !t || ok } })
    } else if (d.t === 'segment') { d.bends = dragSegment(d.edge.points, d.i, dx, dy); setPreview({ bends: new Map([[d.edge.id, d.bends]]) }) }
    else if (d.t === 'room') {
      const axis = Math.abs(dx) > Math.abs(dy) ? 'x' as const : 'y' as const, amount = Math.round((axis === 'x' ? dx : dy) / 5) * 5, from = d.start[axis]
      setPreview({ room: { axis, from, amount }, override: new Map(scene.nodes.filter(n => n.occ[axis] >= from).map(n => [n.id, { x: n.occ.x + (axis === 'x' ? amount : 0), y: n.occ.y + (axis === 'y' ? amount : 0), w: n.occ.w, h: n.occ.h }])) })
    }
  }

  const up = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId); if (touches.current.size < 2) pinch.current = undefined
    const d = drag.current, p = at(e)
    drag.current = undefined
    if (!d) return
    setPreview({})
    if (d.t === 'marquee' && !d.moved) { ui.select([]); if (ui.get().focus) ui.set({ focus: undefined }); return }
    if (d.t === 'pan' && !d.moved && e.pointerType === 'touch') { ui.select([]); return }
    if (d.t === 'move') {
      if (!d.moved) { if (d.solo) ui.select([d.hit]); return }
      if (!d.dx && !d.dy) return
      if (d.copy) { copy(ws); const b = boundsOf(d.ids.map(id => d.rects.get(id)!))!; pasteInto(ws, modelId, 'occurrence', undefined, { x: b.x + d.dx, y: b.y + d.dy }); return }
      const target = preview.insert
      if (target) ws.run('Inserted into connection', d2 => insertOnConnection(d2, { cxoId: target, symbol: byId.get(d.ids[0]!)!.occ.symbol, occId: d.ids[0]! }, ws.ctx()))
      else ws.run('Moved', d2 => { moveOccurrences(d2, { ids: d.ids, dx: d.dx, dy: d.dy }); return true })
    } else if (d.t === 'resize' && d.moved) ws.run('Resized', d2 => { resizeOccurrence(d2, { id: d.target, ...d.next }); return true })
    else if (d.t === 'segment' && d.moved) ws.run('Moved line', d2 => { d2.set(d.edge.id, 'points', d.bends.map(q => ({ x: Math.round(q.x), y: Math.round(q.y) }))); return true })
    else if (d.t === 'room' && d.moved && preview.room?.amount) { ws.run(preview.room.amount > 0 ? 'Added space' : 'Removed space', d2 => { makeRoom(d2, modelId, preview.room!.axis, preview.room!.from, preview.room!.amount); return true }); setRoomMode(false) }
    else if (d.t === 'relink' && d.moved) { const other = d.end === 'src' ? d.edge.basis.t : d.edge.basis.s, t = nodeAt(p, new Set([other.id])); if (t) { const id = ws.run('Reconnected', d2 => reconnect(d2, { cxoId: d.edge.id, end: d.end, occId: t.id })); if (id) ui.select([id]) } }
    else if (d.t === 'link') {
      const from = d.from, all = nextSymbols(ws, model, from.def.type, from.id)
      if (!d.moved) { setMenu({ x: e.clientX, y: e.clientY, items: symbolItems(all.main, s => append(from.id, s, d.side), all.all) }); return }
      const t = nodeAt(p, new Set([from.id])) ?? (from.sym.container ? nodeAt(p, new Set([from.id]), true) : undefined)
      if (t) { const id = ws.run('Connected', d2 => connect(d2, { modelId, srcOcc: from.id, dstOcc: t.id })); if (id) ui.select([id]) }
      else {
        const make = (symbol: string) => {
          const at2 = snapPoint(p, symbolOf(symbol).w, symbolOf(symbol).h)
          const id = ws.run(`Added ${lower(symbolOf(symbol).name)}`, d2 => { const o = placeObject(d2, { modelId, symbol, ...at2 }, ws.ctx()); connect(d2, { modelId, srcOcc: from.id, dstOcc: o }); return o })
          if (id) { ui.select([id]); setSeed(undefined); if (symbolOf(symbol).type !== 'rule') ui.set({ editing: id }) }
        }
        setMenu({ x: e.clientX, y: e.clientY, items: symbolItems(all.main, make, all.all) })
      }
    }
  }
  const symbolItems = (main: { id: string; name: string }[], run: (s: string) => void, all: { id: string; name: string }[]): MenuEntry[] => {
    const item = (s: { id: string; name: string }) => ({ label: s.name, icon: <SymbolThumb symbol={s.id} w={26} h={16} />, run: () => run(s.id) })
    const rest = all.filter(s => !main.some(m => m.id === s.id))
    return [{ heading: 'Add and connect' }, ...main.map(item), rest.length > 0 && 'line', rest.length > 0 && { label: 'More symbols', items: rest.map(item) }]
  }

  // ---- presence --------------------------------------------------------------------------------------------------
  const sent = useRef(0)
  const sendPointer = (p: Point) => { const now = Date.now(); if (ws.peers.length && now - sent.current > 80) { sent.current = now; ws.presence({ modelId, selection: ui.get().selection, x: Math.round(p.x), y: Math.round(p.y) }) } }
  useEffect(() => { ws.presence({ modelId, selection }) }, [selection, modelId, status])

  // ---- wheel, keys, clipboard ------------------------------------------------------------------------------------
  const wheel = useLatest((e: WheelEvent) => {
    if ((e.target as Element).closest('.canvas-ui')) return
    e.preventDefault()
    const r = host.current!.getBoundingClientRect()
    if (e.ctrlKey || e.metaKey) zoomAt(view.k * Math.exp(-clamp(e.deltaY, -120, 120) * (e.deltaMode ? 0.05 : 0.0045)), { x: e.clientX - r.left, y: e.clientY - r.top })
    else { const m = e.deltaMode ? 24 : 1; setView(o => ({ ...o, x: o.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * m, y: o.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * m })) }
  })
  useEffect(() => { const el = host.current!; el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel) }, [wheel])
  const shifted = useRef(false)
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== host.current) return
    shifted.current = e.shiftKey
    const mod = e.ctrlKey || e.metaKey, one = selection.length === 1 ? selection[0]! : undefined, node = one ? byId.get(one) : undefined
    const say = () => { if (locked) toast(locked, 'error'); return !!locked }
    if (e.key === ' ') setSpace(true)
    else if (e.key === 'Escape') { if (drag.current) { drag.current = undefined; setPreview({}) } else if (placing) ui.set({ placing: undefined }); else if (roomMode) setRoomMode(false); else ui.select([]) }
    else if (mod && e.key.toLowerCase() === 'a') selectAll(ws, modelId)
    else if (mod && e.altKey && e.key.toLowerCase() === 'c') copyFormat(ws)
    else if (mod && e.altKey && e.key.toLowerCase() === 'v') { if (!say()) pasteFormat(ws) }
    else if (mod && e.key.toLowerCase() === 'd') { if (!say()) duplicateSelection(ws, modelId) }
    else if (mod && e.key === '0') fit(); else if (mod && (e.key === '=' || e.key === '+')) zoomAt(view.k * 1.25); else if (mod && e.key === '-') zoomAt(view.k / 1.25)
    else if (mod && e.shiftKey && e.key.toLowerCase() === 'l') { if (!say()) void arrange(ws, modelId) }
    else if (mod || e.altKey) return
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (selection.length && !say()) removeSelection(ws) }
    else if (e.key.startsWith('Arrow')) {
      if (!selection.length) setView(o => ({ ...o, x: o.x + (e.key === 'ArrowLeft' ? 60 : e.key === 'ArrowRight' ? -60 : 0), y: o.y + (e.key === 'ArrowUp' ? 60 : e.key === 'ArrowDown' ? -60 : 0) }))
      else if (!say()) { const n = e.shiftKey ? 1 : 10; nudge(ws, e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0, e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0) }
    } else if (e.key === 'Tab') {
      // Tab walks through the model; with a selected symbol, it adds the usual next one.
      if (!node || locked || e.shiftKey) { const list = scene.nodes.filter(n => !n.sym.container), i = list.findIndex(n => n.id === one), n = list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length]; if (!n || (i < 0 && !list.length)) return; ui.select([n.id]); show(n.rect) }
      else { const s = nextSymbols(ws, model, node.def.type, node.id).main[0]; if (s) append(node.id, s.id) }
    } else if (one && (e.key === 'F2' || e.key === 'Enter')) { if (!say() && (node || ws.repo.as('shape', one))) { setSeed(undefined); ui.set({ editing: one }) } }
    else if (node && e.key.length === 1 && !locked && node.def.type !== 'rule') { setSeed(e.key); ui.set({ editing: one }) }
    else return
    e.preventDefault()
  }
  useEffect(() => {
    const mine = () => document.activeElement === host.current
    const onCopy = (e: ClipboardEvent) => { if (mine() && copy(ws, e.clipboardData)) e.preventDefault() }
    const onCut = (e: ClipboardEvent) => { if (mine() && !ws.lockedBecause(modelId) && copy(ws, e.clipboardData)) { e.preventDefault(); removeSelection(ws) } }
    const onPaste = (e: ClipboardEvent) => {
      if (!mine()) return
      const why = ws.lockedBecause(modelId); if (why) { toast(why, 'error'); return }
      const img = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/')), c = canvas.current!.center()
      if (img) placeFromClipboardImage(ws, modelId, img, c); else pasteInto(ws, modelId, shifted.current ? 'definition' : 'occurrence', e.clipboardData?.getData('text/plain'))
      e.preventDefault()
    }
    const release = (e: KeyboardEvent) => { if (e.key === ' ') setSpace(false) }
    document.addEventListener('copy', onCopy); document.addEventListener('cut', onCut); document.addEventListener('paste', onPaste); document.addEventListener('keyup', release)
    return () => { document.removeEventListener('copy', onCopy); document.removeEventListener('cut', onCut); document.removeEventListener('paste', onPaste); document.removeEventListener('keyup', release) }
  }, [ws, modelId])

  const drop = (e: React.DragEvent) => {
    const p = at(e), symbol = e.dataTransfer.getData('application/x-pd-symbol'), fragment = e.dataTransfer.getData('application/x-pd-fragment'), items = e.dataTransfer.getData('application/x-pd-items')
    e.preventDefault()
    if (symbol) place(p, { symbol }); else if (fragment) place(p, { symbol: '', fragment })
    else if (items) {
      const ids = JSON.parse(items) as Id[]; let n = 0
      for (const id of ids) {
        const x = ws.repo.get(id)
        if (x?.kind === 'model') { const t = nodeAt(p, undefined, true); if (!t) { toast('Drop a model on an object to assign it'); continue } if (x.id !== modelId) ws.run(`Assigned “${label(x)}”`, d => assignModel(d, { ownerId: t.def.id, modelId: x.id })) }
        else if (x?.kind === 'obj') { const s = symbolFor(model.type, x.type, x.symbol); if (s) place({ x: p.x + n * 30, y: p.y + n++ * 80 }, { symbol: s, defId: x.id }); else toast(`“${label(x)}” does not fit into a ${modelType(model.type).name}`, 'error') }
      }
    }
  }

  // ---- drawing ---------------------------------------------------------------------------------------------------
  const roomMode = useUi(s => s.placing?.room === true)
  const setRoomMode = (on: boolean) => { if (!on) ui.set({ placing: undefined }) }
  const area = view.k && size.w ? { x: -view.x / view.k, y: -view.y / view.k, w: size.w / view.k, h: size.h / view.k } : undefined
  const single = selection.length === 1 ? selection[0]! : undefined, node = single ? byId.get(single) : undefined, edge = single ? edgeById.get(single) : undefined, shape = single ? scene.shapes.find(s => s.id === single) : undefined
  const portNode = !locked && !drag.current && !placing && !editing ? (hover && byId.get(hover) && !byId.get(hover)!.sym.container ? byId.get(hover)! : node && (!node.sym.container || node.occ.symbol === 'bpmnPool') ? node : undefined) : undefined
  const marks = diff?.modelId === modelId ? diff.diff.marks : undefined
  const issueMap = useMemo(() => { const m = new Map<string, string>(); if (panel === 'issues') for (const i of issues) if (i.modelId === modelId) for (const id of i.ids) if (m.get(id) !== 'error') m.set(id, i.severity); return m }, [issues, panel, modelId])
  const heatMap = heat?.modelId === modelId ? heat.values : undefined
  const selRects = selection.map(id => byId.get(id)?.rect ?? scene.shapes.find(s => s.id === id)).filter((r): r is Rect | ShapeEntity => !!r)
  const box = boundsOf(selRects), k = view.k || 1, still = !preview.override && !preview.bends && !preview.marquee && !preview.link && !drag.current?.moved
  const around = still && (box || edge) ? scene.nodes.filter(n => !n.sym.container && !chosen.has(n.id) && (!area || (n.rect.x < area.x + area.w && n.rect.x + n.rect.w > area.x && n.rect.y < area.y + area.h && n.rect.y + n.rect.h > area.y))).map(n => toScreen(n.rect)) : []
  const editNode = editing ? byId.get(editing) : undefined, editShape = editing ? scene.shapes.find(s => s.id === editing) : undefined

  return (
    <div ref={host} className={`canvas ${showGrid && k > 0.45 ? 'grid' : ''} ${space ? 'panning' : ''} ${placing ? 'placing' : ''}`} tabIndex={0} role="application" aria-label={`Diagram ${label(model)}`} data-model={modelId}
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${20 * k}px ${20 * k}px` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = undefined; touches.current.clear(); pinch.current = undefined; setPreview({}) }} onPointerLeave={() => { setHover(undefined); setGhost(undefined) }}
      onKeyDown={keys} onDragOver={e => { if ([...e.dataTransfer.types].some(t => t.startsWith('application/x-pd-'))) e.preventDefault() }} onDrop={drop}
      onDoubleClick={e => { if ((e.target as Element).closest('.canvas-ui')) return; const id = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-id]')?.getAttribute('data-id'); if (!id) return; if (locked) { toast(locked, 'error'); return } if (byId.has(id) || ws.repo.as('shape', id)?.shape !== undefined) { if (ws.repo.as('shape', id)?.shape === 'image') return; setSeed(undefined); ui.set({ editing: id }) } }}
      onContextMenu={e => { if ((e.target as Element).closest('.canvas-ui')) return; e.preventDefault(); const id = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-id]')?.getAttribute('data-id'); if (id && !chosen.has(id)) ui.select([id]); if (!id) ui.select([]); setMenu({ x: e.clientX, y: e.clientY, items: contextMenu(ws, model, at(e), { append, rename: x => { setSeed(undefined); ui.set({ editing: x }) }, fit, locked }) }) }}>
      <svg width="100%" height="100%" aria-hidden="true">
        {!!view.k && <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <SceneView scene={scene} view={scene.nodes.length > 250 ? area : undefined} selected={chosen} editing={editing} {...(spotlight ? { faded: (id: string) => !spotlight.has(id) } : {})} {...(marks ? { mark: (id: string) => marks.get(id) } : {})} {...(heatMap ? { heat: (id: string) => heatMap.get(id) } : {})} {...(issueMap.size ? { issue: (id: string) => issueMap.get(id) } : {})} />
          {selection.map(id => { const r = byId.get(id)?.rect ?? scene.shapes.find(s => s.id === id); return r && <rect key={id} className="sel" x={r.x - 4 / k} y={r.y - 4 / k} width={r.w + 8 / k} height={r.h + 8 / k} rx={3 / k} strokeWidth={1.6 / k} /> })}
          {ws.peers.filter(q => q.modelId === modelId).flatMap(q => (q.selection ?? []).map(id => { const r = byId.get(id)?.rect; return r && <rect key={q.id + id} x={r.x - 6 / k} y={r.y - 6 / k} width={r.w + 12 / k} height={r.h + 12 / k} rx={4 / k} fill="none" stroke={toneOf(q.userId)} strokeWidth={2 / k} pointerEvents="none" /> }))}
          {still && !locked && (node || shape) && !editing && HANDLES.map(h => { const r = (node?.rect ?? shape)!, q = handleAt({ x: r.x - 4 / k, y: r.y - 4 / k, w: r.w + 8 / k, h: r.h + 8 / k }, h); return <rect key={h} data-part={`size:${single}:${h}`} className={`handle ${h}`} x={q.x - 3.5 / k} y={q.y - 3.5 / k} width={7 / k} height={7 / k} strokeWidth={1.3 / k} /> })}
          {edge && !locked && !preview.link && <EdgeHandles e={edge} k={k} />}
          {portNode && still && SIDES.map(s => { const q = portOf(portNode.rect, s, 15 / k); return <g key={s} data-part={`port:${portNode.id}:${s}`} className="port" transform={`translate(${q.x} ${q.y}) scale(${1 / k})`}><circle r={11} fill="transparent" /><circle r={6} className="port-dot" /><path d="M-3 0H3M0 -3V3" /></g> })}
          {preview.insert && <path className="insert-hint" d={edgeById.get(preview.insert)?.d} strokeWidth={5 / k} />}
          {preview.link && <><path className={`link-line ${preview.link.ok ? '' : 'bad'}`} d={`M${preview.link.from.x} ${preview.link.from.y}L${preview.link.to.x} ${preview.link.to.y}`} strokeWidth={1.8 / k} />{preview.link.target && (() => { const r = byId.get(preview.link.target)!.rect; return <rect className={`link-target ${preview.link.ok ? '' : 'bad'}`} x={r.x - 5} y={r.y - 5} width={r.w + 10} height={r.h + 10} rx={8} strokeWidth={2.4 / k} /> })()}</>}
          {preview.guides?.map((g, i) => <path key={i} className="guide" strokeWidth={1 / k} d={g.axis === 'x' ? `M${g.at} ${g.from}V${g.to}` : `M${g.from} ${g.at}H${g.to}`} />)}
          {preview.marquee && <rect className="marquee" {...{ x: preview.marquee.x, y: preview.marquee.y, width: preview.marquee.w, height: preview.marquee.h }} strokeWidth={1 / k} />}
          {preview.room && area && <rect className="room" {...(preview.room.axis === 'x' ? { x: Math.min(preview.room.from, preview.room.from + preview.room.amount), y: area.y, width: Math.abs(preview.room.amount), height: area.h } : { x: area.x, y: Math.min(preview.room.from, preview.room.from + preview.room.amount), width: area.w, height: Math.abs(preview.room.amount) })} />}
          {placing && ghost && !roomMode && (() => { const s = placing.symbol ? symbolOf(placing.symbol) : { w: 180, h: 70, name: '' }; const c = placing.symbol ? snapPoint(ghost, s.w, s.h) : ghost, over = placing.symbol && !symbolOf(placing.symbol).container ? edgeAt(ghost) : undefined; return <g pointerEvents="none">{over && insertable(over, symbolOf(placing.symbol).type) && <path className="insert-hint" d={over.d} strokeWidth={5 / k} />}<rect className="ghost" x={c.x - s.w / 2} y={c.y - s.h / 2} width={s.w} height={s.h} rx={6} strokeWidth={1.5 / k} /></g> })()}
          {ws.peers.filter(q => q.modelId === modelId && q.x !== undefined).map(q => <g key={q.id} pointerEvents="none" transform={`translate(${q.x} ${q.y}) scale(${1 / k})`} className="peer"><path d="M0 0 4.500 13 7 7.500 12.500 5Z" fill={toneOf(q.userId)} stroke="#fff" /><text x={13} y={17} fill={toneOf(q.userId)} stroke="#fff" strokeWidth={3} paintOrder="stroke" fontSize={11} fontWeight={600}>{q.name}</text></g>)}
        </g>}
      </svg>
      {editNode && <NameEditor key={editNode.id} occId={editNode.id} box={toScreen(editNode.sym.container ? { ...editNode.rect, w: Math.min(260, editNode.rect.w), h: 34 } : editNode.rect)} scale={k} seed={seed} onDone={next => { ui.set({ editing: undefined }); host.current?.focus({ preventScroll: true }); if (next === 'append') { const s = nextSymbols(ws, model, editNode.def.type, editNode.id).main[0]; if (s) flushSync(() => append(editNode.id, s.id)) } }} />}
      {editShape && editShape.shape !== 'image' && <TextEditor key={editShape.id} shape={editShape} box={toScreen(editShape)} scale={k} onDone={() => { ui.set({ editing: undefined }); host.current?.focus({ preventScroll: true }) }} />}
      {still && box && !editing && !menu && !placing && !locked && <MiniBar model={model} box={toScreen(box)} area={size} others={around} node={node} edge={edge} append={append} />}
      {still && !box && edge && !editing && !menu && !locked && <MiniBar model={model} box={toScreen({ ...edge.points[Math.floor((edge.points.length - 1) / 2)]!, w: 1, h: 1 })} area={size} others={around} node={undefined} edge={edge} append={append} />}
      {preview.link?.hint && <div className="canvas-hint canvas-ui">{preview.link.hint}</div>}
      {placing && !roomMode && <div className="canvas-hint canvas-ui">Click to place. Hold Shift to place several, Esc to stop</div>}
      {roomMode && <div className="canvas-hint canvas-ui">Drag right or down to add space, left or up to remove it</div>}
      {!scene.nodes.length && !scene.shapes.length && !locked && !placing && <EmptyModel onStart={() => place({ x: (size.w / 2 - view.x) / k, y: (120 - view.y) / k }, { symbol: startSymbol(model.type) })} type={model.type} />}
      {showMinimap && !!view.k && area && scene.bounds && (scene.bounds.w > area.w || scene.bounds.h > area.h) && <Minimap scene={scene} area={area} onMove={c => setView(o => ({ ...o, x: size.w / 2 - c.x * o.k, y: size.h / 2 - c.y * o.k }))} />}
      <div className="zoom canvas-ui" role="group" aria-label="Zoom"><button aria-label="Zoom out" onClick={() => zoomAt(k / 1.25)}>−</button><button className="zoom-value" data-tip="Fit to window (Ctrl+0)" onClick={() => fit()}>{Math.round(k * 100)}%</button><button aria-label="Zoom in" onClick={() => zoomAt(k * 1.25)}>+</button></div>
      {menu && <Floating at={menu} onClose={() => setMenu(undefined)}><MenuList items={menu.items} onClose={() => { setMenu(undefined); if (!ui.get().editing && !ui.get().dialog) host.current?.focus({ preventScroll: true }) }} /></Floating>}
    </div>
  )
}

export const startSymbol = (type: string): string => ({ epc: 'event', epcLanes: 'event', bpmn: 'bpmnStart', vacd: 'valueChainStart' })[type] ?? (modelType(type).symbols[0] === '*' ? 'function' : modelType(type).symbols.find(s => !symbolOf(s).container && modelType(type).structural.includes(symbolOf(s).type)) ?? modelType(type).symbols[0]!)

function EmptyModel({ onStart, type }: { onStart: () => void; type: string }) {
  const s = symbolOf(startSymbol(type))
  return <div className="empty-model canvas-ui"><button type="button" onClick={onStart}><SymbolThumb symbol={s.id} w={110} h={48} /><strong>Start with {/^[aeio]/i.test(s.name) ? 'an' : 'a'} {s.name.replace(/^(?!BPMN|IT|KPI)./, c => c.toLowerCase())}</strong></button><p>Or drag symbols from the left, and existing objects from the explorer.</p></div>
}

function EdgeHandles({ e, k }: { e: SceneEdge; k: number }) {
  const pts = e.points
  return (
    <g>
      {pts.slice(1).map((b, i) => { const a = pts[i]!; const l = Math.hypot(a.x - b.x, a.y - b.y); if (l < 18) return null; const h = Math.abs(a.y - b.y) < 0.5; return <g key={i} data-part={`segment:${e.id}:${i}`} className={h ? 'segment h' : 'segment v'}><path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="transparent" strokeWidth={12 / k} /><rect x={(a.x + b.x) / 2 - (h ? 8 : 3) / k} y={(a.y + b.y) / 2 - (h ? 3 : 8) / k} width={(h ? 16 : 6) / k} height={(h ? 6 : 16) / k} rx={3 / k} strokeWidth={1.3 / k} /></g> })}
      {([['src', pts[0]!], ['dst', pts.at(-1)!]] as const).map(([end, p]) => <circle key={end} data-part={`end:${e.id}:${end}`} className="end-handle" cx={p.x} cy={p.y} r={5 / k} strokeWidth={1.5 / k} />)}
    </g>
  )
}

/** Moves one straight piece of a connection sideways and returns the new bend points. */
function dragSegment(pts: Point[], i: number, dx: number, dy: number): Point[] {
  const a = pts[i]!, b = pts[i + 1]!, h = Math.abs(a.y - b.y) < 0.5
  const shift = (p: Point): Point => (h ? { x: p.x, y: p.y + dy } : { x: p.x + dx, y: p.y })
  const first = i === 0, last = i === pts.length - 2, out: Point[] = pts.slice(1, -1).map(p => ({ ...p }))
  const near = (p: Point, q: Point): Point => { const l = Math.max(1, Math.hypot(q.x - p.x, q.y - p.y)), t = Math.min(22, l / 3) / l; return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t } }
  if (!first) out[i - 1] = shift(a)
  if (!last) out[i] = shift(b)
  // A piece that touches a symbol keeps a short stub there.
  if (first) { const s = near(a, b); out.unshift(s, shift(s)) }
  if (last) { const s = near(b, a); out.push(shift(s), s) }
  return out
}
