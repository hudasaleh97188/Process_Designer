import { attributeTypes, connectionType, objectTypes } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Id, ObjEntity } from '../types.ts'
import { compareNames, nameOf, normalize, textOf } from '../util.ts'
import { displayValue } from '../render/display.ts'
import type { Cell } from '../interop/table.ts'

export interface Filter { attr: string; op: 'contains' | 'equals' | 'notEquals' | 'filled' | 'empty' | 'greater' | 'less'; value?: string }
/** One hop along a relationship. `cxn` and `type` may be `*`. */
export interface Hop { cxn: string; direction: 'out' | 'in' | 'any'; type: string; filters?: Filter[]; /** `none` keeps rows for which nothing is found: “functions without a system”. */ match?: 'required' | 'optional' | 'none' }
export interface Query { type: string; filters?: Filter[]; hops: Hop[]; /** Extra attribute columns: position (0 = start) and attribute. */ columns?: { at: number; attr: string }[] }
export interface QueryResult { head: string[]; rows: Id[][]; cells: Cell[][]; truncated: boolean }

export function passes(o: ObjEntity, filters: Filter[] | undefined, locale: string): boolean {
  return (filters ?? []).every(f => {
    const v = o.attrs[f.attr], text = textOf(v, locale), want = f.value ?? ''
    switch (f.op) {
      case 'filled': return text !== ''
      case 'empty': return text === ''
      case 'contains': return normalize(attributeTypes.get(f.attr)?.type === 'enum' ? displayValue(f.attr, v, locale) : text).includes(normalize(want))
      case 'equals': return normalize(text) === normalize(want) || normalize(displayValue(f.attr, v, locale)) === normalize(want)
      case 'notEquals': return normalize(text) !== normalize(want) && normalize(displayValue(f.attr, v, locale)) !== normalize(want)
      case 'greater': return text !== '' && (typeof v === 'number' ? v > Number(want) : text > want)
      case 'less': return text !== '' && (typeof v === 'number' ? v < Number(want) : text < want)
    }
  })
}

/** Answers questions such as “which processes depend on applications that are being phased out?” without programming. */
export function runQuery(repo: Repo, q: Query, locale = 'en', limit = 5000): QueryResult {
  let truncated = false
  const byName = (a: Id, b: Id) => compareNames(nameOf(repo.as('obj', a), locale), nameOf(repo.as('obj', b), locale))
  let rows: Id[][] = (q.type === '*' ? repo.ofKind('obj') : repo.objsOfType(q.type)).filter(o => !o.restricted && passes(o, q.filters, locale)).map(o => [o.id])
  rows.sort((a, b) => byName(a[0]!, b[0]!))
  for (const h of q.hops) {
    const next: Id[][] = []
    for (const r of rows) {
      const from = r[r.length - 1]!
      const found = new Set<Id>()
      if (from) {
        if (h.direction !== 'in') for (const c of repo.cxnsFrom(from)) if (h.cxn === '*' || c.type === h.cxn) found.add(c.dst)
        if (h.direction !== 'out') for (const c of repo.cxnsTo(from)) if (h.cxn === '*' || c.type === h.cxn) found.add(c.src)
      }
      const hits = [...found].filter(id => { const o = repo.as('obj', id); return !!o && !o.restricted && (h.type === '*' || o.type === h.type) && passes(o, h.filters, locale) }).sort(byName)
      if (h.match === 'none') { if (!hits.length) next.push([...r, '']) }
      else if (hits.length) for (const id of hits) next.push([...r, id])
      else if (h.match === 'optional') next.push([...r, ''])
      if (next.length > limit) { truncated = true; break }
    }
    rows = next.slice(0, limit)
  }
  if (rows.length > limit) { rows = rows.slice(0, limit); truncated = true }
  const none = q.hops.map(h => h.match === 'none')
  const cols = [0, ...q.hops.map((_, i) => i + 1)].filter(i => i === 0 || !none[i - 1])
  const extra = q.columns ?? []
  const label = (i: number) => (i === 0 ? objectTypes.get(q.type)?.name ?? 'Object' : (() => { const h = q.hops[i - 1]!; const c = connectionType(h.cxn); const how = h.cxn === '*' ? 'related to' : h.direction === 'in' ? c.inverse : c.name; return `${how} ${h.type === '*' ? 'object' : objectTypes.get(h.type)?.name.toLowerCase() ?? ''}` })())
  const head = cols.flatMap(i => [label(i), ...extra.filter(e => e.at === i).map(e => attributeTypes.get(e.attr)?.name ?? e.attr)])
  const cells = rows.map(r => cols.flatMap(i => { const o = repo.as('obj', r[i]); return [o ? nameOf(o, locale) : '', ...extra.filter(e => e.at === i).map(e => (o ? displayValue(e.attr, o.attrs[e.attr], locale) : ''))] }))
  return { head: head.map(h => h[0]!.toUpperCase() + h.slice(1)), rows, cells, truncated }
}

export const sampleQueries: { name: string; description: string; query: Query }[] = [
  { name: 'Processes on ageing systems', description: 'Functions that depend on an application in phase-out', query: { type: 'function', hops: [{ cxn: 'supports', direction: 'in', type: 'application', filters: [{ attr: 'lifecycle', op: 'equals', value: 'phase-out' }] }], columns: [{ at: 1, attr: 'endOfLife' }] } },
  { name: 'Functions nobody carries out', description: 'Functions without a role that executes them', query: { type: 'function', hops: [{ cxn: 'executes', direction: 'in', type: '*', match: 'none' }] } },
  { name: 'Who handles personal data', description: 'Roles working with information marked as personal data', query: { type: 'role', hops: [{ cxn: 'executes', direction: 'out', type: 'function' }, { cxn: '*', direction: 'any', type: 'cluster', filters: [{ attr: 'personalData', op: 'equals', value: 'Yes' }] }] } },
  { name: 'Risks without a control', description: 'Risks that nothing reduces', query: { type: 'risk', hops: [{ cxn: 'mitigates', direction: 'in', type: 'control', match: 'none' }], columns: [{ at: 0, attr: 'likelihood' }, { at: 0, attr: 'impact' }] } },
  { name: 'Workload per role', description: 'Every role with its functions and their duration', query: { type: 'role', hops: [{ cxn: 'executes', direction: 'out', type: 'function' }], columns: [{ at: 1, attr: 'timeAvg' }] } },
]
