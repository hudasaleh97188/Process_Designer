import { attributeTypes, connectionTypes, modelTypes, objectTypes } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { AttrValue, ConfigEntity, Id } from '../types.ts'
import { nameOf, textOf } from '../util.ts'
import { ModelGraph } from './graph.ts'
import { rules, type Issue, type Severity } from './rules.ts'

export * from './graph.ts'
export * from './rules.ts'

/** Check profile: severity per rule, or `off`. Rules that are not listed keep their default. */
export interface Profile { severities: Record<string, Severity | 'off'> }
export const profileOf = (c: ConfigEntity | undefined): Profile => (c?.type === 'profile' ? (c.data as Profile) : { severities: {} })

/** Rule defined by an administrator without programming. */
export interface CustomRule {
  /** What is checked. */
  scope: 'object' | 'model'; type: string
  test:
    | { kind: 'attribute'; attr: string; op: 'filled' | 'equals' | 'notEquals' | 'greater' | 'less' | 'matches'; value?: string }
    | { kind: 'relationship'; cxn: string; direction: 'in' | 'out'; min: number; max?: number }
    | { kind: 'assignment'; modelType: string }
  severity: Severity; message?: string
}

function holds(repo: Repo, r: CustomRule, id: Id, attrs: Record<string, AttrValue>): boolean {
  const t = r.test
  if (t.kind === 'relationship') {
    const n = (t.direction === 'out' ? repo.cxnsFrom(id) : repo.cxnsTo(id)).filter(c => c.type === t.cxn).length
    return n >= t.min && (t.max === undefined || n <= t.max)
  }
  if (t.kind === 'assignment') return repo.assignmentsOf(id).some(a => t.modelType === '*' || repo.as('model', a.modelId)?.type === t.modelType)
  const v = attrs[t.attr]
  const text = textOf(v)
  if (t.op === 'filled') return text !== ''
  // Other tests only apply once there is a value; use “filled” to require one.
  if (text === '') return true
  switch (t.op) {
    case 'equals': return text === t.value
    case 'notEquals': return text !== t.value
    case 'greater': return Number(v) > Number(t.value)
    case 'less': return Number(v) < Number(t.value)
    case 'matches': try { return new RegExp(t.value ?? '', 'u').test(text.slice(0, 500)) } catch { return true }
  }
}
export function describeRule(r: CustomRule): string {
  const what = r.scope === 'object' ? objectTypes.get(r.type)?.name ?? r.type : modelTypes.get(r.type)?.name ?? 'Any model'
  const t = r.test
  if (t.kind === 'relationship') { const c = connectionTypes.get(t.cxn); return `${what}: ${t.min === t.max ? `exactly ${t.min}` : t.max === undefined ? `at least ${t.min}` : `${t.min} to ${t.max}`} × “${t.direction === 'out' ? c?.name : c?.inverse}”` }
  if (t.kind === 'assignment') return `${what}: has an assigned ${t.modelType === '*' ? 'model' : modelTypes.get(t.modelType)?.name}`
  const a = attributeTypes.get(t.attr)?.name ?? t.attr
  return `${what}: ${a} ${{ filled: 'is filled', equals: `is ${t.value}`, notEquals: `is not ${t.value}`, greater: `is above ${t.value}`, less: `is below ${t.value}`, matches: `matches ${t.value}` }[t.op]}`
}

export interface CheckOptions { profile?: Profile; locale?: string }

/** Checks one model against the built-in rules and the custom rules of the database. */
export function checkModel(repo: Repo, modelId: Id, opts: CheckOptions = {}): Issue[] {
  const model = repo.as('model', modelId)
  if (!model) return []
  const g = new ModelGraph(repo, modelId, opts.locale)
  const sev = opts.profile?.severities ?? {}
  const out: Issue[] = []
  for (const r of rules.values()) {
    const severity = sev[r.id] ?? r.severity
    if (severity === 'off' || !r.model) continue
    for (const f of r.model(g)) out.push({ ...f, rule: r.id, severity })
  }
  for (const c of repo.configs('rule')) {
    const r = c.data as CustomRule
    if ((sev[c.id] ?? r.severity) === 'off') continue
    const severity = (sev[c.id] ?? r.severity) as Severity
    if (r.scope === 'model') { if ((r.type === '*' || model.type === r.type) && !holds(repo, r, modelId, model.attrs)) out.push({ rule: c.id, severity, modelId, ids: [], message: r.message || `${c.name}: not met` }) }
    else {
      const seen = new Set<Id>()
      for (const n of g.ofType(r.type)) if (!seen.has(n.def.id) && !n.def.restricted && !holds(repo, r, n.def.id, n.def.attrs)) { seen.add(n.def.id); out.push({ rule: c.id, severity, modelId, ids: [n.occ.id], message: r.message ? `“${g.name(n)}”: ${r.message}` : `“${g.name(n)}” does not meet “${c.name}”` }) }
    }
  }
  return sortIssues(out)
}

export function checkRepository(repo: Repo, opts: CheckOptions = {}): Issue[] {
  const sev = opts.profile?.severities ?? {}
  const out: Issue[] = []
  for (const r of rules.values()) {
    const severity = sev[r.id] ?? r.severity
    if (severity !== 'off' && r.repository) for (const f of r.repository(repo, opts.locale ?? 'en')) out.push({ ...f, rule: r.id, severity })
  }
  return sortIssues(out)
}
const rank: Record<Severity, number> = { error: 0, warning: 1, info: 2 }
const sortIssues = (l: Issue[]) => l.sort((a, b) => rank[a.severity] - rank[b.severity])
export const ruleName = (repo: Repo, id: string): string => rules.get(id)?.name ?? repo.as('config', id)?.name ?? nameOf(undefined)
