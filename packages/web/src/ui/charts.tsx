import { useState } from 'react'
import { plural } from '../lib/hooks.ts'

/** Column chart of how often values fall into each range. One series, so the heading names it. */
export function Histogram({ bins, format, unit }: { bins: { from: number; to: number; count: number }[]; format: (n: number) => string; unit: string }) {
  const [at, setAt] = useState(-1), W = 340, H = 150, L = 34, B = 22, T = 8, max = Math.max(1, ...bins.map(b => b.count))
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find(s => max / s <= 4) ?? Math.ceil(max / 4), top = Math.ceil(max / step) * step
  const slot = (W - L - 6) / Math.max(1, bins.length), bw = Math.min(24, slot - 2), y = (n: number) => T + (H - T - B) * (1 - n / top), total = bins.reduce((s, b) => s + b.count, 0)
  const hit = bins[at]
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Distribution of ${total} values between ${format(bins[0]?.from ?? 0)} and ${format(bins.at(-1)?.to ?? 0)}`} onPointerLeave={() => setAt(-1)}>
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map(n => <g key={n}><line x1={L} x2={W - 4} y1={y(n)} y2={y(n)} className={n ? 'grid' : 'axis'} /><text x={L - 6} y={y(n) + 3.5} textAnchor="end">{n.toLocaleString('en-US')}</text></g>)}
        {bins.map((b, i) => { const x = L + i * slot + (slot - bw) / 2, h = y(0) - y(b.count), r = Math.min(4, h, bw / 2); return <g key={i} onPointerEnter={() => setAt(i)}><rect x={L + i * slot} y={T} width={slot} height={H - T - B} fill="transparent" />{b.count > 0 && <path className={`bar ${at === i ? 'on' : ''}`} d={`M${x} ${y(0)}V${y(b.count) + r}Q${x} ${y(b.count)} ${x + r} ${y(b.count)}H${x + bw - r}Q${x + bw} ${y(b.count)} ${x + bw} ${y(b.count) + r}V${y(0)}Z`} />}</g> })}
        {bins.length > 0 && <><text x={L} y={H - 6}>{format(bins[0]!.from)}</text><text x={W - 4} y={H - 6} textAnchor="end">{format(bins.at(-1)!.to)}</text></>}
      </svg>
      {hit && <figcaption className="chart-tip" style={{ left: `${((L + (at + 0.5) * slot) / W) * 100}%` }}><strong>{plural(hit.count, unit)}</strong> {format(hit.from)} to {format(hit.to)}</figcaption>}
    </figure>
  )
}
