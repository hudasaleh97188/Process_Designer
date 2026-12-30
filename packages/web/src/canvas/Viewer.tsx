import { useEffect, useMemo, useRef, useState } from 'react'
import { buildScene, clamp, type Id, type Point, type Repo } from '@pd/core'
import { useSize } from '../lib/hooks.ts'
import { SceneView, type Decor } from './SceneView.tsx'

/** Read-only picture of a model with zoom and pan. */
export function Viewer({ repo, modelId, locale, onPick, picked, decor = {}, label }: { repo: Repo; modelId: Id; locale: string; onPick?: (id: Id | undefined, assignment: boolean) => void; picked?: Id | undefined; decor?: Decor; label: string }) {
  const host = useRef<HTMLDivElement>(null), size = useSize(host), scene = useMemo(() => buildScene(repo, modelId, { locale }), [repo, modelId, locale])
  const [view, setView] = useState({ x: 0, y: 0, k: 0 }), drag = useRef<{ from: Point; view: typeof view; moved: boolean } | undefined>(undefined), pts = useRef(new Map<number, Point>()), pinch = useRef(0)
  const fit = () => { const b = scene.bounds, { w, h } = size; if (!b || !w) return; const k = clamp(Math.min((w - 48) / b.w, (h - 48) / b.h), 0.05, 1.2); setView({ k, x: w / 2 - (b.x + b.w / 2) * k, y: h / 2 - (b.y + b.h / 2) * k }) }
  useEffect(fit, [scene, size.w > 0, size.h > 0])
  const zoom = (f: number, p: Point = { x: size.w / 2, y: size.h / 2 }) => setView(o => { const k = clamp(o.k * f, 0.05, 5); return { k, x: p.x - ((p.x - o.x) / o.k) * k, y: p.y - ((p.y - o.y) / o.k) * k } })
  useEffect(() => { const el = host.current!, w = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0045), { x: e.clientX - r.left, y: e.clientY - r.top }); else setView(o => ({ ...o, x: o.x - e.deltaX, y: o.y - e.deltaY })) }; el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w) }, [size.w])
  const r = scene.nodes.find(n => n.id === picked)?.rect
  return (
    <div ref={host} className="canvas viewer" tabIndex={0} role="img" aria-label={label}
      onPointerDown={e => { if ((e.target as Element).closest('.canvas-ui')) return; pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch.current = 0; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { from: { x: e.clientX, y: e.clientY }, view, moved: false } }}
      onPointerMove={e => { if (!pts.current.has(e.pointerId)) return; pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); const l = [...pts.current.values()]; if (l.length === 2) { const d = Math.hypot(l[0]!.x - l[1]!.x, l[0]!.y - l[1]!.y), b = host.current!.getBoundingClientRect(); if (pinch.current) zoom(d / pinch.current, { x: (l[0]!.x + l[1]!.x) / 2 - b.left, y: (l[0]!.y + l[1]!.y) / 2 - b.top }); pinch.current = d; if (drag.current) drag.current.moved = true; return } const d = drag.current; if (!d) return; const dx = e.clientX - d.from.x, dy = e.clientY - d.from.y; if (!d.moved && Math.hypot(dx, dy) < 5) return; d.moved = true; setView({ ...d.view, x: d.view.x + dx, y: d.view.y + dy }) }}
      onPointerUp={e => { pts.current.delete(e.pointerId); const d = drag.current; drag.current = undefined; if (!d || d.moved || !onPick) return; const el = document.elementFromPoint(e.clientX, e.clientY), g = el?.closest('[data-id]')?.getAttribute('data-id'); onPick(g ?? undefined, !!el?.closest('[data-assigned]')) }} onPointerCancel={e => { pts.current.delete(e.pointerId); drag.current = undefined }}>
      <svg width="100%" height="100%" aria-hidden="true">{!!view.k && <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}><SceneView scene={scene} {...decor} />{r && <rect className="sel" x={r.x - 5} y={r.y - 5} width={r.w + 10} height={r.h + 10} rx={4} strokeWidth={2} />}</g>}</svg>
      <div className="zoom canvas-ui" role="group" aria-label="Zoom"><button aria-label="Zoom out" onClick={() => zoom(0.8)}>−</button><button className="zoom-value" data-tip="Fit to window" onClick={fit}>{Math.round(view.k * 100)}%</button><button aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button></div>
    </div>
  )
}
