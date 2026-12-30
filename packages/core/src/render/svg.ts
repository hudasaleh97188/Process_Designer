import { icons, type IconName } from '../geometry/shapes.ts'
import { wrapText } from '../geometry/text.ts'
import type { Repo } from '../repo/repo.ts'
import type { Id } from '../types.ts'
import { isRtl } from '../util.ts'
import { assignmentAt, buildScene, type Scene, type SceneOptions, type SceneText } from './scene.ts'

export const escapeXml = (s: string): string =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

export const DASH = { solid: '', dash: '7 4', dot: '2 4' } as const
const r1 = (v: number) => Math.round(v * 10) / 10

export const textAttrs = (t: SceneText): { lines: { text: string; x: number; y: number; rtl: boolean }[] } =>
  ({ lines: t.lines.map((text, i) => ({ text, x: t.x, y: t.y + i * t.lineHeight, rtl: isRtl(text) })) })

/** Marker geometry, drawn pointing along +x with the tip at 0,0. */
export const markers: Record<string, { d: string; fill: 'line' | 'paper' | 'none' }> = {
  closed: { d: 'M-9 -4.500 0 0 -9 4.500Z', fill: 'line' },
  open: { d: 'M-8 -4.500 0 0 -8 4.500', fill: 'none' },
  hollow: { d: 'M-10 -5 0 0 -10 5Z', fill: 'paper' },
  circle: { d: 'M0 0a4 4 0 1 0 -8 0a4 4 0 1 0 8 0Z', fill: 'paper' },
  default: { d: 'M-12 -5 -6 5', fill: 'none' },
  conditional: { d: 'M0 0 -8 -4.500 -16 0 -8 4.500Z', fill: 'paper' },
}
export function markerAt(points: { x: number; y: number }[], end: 'start' | 'end'): { x: number; y: number; angle: number } {
  const [tip, prev] = end === 'end' ? [points[points.length - 1]!, points[points.length - 2]!] : [points[0]!, points[1]!]
  return { x: tip.x, y: tip.y, angle: (Math.atan2(tip.y - prev.y, tip.x - prev.x) * 180) / Math.PI }
}

export interface SvgOptions extends SceneOptions { margin?: number; background?: string | null; title?: string; scene?: Scene }

