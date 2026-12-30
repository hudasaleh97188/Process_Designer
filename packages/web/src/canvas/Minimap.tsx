import { boundsOf, type Point, type Rect, type Scene } from '@pd/core'

export function Minimap({ scene, area, onMove }: { scene: Scene; area: Rect; onMove: (c: Point) => void }) {
  const b = scene.bounds!, pad = Math.max(b.w, b.h) * 0.02, all = boundsOf([{ x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad }, area])!, W = 168, H = 112, k = Math.min(W / all.w, H / all.h)
  const go = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); onMove({ x: (e.clientX - r.left) / k + all.x, y: (e.clientY - r.top) / k + all.y }) }
  return (
    <svg className="minimap canvas-ui" width={all.w * k} height={all.h * k} aria-hidden="true" onPointerDown={e => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); go(e) }} onPointerMove={e => { if (e.buttons) { e.stopPropagation(); go(e) } }}>
      <g transform={`scale(${k}) translate(${-all.x} ${-all.y})`}>
        {scene.nodes.map(n => <rect key={n.id} x={n.rect.x} y={n.rect.y} width={n.rect.w} height={n.rect.h} fill={n.sym.container ? 'none' : n.swatch.fill} stroke={n.swatch.stroke} strokeWidth={1 / k} />)}
        <rect className="minimap-view" x={area.x} y={area.y} width={area.w} height={area.h} strokeWidth={1.5 / k} />
      </g>
    </svg>
  )
}
