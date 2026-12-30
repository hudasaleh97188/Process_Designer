import type { Attrs, AttrValue, Localized, Rect } from './types.ts'

export const isLocalized = (v: unknown): v is Localized => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Text of an attribute in the wanted language, falling back to English, then to any language that has a value. */
export function textOf(v: AttrValue | undefined, locale = 'en'): string {
  if (v === undefined || v === null) return ''
  if (!isLocalized(v)) return String(v)
  return v[locale] || v.en || Object.values(v).find(Boolean) || ''
}

export const nameOf = (e: { attrs: Attrs } | undefined, locale = 'en'): string => (e ? textOf(e.attrs.name, locale) : '')

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
export const snap = (v: number, grid: number): number => (grid > 0 ? Math.round(v / grid) * grid : v)

export function boundsOf(rects: Iterable<Rect>): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const r of rects) {
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h)
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export const contains = (o: Rect, i: Rect): boolean =>
  i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h
export const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
export const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

export const groupBy = <T, K>(items: Iterable<T>, key: (t: T) => K): Map<K, T[]> => {
  const m = new Map<K, T[]>()
  for (const i of items) { const k = key(i); const a = m.get(k); if (a) a.push(i); else m.set(k, [i]) }
  return m
}

/** Case-, accent- and whitespace-insensitive form used for matching names. */
export const normalize = (s: string): string =>
  s.normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export const compareNames = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare

const RTL = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/
export const isRtl = (s: string): boolean => RTL.test(s)

/** For the middle of a sentence: “Function” becomes “function”, while “XOR rule” and “BPMN” stay as they are. */
export const lower = (s: string): string => s.replace(/^\p{Lu}(?=\p{Ll})/u, c => c.toLowerCase())
