import { memo } from 'react'
import { ASSIGNMENT, assignmentAt, DASH, freeText, iconSvg, markerAt, markers, textAttrs, type Scene, type SceneEdge, type SceneNode, type SceneText, type ShapeEntity } from '@pd/core'

const Lines = ({ t, fill, weight = 400, halo }: { t: SceneText; fill: string; weight?: number; halo?: boolean }) => (
  <>{textAttrs(t).lines.map((l, i) => <text key={i} x={l.x} y={l.y} fontSize={t.size} textAnchor={t.anchor} fill={fill} {...(weight > 400 ? { fontWeight: weight } : {})} {...(l.rtl ? { direction: 'rtl' } : {})} {...(halo ? { stroke: '#fff', strokeWidth: 3.5, paintOrder: 'stroke', strokeLinejoin: 'round' as const } : {})}>{l.text}</text>)}</>
)

export const NodeView = memo(function NodeView({ n, faded, mark, heat, issue, editing }: { n: SceneNode; faded?: boolean; mark?: string | undefined; heat?: { t: number; text: string } | undefined; issue?: string | undefined; editing?: boolean }) {
  const c = n.shape.label, halo = !!n.sym.labelBelow
  return (
    <g data-id={n.id} className={`node ${mark ? `mark-${mark}` : ''}`} transform={`translate(${n.rect.x} ${n.rect.y})`} opacity={faded ? 0.16 : undefined}>
      {heat && <rect className="heat" x={-7} y={-7} width={n.rect.w + 14} height={n.rect.h + 14} rx={14} style={{ fill: `var(--heat-${Math.min(5, 1 + Math.floor(heat.t * 5))})` }} />}
      {mark && <rect className="mark" x={-6} y={-6} width={n.rect.w + 12} height={n.rect.h + 12} rx={9} />}
      <rect x={0} y={0} width={n.rect.w} height={n.rect.h} fill="transparent" stroke="none" {...(n.sym.container ? { pointerEvents: 'none' } : {})} />
      {n.shape.paths.map((q, i) => {
        const w = q.width ?? n.strokeWidth, s = n.swatch.stroke
        return <path key={i} d={q.d} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" {...(q.role === 'body' ? { fill: n.swatch.fill, stroke: s } : q.role === 'line' ? { fill: 'none', stroke: s } : q.role === 'band' ? { fill: s, fillOpacity: 0.14, stroke: w ? s : 'none' } : { fill: s })} />
      })}
      {n.sym.icon && n.shape.icon && <g dangerouslySetInnerHTML={{ __html: iconSvg(n.sym.icon, n.shape.icon.x, n.shape.icon.y, n.shape.icon.size, n.swatch.stroke) }} />}
      {!editing && <g transform={n.labelAngle ? `rotate(${n.labelAngle} ${c.x + c.w / 2} ${c.y + c.h / 2})` : undefined}><Lines t={n.label} fill={halo ? '#1b2430' : n.swatch.text} weight={n.sym.container || n.occ.style?.bold ? 600 : 400} halo={halo} /></g>}
      {n.placements.map((p, i) => <Lines key={i} t={p} fill="#4a5563" halo />)}
      {n.assigned > 0 && <g data-assigned="" className="assigned" transform={`translate(${assignmentAt(n).x} ${assignmentAt(n).y})`}><title>{n.assigned === 1 ? 'Open the detail model' : `${n.assigned} detail models`}</title><rect x={-3} y={-3} width={21} height={21} fill="transparent" /><g dangerouslySetInnerHTML={{ __html: ASSIGNMENT }} /></g>}
      {heat && <g className="heat-label" transform={`translate(${n.rect.w / 2} ${-13})`}><text textAnchor="middle" fontSize={11} fontWeight={600} fill="#1b2430" stroke="#fff" strokeWidth={4} paintOrder="stroke">{heat.text}</text></g>}
      {issue && <g className={`issue-mark ${issue}`} transform={`translate(${n.rect.w - 4} -4)`}><circle r={7} /><path d="M0 -3.500V0.800M0 3.300V3.400" /></g>}
    </g>
  )
})