/** Self-contained SVG document of a model. */
export function renderSvg(repo: Repo, modelId: Id, opts: SvgOptions = {}): string {
  const scene = opts.scene ?? buildScene(repo, modelId, opts)
  const t = scene.template
  const m = opts.margin ?? 20
  const b = scene.bounds ?? { x: 0, y: 0, w: 200, h: 120 }
  const out: string[] = []
  const text = (q: SceneText, fill: string, weight: number, halo = false) => textAttrs(q).lines.map(l =>
    `<text x="${r1(l.x)}" y="${r1(l.y)}" font-size="${q.size}" text-anchor="${q.anchor}" fill="${fill}"${weight > 400 ? ` font-weight="${weight}"` : ''}${l.rtl ? ' direction="rtl"' : ''}${halo ? ' stroke="#ffffff" stroke-width="3.500" paint-order="stroke" stroke-linejoin="round"' : ''}>${escapeXml(l.text)}</text>`).join('')

  const shapesSvg = (behind: boolean) => {
    for (const s of scene.shapes) {
      if ((s.z < 0) !== behind) continue
      const st = s.style ?? {}
      const fill = st.fill ?? (s.shape === 'note' ? '#fff7c9' : s.shape === 'text' ? 'none' : '#f6f7f9')
      const stroke = st.stroke ?? (s.shape === 'note' ? '#d9c55a' : s.shape === 'text' ? 'none' : '#b4bcc6')
      if (s.shape === 'image' && s.src?.startsWith('data:image/')) out.push(`<image x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" href="${escapeXml(s.src)}"/>`)
      else if (s.shape === 'ellipse') out.push(`<ellipse cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" rx="${s.w / 2}" ry="${s.h / 2}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}"/>`)
      else if (s.shape !== 'text' && s.shape !== 'image') out.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="3" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}"/>`)
      if (s.text) out.push(`<g transform="translate(${s.x} ${s.y})">${text(freeText(s.text, s.w, s.h, st.fontSize ?? 13, !!st.bold, st.align ?? 'left', s.shape), st.color ?? '#1b2430', st.bold ? 600 : 400)}</g>`)
    }
  }
  shapesSvg(true)
  const node = (n: Scene['nodes'][number]) => {
    out.push(`<g transform="translate(${r1(n.rect.x)} ${r1(n.rect.y)})">`)
    for (const q of n.shape.paths) {
      const w = q.width ?? n.strokeWidth
      const attrs = q.role === 'body' ? `fill="${escapeXml(n.swatch.fill)}" stroke="${escapeXml(n.swatch.stroke)}"` : q.role === 'line' ? `fill="none" stroke="${escapeXml(n.swatch.stroke)}"`
        : q.role === 'band' ? `fill="${escapeXml(n.swatch.stroke)}" fill-opacity="0.14" stroke="${w ? escapeXml(n.swatch.stroke) : 'none'}"` : `fill="${escapeXml(n.swatch.stroke)}"`
      out.push(`<path d="${q.d}" ${attrs} stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`)
    }
    if (n.sym.icon && n.shape.icon) out.push(iconSvg(n.sym.icon, n.shape.icon.x, n.shape.icon.y, n.shape.icon.size, n.swatch.stroke))
    const l = text(n.label, n.sym.labelBelow ? '#1b2430' : n.swatch.text, n.sym.container ? 600 : n.occ.style?.bold ? 600 : 400, !!n.sym.labelBelow)
    const c = n.shape.label
    out.push(n.labelAngle ? `<g transform="rotate(${n.labelAngle} ${r1(c.x + c.w / 2)} ${r1(c.y + c.h / 2)})">${l}</g>` : l)
    for (const q of n.placements) out.push(text(q, '#4a5563', 400, true))
    if (n.assigned) { const a = assignmentAt(n); out.push(`<g transform="translate(${r1(a.x)} ${r1(a.y)})">${ASSIGNMENT}</g>`) }
    out.push('</g>')
  }
  for (const n of scene.nodes) if (n.sym.container) node(n)
  for (const e of scene.edges) {
    out.push(`<path d="${e.d}" fill="none" stroke="${escapeXml(e.stroke)}" stroke-width="${e.width}"${DASH[e.dash] ? ` stroke-dasharray="${DASH[e.dash]}"` : ''}/>`)
    for (const [kind, end] of [[e.start, 'start'], [e.end, 'end']] as const) {
      const k = markers[kind]
      if (!k) continue
      const a = markerAt(e.points, end)
      out.push(`<path d="${k.d}" transform="translate(${r1(a.x)} ${r1(a.y)}) rotate(${r1(a.angle)})" fill="${k.fill === 'line' ? escapeXml(e.stroke) : k.fill === 'paper' ? '#ffffff' : 'none'}" stroke="${escapeXml(e.stroke)}" stroke-width="${e.width}" stroke-linejoin="round"/>`)
    }
  }
  for (const n of scene.nodes) if (!n.sym.container) node(n)
  for (const e of scene.edges) if (e.label) out.push(`<text x="${r1(e.label.x)}" y="${r1(e.label.y + 3.500)}" font-size="10.5" text-anchor="middle" fill="#33404e" stroke="#ffffff" stroke-width="4" paint-order="stroke">${escapeXml(e.label.text)}</text>`)
  shapesSvg(false)

  const vb = [b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m].map(r1)
  const bg = opts.background === null ? '' : `<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="${escapeXml(opts.background ?? '#ffffff')}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" width="${vb[2]}" height="${vb[3]}" font-family="${escapeXml(t.font)}">${opts.title ? `<title>${escapeXml(opts.title)}</title>` : ''}${bg}${out.join('')}</svg>`
}

export const ASSIGNMENT = '<rect width="15" height="15" rx="3" fill="#ffffff" stroke="#33404e"/><path d="M4.500 3.500h6v3h-6ZM3 11.500h3.500M8.500 11.500H12M7.500 6.500v2.500M4.750 11.500V9h5.500v2.500" fill="none" stroke="#33404e"/>'

export const iconSvg = (name: IconName, x: number, y: number, size: number, color: string): string => {
  const i = icons[name]
  return `<path d="${i.d}" transform="translate(${r1(x)} ${r1(y)}) scale(${r1((size / 16) * 100) / 100})" ${i.solid ? `fill="${escapeXml(color)}"` : `fill="none" stroke="${escapeXml(color)}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"`}/>`
}

/** Layout of free-form text inside its frame. */
export function freeText(text: string, w: number, h: number, size: number, bold: boolean, align: 'left' | 'center' | 'right', kind: string): SceneText {
  const pad = kind === 'text' ? 2 : 8
  const lines = wrapText(text, w - 2 * pad, size, 200, bold)
  const lineHeight = Math.round(size * 1.35)
  const middle = kind === 'rect' || kind === 'ellipse'
  return {
    lines, size, lineHeight, anchor: align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle',
    x: align === 'left' ? pad : align === 'right' ? w - pad : w / 2,
    y: middle ? h / 2 - ((lines.length - 1) * lineHeight) / 2 + size * 0.35 : pad + size,
  }
}
