import type { Rect } from '../types.ts'

export type ShapeName =
  | 'rect' | 'roundRect' | 'pill' | 'ellipse' | 'orgEllipse' | 'orgEllipseDouble' | 'hexagon' | 'octagon' | 'chevron' | 'chevronStart' | 'interface'
  | 'barRect' | 'doubleRect' | 'document' | 'cylinder' | 'folder' | 'card' | 'diamondWide' | 'page' | 'annotation' | 'taskThick' | 'taskPlus'
  | 'opXor' | 'opAnd' | 'opOr' | 'gwXor' | 'gwAnd' | 'gwOr' | 'gwEvent' | 'gwComplex' | 'circleThin' | 'circleDouble' | 'circleThick'
  | 'laneRow' | 'laneColumn' | 'poolRow' | 'box'

/** `body` is filled and outlined, `line` outlined only, `solid` filled with the outline colour, `band` a tinted header. */
export interface ShapePath { d: string; role: 'body' | 'line' | 'solid' | 'band'; width?: number }
export interface Shape { paths: ShapePath[]; label: Rect; icon?: { x: number; y: number; size: number }; verticalLabel?: boolean }

export const LANE_HEADER = 32
export const BOX_HEADER = 30

const n = (v: number) => String(Math.round(v * 100) / 100)
const p = (...a: (string | number)[]) => a.map(x => (typeof x === 'number' ? n(x) : x)).join(' ')
const poly = (...pts: number[]) => pts.reduce((d, v, i) => d + (i % 2 ? ` ${n(v)}` : `${i ? ' L ' : 'M '}${n(v)}`), '') + ' Z'
const rr = (x: number, y: number, w: number, h: number, r: number) => {
  const q = Math.min(r, w / 2, h / 2)
  return p('M', x + q, y, 'H', x + w - q, 'A', q, q, 0, 0, 1, x + w, y + q, 'V', y + h - q, 'A', q, q, 0, 0, 1, x + w - q, y + h, 'H', x + q, 'A', q, q, 0, 0, 1, x, y + h - q, 'V', y + q, 'A', q, q, 0, 0, 1, x + q, y, 'Z')
}
const ell = (cx: number, cy: number, rx: number, ry: number) => p('M', cx - rx, cy, 'A', rx, ry, 0, 1, 0, cx + rx, cy, 'A', rx, ry, 0, 1, 0, cx - rx, cy, 'Z')
const line = (x1: number, y1: number, x2: number, y2: number) => p('M', x1, y1, 'L', x2, y2)