export const EdgeView = memo(function EdgeView({ e, faded, mark, selected }: { e: SceneEdge; faded?: boolean; mark?: string | undefined; selected?: boolean }) {
  const stroke = selected ? 'var(--select)' : mark ? `var(--mark-${mark})` : e.stroke, width = e.width + (selected ? 0.8 : 0)
  return (
    <g data-id={e.id} className="edge" opacity={faded ? 0.16 : undefined}>
      <path d={e.d} className="edge-hit" />
      <path d={e.d} fill="none" stroke={stroke} strokeWidth={mark ? width + 1.5 : width} {...(DASH[e.dash] ? { strokeDasharray: DASH[e.dash] } : {})} />
      {([[e.start, 'start'], [e.end, 'end']] as const).map(([kind, end]) => {
        const k = markers[kind]
        if (!k) return null
        const a = markerAt(e.points, end)
        return <path key={end} d={k.d} transform={`translate(${a.x} ${a.y}) rotate(${a.angle})`} fill={k.fill === 'line' ? stroke : k.fill === 'paper' ? '#fff' : 'none'} stroke={stroke} strokeWidth={width} strokeLinejoin="round" />
      })}
    </g>
  )
})
export const EdgeLabel = memo(function EdgeLabel({ e, faded }: { e: SceneEdge; faded?: boolean }) {
  return e.label ? <text data-id={e.id} className="edge-label" x={e.label.x} y={e.label.y + 3.5} fontSize={10.5} textAnchor="middle" fill="#33404e" stroke="#fff" strokeWidth={4} paintOrder="stroke" opacity={faded ? 0.16 : undefined}>{e.label.text}</text> : null
})
export const ShapeView = memo(function ShapeView({ s, editing }: { s: ShapeEntity; editing?: boolean }) {
  const st = s.style ?? {}
  const fill = st.fill ?? (s.shape === 'note' ? '#fff7c9' : s.shape === 'text' ? 'transparent' : '#f6f7f9'), stroke = st.stroke ?? (s.shape === 'note' ? '#d9c55a' : s.shape === 'text' ? 'none' : '#b4bcc6')
  return (
    <g data-id={s.id} transform={`translate(${s.x} ${s.y})`}>
      {s.shape === 'image' && s.src?.startsWith('data:image/') ? <image width={s.w} height={s.h} href={s.src} /> : s.shape === 'ellipse' ? <ellipse cx={s.w / 2} cy={s.h / 2} rx={s.w / 2} ry={s.h / 2} fill={fill} stroke={stroke} strokeWidth={st.strokeWidth} /> : <rect width={s.w} height={s.h} rx={3} fill={fill} stroke={stroke} strokeWidth={st.strokeWidth} />}
      {!editing && s.text && <Lines t={freeText(s.text, s.w, s.h, st.fontSize ?? 13, !!st.bold, st.align ?? 'left', s.shape)} fill={st.color ?? '#1b2430'} weight={st.bold ? 600 : 400} />}
    </g>
  )
})

export interface Decor { faded?: (id: string) => boolean; mark?: (id: string) => string | undefined; heat?: (id: string) => { t: number; text: string } | undefined; issue?: (id: string) => string | undefined; selected?: Set<string>; editing?: string | undefined }
/** Draws a model in the usual order: areas, connections, symbols, labels, free graphics. */
export function SceneView({ scene, view, faded, mark, heat, issue, selected, editing }: { scene: Scene; view?: { x: number; y: number; w: number; h: number } | undefined } & Decor) {
  const see = (r: { x: number; y: number; w: number; h: number }, pad = 60) => !view || (r.x + r.w + pad > view.x && r.x - pad < view.x + view.w && r.y + r.h + pad > view.y && r.y - pad < view.y + view.h)
  const nodes = scene.nodes.filter(n => see(n.rect))
  const edges = view ? scene.edges.filter(e => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of e.points) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) } return see({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }) }) : scene.edges
  const node = (n: SceneNode) => <NodeView key={n.id} n={n} faded={!!faded?.(n.id)} mark={mark?.(n.id)} heat={heat?.(n.id)} issue={issue?.(n.id)} editing={editing === n.id} />
  const shape = (s: ShapeEntity) => <ShapeView key={s.id} s={s} editing={editing === s.id} />
  const dim = (e: SceneEdge) => !!faded && (faded(e.basis.s.id) || faded(e.basis.t.id))
  return (
    <g fontFamily={scene.template.font}>
      {scene.shapes.filter(s => s.z < 0).map(shape)}
      {nodes.filter(n => n.sym.container).map(node)}
      {edges.map(e => <EdgeView key={e.id} e={e} faded={dim(e)} mark={mark?.(e.id)} selected={!!selected?.has(e.id)} />)}
      {nodes.filter(n => !n.sym.container).map(node)}
      {edges.map(e => e.label && <EdgeLabel key={e.id} e={e} faded={dim(e)} />)}
      {scene.shapes.filter(s => s.z >= 0).map(shape)}
    </g>
  )
}
