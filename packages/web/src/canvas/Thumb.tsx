import { memo } from 'react'
import { icons, shapeOf, symbolOf, templateOf, type Template } from '@pd/core'

/** Small picture of a symbol, for palettes, lists and trees. */
export const SymbolThumb = memo(function SymbolThumb({ symbol, w = 40, h = 24, stroke = 1.2, template }: { symbol: string; w?: number; h?: number; stroke?: number; template?: string | Template | undefined }) {
  const s = symbolOf(symbol), t = typeof template === 'object' ? template : templateOf(template), c = t.colors[s.color]
  const tiny = w <= 26 && s.type !== 'rule'
  // Containers are drawn in a compact form; their real size would not be recognisable.
  const [sw, sh] = s.container ? (s.container === 'column' ? [90, 110] : [170, 90]) : [s.w, s.h]
  const k = Math.min((w - 2) / sw, (h - 2) / sh), shape = shapeOf(s.shape, sw, sh, { icon: !!s.icon && !tiny, radius: t.radius })
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="thumb">
      <g transform={`translate(${(w - sw * k) / 2} ${(h - sh * k) / 2}) scale(${k})`} strokeLinejoin="round" strokeLinecap="round">
        {shape.paths.map((p, i) => tiny && p.role === 'line' ? null : <path key={i} d={p.d} fill={p.role === 'body' ? c.fill : p.role === 'line' ? 'none' : c.stroke} {...(p.role === 'band' ? { fillOpacity: 0.14 } : {})} stroke={p.width === 0 ? 'none' : c.stroke} strokeWidth={p.width && p.width > 2 ? stroke * 2 : stroke} vectorEffect="non-scaling-stroke" />)}
        {s.icon && shape.icon && <path d={icons[s.icon].d} transform={`translate(${shape.icon.x} ${shape.icon.y}) scale(${shape.icon.size / 16})`} fill={icons[s.icon].solid ? c.stroke : 'none'} stroke={icons[s.icon].solid ? 'none' : c.stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </g>
    </svg>
  )
})