/** Geometry of a symbol in local coordinates (0,0)–(w,h). Used for canvas, export and thumbnails alike. */
export function shapeOf(name: ShapeName, w: number, h: number, opts: { icon?: boolean; radius?: number } = {}): Shape {
  const r = opts.radius ?? 9
  const iconSize = 15
  const corner = opts.icon ? { icon: { x: 6, y: 6, size: iconSize } } : {}
  // Reserve a column for the corner icon so that the name never runs into it.
  const pad = (l: number, t: number, rgt = l, b = t): Rect => ({ x: l, y: t, w: Math.max(8, w - l - rgt), h: Math.max(8, h - t - b) })
  const withIcon = opts.icon ? pad(24, 4, 10) : pad(8, 4)
  switch (name) {
    case 'rect': return { paths: [{ d: rr(0, 0, w, h, 2), role: 'body' }], label: withIcon, ...corner }
    case 'roundRect': return { paths: [{ d: rr(0, 0, w, h, r), role: 'body' }], label: withIcon, ...corner }
    case 'pill': return { paths: [{ d: rr(0, 0, w, h, h / 2), role: 'body' }], label: pad(opts.icon ? 32 : 16, 4, 16), ...(opts.icon ? { icon: { x: 13, y: h / 2 - iconSize / 2, size: iconSize } } : {}) }
    case 'ellipse': return { paths: [{ d: ell(w / 2, h / 2, w / 2, h / 2), role: 'body' }], label: pad(w * 0.12, h * 0.14) }
    case 'orgEllipse': { const x = w * 0.13; const dy = (h / 2) * Math.sqrt(1 - ((w / 2 - x) / (w / 2)) ** 2)
      return { paths: [{ d: ell(w / 2, h / 2, w / 2, h / 2), role: 'body' }, { d: line(x, h / 2 - dy, x, h / 2 + dy), role: 'line' }], label: { x: x + 5, y: h * 0.12, w: w - 2 * x - 8, h: h * 0.76 } } }
    case 'orgEllipseDouble': { const s = shapeOf('orgEllipse', w, h); return { ...s, paths: [...s.paths, { d: ell(w / 2, h / 2, w / 2 - 4, h / 2 - 4), role: 'line' }] } }
    case 'hexagon': { const c = Math.min(w * 0.14, h * 0.5); return { paths: [{ d: poly(c, 0, w - c, 0, w, h / 2, w - c, h, c, h, 0, h / 2), role: 'body' }], label: pad(c + 1, 4) } }
    case 'octagon': { const c = Math.min(14, h / 3); return { paths: [{ d: poly(c, 0, w - c, 0, w, c, w, h - c, w - c, h, c, h, 0, h - c, 0, c), role: 'body' }], label: opts.icon ? pad(26, 4, 12) : pad(12, 4), ...(opts.icon ? { icon: { x: 9, y: h / 2 - iconSize / 2, size: iconSize } } : {}) } }
    case 'chevron': { const c = Math.min(24, w / 5); return { paths: [{ d: poly(0, 0, w - c, 0, w, h / 2, w - c, h, 0, h, c, h / 2), role: 'body' }], label: { x: c + 5, y: 4, w: w - 2 * c - 8, h: h - 8 } } }
    case 'chevronStart': { const c = Math.min(24, w / 5); return { paths: [{ d: poly(0, 0, w - c, 0, w, h / 2, w - c, h, 0, h), role: 'body' }], label: { x: 9, y: 4, w: w - c - 14, h: h - 8 } } }
    case 'interface': { const o = 9; const c = Math.min(w * 0.14, h * 0.5); return { paths: [{ d: poly(c + o, o, w - c, o, w, h / 2 + o / 2, w - c, h, c + o, h, o, h / 2 + o / 2), role: 'body' }, { d: rr(0, 0, w - o, h - o, r), role: 'body' }], label: { x: 7, y: 3, w: w - o - 14, h: h - o - 6 } } }
    case 'barRect': return { paths: [{ d: rr(0, 0, w, h, 2), role: 'body' }, { d: line(7, 0, 7, h), role: 'line' }, { d: line(w - 7, 0, w - 7, h), role: 'line' }], label: pad(opts.icon ? 30 : 13, 4, 13), ...(opts.icon ? { icon: { x: 12, y: 6, size: iconSize } } : {}) }
    case 'doubleRect': return { paths: [{ d: rr(0, 0, w, h, 2), role: 'body' }, { d: rr(4, 4, w - 8, h - 8, 1), role: 'line' }], label: pad(10, 7) }
    case 'document': { const c = h * 0.13; return { paths: [{ d: p('M', 0, 0, 'H', w, 'V', h - c, 'C', w * 0.75, h - 3 * c, w * 0.62, h - c * 1.6, w / 2, h - c, 'S', w * 0.2, h + c, 0, h - c, 'Z'), role: 'body' }], label: { x: opts.icon ? 24 : 8, y: 3, w: w - (opts.icon ? 32 : 16), h: h - c * 2.4 }, ...corner } }
    case 'cylinder': { const c = Math.min(9, h / 5); return { paths: [{ d: p('M', 0, c, 'A', w / 2, c, 0, 0, 1, w, c, 'V', h - c, 'A', w / 2, c, 0, 0, 1, 0, h - c, 'Z'), role: 'body' }, { d: p('M', 0, c, 'A', w / 2, c, 0, 0, 0, w, c), role: 'line' }], label: { x: 6, y: c * 2, w: w - 12, h: h - c * 3 } } }
    case 'folder': { const t = 9; const tw = w * 0.38; return { paths: [{ d: p('M', 0, 3, 'Q', 0, 0, 3, 0, 'H', tw - 6, 'L', tw, t, 'H', w - 3, 'Q', w, t, w, t + 3, 'V', h - 3, 'Q', w, h, w - 3, h, 'H', 3, 'Q', 0, h, 0, h - 3, 'Z'), role: 'body' }], label: { x: 8, y: t + 2, w: w - 16, h: h - t - 5 } } }
    case 'card': return { paths: [{ d: poly(0, 0, w - 13, 0, w, 13, w, h, 0, h), role: 'body' }, { d: p('M', w - 13, 0, 'V', 13, 'H', w), role: 'line' }], label: pad(9, 4, 14) }
    case 'diamondWide': return { paths: [{ d: poly(w / 2, 0, w, h / 2, w / 2, h, 0, h / 2), role: 'body' }], label: pad(w * 0.2, h * 0.22) }
    case 'page': { const c = Math.min(12, w / 3); return { paths: [{ d: poly(0, 0, w - c, 0, w, c, w, h, 0, h), role: 'body' }, { d: p('M', w - c, 0, 'V', c, 'H', w), role: 'line' }], label: { x: 2, y: h * 0.3, w: w - 4, h: h * 0.6 }, ...(opts.icon ? { icon: { x: 3, y: 4, size: 14 } } : {}) } }
    case 'annotation': return { paths: [{ d: p('M', 0, 0, 'H', w, 'V', h, 'H', 0, 'Z'), role: 'band', width: 0 }, { d: p('M', 14, 0, 'H', 0, 'V', h, 'H', 14), role: 'line' }], label: pad(8, 3) }
    case 'taskThick': return { paths: [{ d: rr(0, 0, w, h, r), role: 'body', width: 3.2 }], label: withIcon, ...corner }
    case 'taskPlus': { const b = 13; const x = w / 2 - b / 2; const y = h - b - 2; return { paths: [{ d: rr(0, 0, w, h, r), role: 'body' }, { d: rr(x, y, b, b, 1), role: 'line', width: 1.1 }, { d: p('M', w / 2, y + 3, 'V', y + b - 3, 'M', x + 3, y + b / 2, 'H', x + b - 3), role: 'line' }], label: { ...withIcon, h: h - b - 6 } } }

    case 'opXor': case 'opAnd': case 'opOr': {
      const c = w / 2; const k = w * 0.2
      const glyph = name === 'opXor' ? p('M', c - k, h / 2 - k, 'L', c + k, h / 2 + k, 'M', c + k, h / 2 - k, 'L', c - k, h / 2 + k)
        : name === 'opAnd' ? p('M', c - k * 1.1, h / 2 + k, 'L', c, h / 2 - k, 'L', c + k * 1.1, h / 2 + k) : p('M', c - k * 1.1, h / 2 - k, 'L', c, h / 2 + k, 'L', c + k * 1.1, h / 2 - k)
      return { paths: [{ d: ell(c, h / 2, w / 2, h / 2), role: 'body' }, { d: glyph, role: 'line', width: 2 }], label: { x: 0, y: 0, w, h } }
    }
    case 'gwXor': case 'gwAnd': case 'gwOr': case 'gwEvent': case 'gwComplex': {
      const c = w / 2; const m = h / 2; const k = w * 0.17
      const body: ShapePath = { d: poly(c, 0, w, m, c, h, 0, m), role: 'body' }
      const mark: ShapePath[] = name === 'gwXor' ? [{ d: p('M', c - k, m - k, 'L', c + k, m + k, 'M', c + k, m - k, 'L', c - k, m + k), role: 'line', width: 2.6 }]
        : name === 'gwAnd' ? [{ d: p('M', c, m - k * 1.3, 'V', m + k * 1.3, 'M', c - k * 1.3, m, 'H', c + k * 1.3), role: 'line', width: 2.6 }]
        : name === 'gwOr' ? [{ d: ell(c, m, k * 1.25, k * 1.25), role: 'line', width: 2.4 }]
        : name === 'gwComplex' ? [{ d: p('M', c, m - k * 1.3, 'V', m + k * 1.3, 'M', c - k * 1.3, m, 'H', c + k * 1.3, 'M', c - k, m - k, 'L', c + k, m + k, 'M', c + k, m - k, 'L', c - k, m + k), role: 'line', width: 2 }]
        : [{ d: ell(c, m, w * 0.27, w * 0.27), role: 'line', width: 1 }, { d: ell(c, m, w * 0.22, w * 0.22), role: 'line', width: 1 }, { d: pentagon(c, m, w * 0.13), role: 'line', width: 1.2 }]
      return { paths: [body, ...mark], label: { x: 0, y: 0, w, h } }
    }
    case 'circleThin': case 'circleDouble': case 'circleThick': {
      const c = w / 2; const m = h / 2; const i = w * 0.27
      const paths: ShapePath[] = [{ d: ell(c, m, c, m), role: 'body', ...(name === 'circleThick' ? { width: 3.4 } : {}) }]
      if (name === 'circleDouble') paths.push({ d: ell(c, m, c - 3.2, m - 3.2), role: 'line' })
      return { paths, label: { x: 0, y: 0, w, h }, ...(opts.icon ? { icon: { x: c - i, y: m - i, size: i * 2 } } : {}) }
    }

    case 'laneRow': case 'poolRow': return { paths: [{ d: rr(0, 0, w, h, 0), role: 'body' }, { d: rr(0, 0, LANE_HEADER, h, 0), role: 'band' }], label: { x: 0, y: 0, w: LANE_HEADER, h }, verticalLabel: true }
    case 'laneColumn': return { paths: [{ d: rr(0, 0, w, h, 0), role: 'body' }, { d: rr(0, 0, w, LANE_HEADER, 0), role: 'band' }], label: { x: 8, y: 2, w: w - 16, h: LANE_HEADER - 4 } }
    case 'box': return { paths: [{ d: rr(0, 0, w, h, r), role: 'body' }], label: { x: 10, y: 4, w: w - 20, h: BOX_HEADER - 6 } }
  }
}
function pentagon(cx: number, cy: number, r: number): string {
  const pts: number[] = []
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5; pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a)) }
  return poly(...pts)
}

