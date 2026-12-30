import type { ConfigEntity } from '../types.ts'
import type { ColorFamily } from './objects.ts'

export interface Swatch { fill: string; stroke: string; text: string }
export interface Template {
  id: string; name: string
  colors: Record<ColorFamily, Swatch>
  line: string; lineWidth: number; symbolWidth: number; radius: number
  font: string; fontSize: number
}

const FONT = "'IBM Plex Sans', 'IBM Plex Sans Arabic', 'Segoe UI', Arial, sans-serif"
const sw = (fill: string, stroke: string, text = '#1b2430'): Swatch => ({ fill, stroke, text })

const standard: Template = {
  id: 'standard', name: 'Standard', line: '#4a5563', lineWidth: 1.4, symbolWidth: 1.4, radius: 9, font: FONT, fontSize: 12,
  colors: {
    event: sw('#fbe4ec', '#c04f7d'), function: sw('#dcf2e3', '#2d8a57'), rule: sw('#ffffff', '#4a5563'), org: sw('#fff0bf', '#b28704'),
    data: sw('#dff0f6', '#2f7f9f'), it: sw('#dde8fb', '#3c6fc2'), risk: sw('#fddfd6', '#c74a2c'), control: sw('#e8e4fa', '#6957c4'),
    goal: sw('#e8f0d3', '#6a8627'), product: sw('#f5e6d6', '#a2682f'), customer: sw('#f8e2f3', '#ab4898'), neutral: sw('#f1f3f5', '#69747f'), lane: sw('#ffffff', '#8b96a3'),
  },
}
const all = (s: Swatch, lane = s): Template['colors'] => ({
  event: s, function: s, rule: s, org: s, data: s, it: s, risk: s, control: s, goal: s, product: s, customer: s, neutral: s, lane,
})
export const templates: ReadonlyMap<string, Template> = new Map([
  standard,
  { ...standard, id: 'vivid', name: 'Vivid', symbolWidth: 1, colors: {
    event: sw('#c8497a', '#9d2f5b', '#ffffff'), function: sw('#23804c', '#165c35', '#ffffff'), rule: sw('#2f3a47', '#1b2430', '#ffffff'), org: sw('#f2bd1d', '#c39100'),
    data: sw('#23789a', '#155a77', '#ffffff'), it: sw('#2f62b8', '#1f4a92', '#ffffff'), risk: sw('#c2421f', '#932d12', '#ffffff'), control: sw('#5f4cbd', '#46369a', '#ffffff'),
    goal: sw('#5c7620', '#435815', '#ffffff'), product: sw('#965d27', '#71441a', '#ffffff'), customer: sw('#9f3d8c', '#7a2c6b', '#ffffff'), neutral: sw('#5d6874', '#434c56', '#ffffff'), lane: sw('#ffffff', '#69747f'),
  } },
  { ...standard, id: 'mono', name: 'Black and white', line: '#000000', lineWidth: 1.2, symbolWidth: 1.2, colors: all(sw('#ffffff', '#000000', '#000000')) },
  { ...standard, id: 'contrast', name: 'High contrast', line: '#000000', lineWidth: 2.2, symbolWidth: 2.4, fontSize: 13, colors: {
    ...standard.colors, event: sw('#ffd6e6', '#7a0f3f', '#000000'), function: sw('#c9f5d8', '#04502a', '#000000'), org: sw('#ffe680', '#5c4500', '#000000'),
    data: sw('#c4ecfa', '#05475f', '#000000'), it: sw('#cfdfff', '#123a80', '#000000'), risk: sw('#ffcfc0', '#7c1d05', '#000000'), rule: sw('#ffffff', '#000000', '#000000'), lane: sw('#ffffff', '#000000', '#000000'),
  } },
].map(t => [t.id, t]))
export const templateOf = (id: string | undefined): Template => templates.get(id ?? 'standard') ?? standard

/** What a database keeps for its own template: the differences from a built-in one. */
export interface TemplateData { base: string; colors?: Partial<Record<ColorFamily, Partial<Swatch>>>; line?: string; lineWidth?: number; symbolWidth?: number; radius?: number; fontSize?: number }
const HEX = /^#[0-9a-f]{6}$/i
const within = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : or)
/** Built-in template, or one defined in the database. Values that make no sense are replaced by those of the base. */
export function templateFrom(id: string | undefined, config?: ConfigEntity): Template {
  if (config?.type !== 'template') return templateOf(id)
  const d = config.data as TemplateData, base = templateOf(d.base), colors = { ...base.colors }
  for (const f of Object.keys(colors) as ColorFamily[]) { const c = d.colors?.[f]; if (c) for (const k of ['fill', 'stroke', 'text'] as const) if (typeof c[k] === 'string' && HEX.test(c[k])) colors[f] = { ...colors[f], [k]: c[k] } }
  return { ...base, id: config.id, name: config.name, colors, line: typeof d.line === 'string' && HEX.test(d.line) ? d.line : base.line, lineWidth: within(d.lineWidth, 0.5, 5, base.lineWidth), symbolWidth: within(d.symbolWidth, 0.5, 5, base.symbolWidth), radius: within(d.radius, 0, 30, base.radius), fontSize: within(d.fontSize, 8, 24, base.fontSize) }
}
