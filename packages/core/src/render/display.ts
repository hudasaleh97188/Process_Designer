import { attributeTypes, formatDuration } from '../method/attributes.ts'
import type { AttrValue } from '../types.ts'
import { textOf } from '../util.ts'

/** Attribute value as shown to people. */
export function displayValue(attrId: string, v: AttrValue | undefined, locale = 'en'): string {
  if (v === undefined || v === null || v === '') return ''
  const t = attributeTypes.get(attrId)
  switch (t?.type) {
    case 'enum': return t.values?.find(x => x.id === v)?.name ?? String(v)
    case 'duration': return formatDuration(Number(v))
    case 'percent': return `${Number(v)} %`
    case 'bool': return v ? 'Yes' : 'No'
    case 'money': case 'number': return Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })
    default: return textOf(v, locale)
  }
}

/** 5 × 5 risk score with its band, or undefined when the risk has not been assessed. */
export function riskScore(attrs: Record<string, AttrValue>): { score: number; band: 'low' | 'medium' | 'high' } | undefined {
  const l = Number(attrs.likelihood), i = Number(attrs.impact)
  if (!l || !i) return undefined
  const score = l * i
  return { score, band: score >= 15 ? 'high' : score >= 6 ? 'medium' : 'low' }
}