export type IconName =
  | 'user' | 'userOut' | 'users' | 'team' | 'gear' | 'hand' | 'mail' | 'mailSolid' | 'script' | 'table' | 'pin' | 'phone' | 'list' | 'book' | 'app' | 'module' | 'server' | 'box'
  | 'target' | 'star' | 'gauge' | 'flag' | 'blocks' | 'warning' | 'shield' | 'scale' | 'law' | 'smile' | 'send' | 'clock' | 'signal' | 'signalSolid' | 'error' | 'errorSolid'
  | 'escalation' | 'escalationSolid' | 'link' | 'linkSolid' | 'terminate' | 'arrowIn' | 'arrowOut' | 'dots'
  | 'loop' | 'parallel' | 'sequential'

/** Glyphs on a 16 × 16 grid. `solid` ones are filled, the others stroked. */
export const icons: Record<IconName, { d: string; solid?: boolean }> = {
  user: { d: 'M8 7.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2.5 14.5c0-3.2 2.4-5 5.500-5s5.500 1.800 5.500 5Z' },
  userOut: { d: 'M6.500 7.500a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM1 14.500c0-3.200 2.400-5 5.500-5 1.600 0 3 .5 4 1.400M11 13h4.500M13.500 11l2 2-2 2' },
  users: { d: 'M6 7.500a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600ZM.8 14c0-3 2.200-4.700 5.200-4.700S11.200 11 11.200 14ZM10.500 2.200a2.700 2.700 0 0 1 0 5.200M12.500 9.700c1.700.7 2.700 2.200 2.700 4.300' },
  team: { d: 'M8 6a2.200 2.200 0 1 0 0-4.400A2.200 2.200 0 0 0 8 6ZM3 8a1.700 1.700 0 1 0 0-3.400A1.700 1.700 0 0 0 3 8ZM13 8a1.700 1.700 0 1 0 0-3.400A1.700 1.700 0 0 0 13 8ZM4.200 14c0-3 1.500-5 3.800-5s3.800 2 3.800 5ZM.8 13c0-2 .8-3 2.200-3M15.200 13c0-2-.8-3-2.200-3' },
  gear: { d: 'M8 10.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM8 1v2.200M8 12.800V15M1 8h2.200M12.800 8H15M3.050 3.050l1.550 1.550M11.400 11.400l1.550 1.550M3.050 12.950l1.550-1.550M11.400 4.600l1.550-1.550' },
  hand: { d: 'M2 9.500 5 5.500h5.500a1.100 1.100 0 0 1 0 2.200H8M8.500 7.700h5a1 1 0 0 1 0 2H9.500M9.700 9.700h3.100a1 1 0 0 1 0 2H9.500M9.500 11.700h2.200a.9.9 0 0 1 0 1.800H5L2 12.500' },
  mail: { d: 'M1.500 3.500h13v9h-13ZM1.500 3.500 8 9l6.500-5.500' },
  mailSolid: { d: 'M1.500 3h13L8 8.300ZM1.500 4.600 8 10l6.500-5.400V13h-13Z', solid: true },
  script: { d: 'M4.500 1.500H13c-3 2.500-3 4 0 6.500s3 4 0 6.500H4.500c3-2.500 3-4 0-6.500s-3-4 0-6.500ZM5.500 4.500h5M6.500 8h5M8 11.500h5' },
  table: { d: 'M1.500 2.500h13v11h-13ZM1.500 6h13M1.500 9.700h13M5.500 6v7.500' },
  pin: { d: 'M8 14.500C5 11 3 8.700 3 6.200a5 5 0 0 1 10 0c0 2.500-2 4.800-5 8.300ZM8 8a1.800 1.800 0 1 0 0-3.600A1.800 1.800 0 0 0 8 8Z' },
  phone: { d: 'M3 1.500h2.800l1.400 3.700-1.700 1.300a9 9 0 0 0 4 4l1.300-1.700 3.700 1.400V13c0 .8-.7 1.500-1.500 1.500C6.600 14.500 1.500 9.400 1.500 3c0-.8.7-1.500 1.500-1.500Z' },
  list: { d: 'M3 1.500h10v13H3ZM5.500 4.500h5M5.500 7h5M5.500 9.500h5M5.500 12h5' },
  book: { d: 'M8 3.500C6.500 2.300 4.300 2 1.500 2v11c2.800 0 5 .3 6.500 1.500 1.500-1.200 3.700-1.500 6.500-1.500V2c-2.800 0-5 .3-6.500 1.500ZM8 3.500v11' },
  app: { d: 'M1.500 2.500h13v11h-13ZM1.500 5.500h13M3.500 4h.01M5.500 4h.01' },
  module: { d: 'M8 1.500 14 5v6l-6 3.500L2 11V5ZM2 5l6 3.500L14 5M8 8.500v6' },
  server: { d: 'M2 2h12v5H2ZM2 9h12v5H2ZM4.500 4.500h.01M4.500 11.500h.01M7.500 4.500H12M7.500 11.500H12' },
  box: { d: 'M2 4.500 8 1.500l6 3v7l-6 3-6-3ZM2 4.500l6 3 6-3M8 7.500v7M5 3l6 3' },
  target: { d: 'M8 14.500a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM8 11.300a3.300 3.300 0 1 0 0-6.600 3.300 3.300 0 0 0 0 6.600ZM8 8.300a.3.3 0 1 0 0-.6.3.3 0 0 0 0 .6Z' },
  star: { d: 'm8 1.500 2 4.300 4.700.6-3.500 3.200.9 4.700L8 12l-4.100 2.300.9-4.700L1.300 6.400 6 5.800Z' },
  gauge: { d: 'M2.500 13a7 7 0 1 1 11 0ZM8 10.500 11 6' },
  flag: { d: 'M3 15V1.500M3 2.500h9.500L10.500 6l2 3.500H3' },
  blocks: { d: 'M1.500 1.500h5.500V7H1.500ZM9 1.500h5.500V7H9ZM1.500 9H7v5.500H1.500ZM9 9h5.500v5.500H9Z' },
  warning: { d: 'M8 1.800 15 14H1ZM8 6v4M8 12h.01' },
  shield: { d: 'M8 1.500 13.500 3.500V8c0 3.500-2.500 5.500-5.500 6.500C5 13.500 2.500 11.500 2.500 8V3.500ZM5.500 8l2 2 3.500-4' },
  scale: { d: 'M8 1.500V14M4.500 14h7M2 4h12M4 4 1.500 9.500h5ZM12 4 9.500 9.500h5Z' },
  law: { d: 'M2 14.500h12M3 6h10M8 1.500 14 5H2ZM4 6.500V12M8 6.500V12M12 6.500V12M3 12.500h10' },
  smile: { d: 'M8 14.500a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM5 9.500c.7 1.300 1.700 2 3 2s2.300-.7 3-2M6 6h.01M10 6h.01' },
  send: { d: 'M14.500 1.500 1.500 6.500l5 2 2 5.500ZM6.500 8.500l3-3' },
  clock: { d: 'M8 14.500a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM8 4v4.200l3 1.600' },
  signal: { d: 'M8 2 14.500 13h-13Z' }, signalSolid: { d: 'M8 2 14.500 13h-13Z', solid: true },
  error: { d: 'M2 13.500 6 3l4 5.500L14 2.500 10 13 6 7.500Z' }, errorSolid: { d: 'M2 13.500 6 3l4 5.500L14 2.500 10 13 6 7.500Z', solid: true },
  escalation: { d: 'M8 1.500 13 14 8 9.500 3 14Z' }, escalationSolid: { d: 'M8 1.500 13 14 8 9.500 3 14Z', solid: true },
  link: { d: 'M1.500 6H8V3l6.500 5L8 13v-3H1.500Z' }, linkSolid: { d: 'M1.500 6H8V3l6.500 5L8 13v-3H1.500Z', solid: true },
  terminate: { d: 'M8 14.500a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13Z', solid: true },
  arrowIn: { d: 'M2 6.500h6V4l5 4-5 4V9.500H2Z' }, arrowOut: { d: 'M2 6.500h6V4l5 4-5 4V9.500H2Z', solid: true },
  dots: { d: 'M3 8h.01M8 8h.01M13 8h.01' },
  loop: { d: 'M5 13.500a5.500 5.500 0 1 1 6 0M5 10v3.500H1.500' },
  parallel: { d: 'M4 2.500v11M8 2.500v11M12 2.500v11' }, sequential: { d: 'M2.500 4h11M2.500 8h11M2.500 12h11' },
}

/** Symbols whose outline is not a rectangle: connection ends must be clipped to it. */
export function outlineInset(name: ShapeName): 'rect' | 'ellipse' | 'diamond' {
  if (name === 'ellipse' || name === 'orgEllipse' || name === 'orgEllipseDouble' || name.startsWith('circle') || name.startsWith('op')) return 'ellipse'
  if (name.startsWith('gw') || name === 'diamondWide') return 'diamond'
  return 'rect'
}
