import { attributeTypes, connectionType, modelType, objectTypes, ORG_TYPES } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Id, ModelEntity, ObjEntity } from '../types.ts'
import { compareNames, nameOf, textOf } from '../util.ts'
import { displayValue, riskScore } from '../render/display.ts'
import { escapeXml, renderSvg } from '../render/svg.ts'
import { stepsOf } from '../transform/steps.ts'
import type { Cell, Sheet } from '../interop/table.ts'
import { objectTable } from '../interop/table.ts'

export interface ReportInput { repo: Repo; locale: string; /** Models or folders the report covers; empty means the whole database. */ modelIds: Id[] }
export interface Report { id: string; name: string; description: string; /** Works on one or more process models. */ needs: 'processes' | 'any'; build(i: ReportInput): Sheet[] }

const by = (locale: string) => (a: ObjEntity, b: ObjEntity) => compareNames(nameOf(a, locale), nameOf(b, locale))
/** Definitions in scope: those that occur in the chosen models, or all. */
function scope(i: ReportInput, ...types: string[]): ObjEntity[] {
  const ids = i.modelIds.length ? new Set(i.modelIds.flatMap(m => i.repo.occsIn(m).map(o => o.defId))) : undefined
  return i.repo.ofKind('obj').filter(o => !o.restricted && (!types.length || types.includes(o.type)) && (!ids || ids.has(o.id))).sort(by(i.locale))
}
const names = (i: ReportInput, ids: Iterable<Id>) => [...new Set(ids)].map(id => nameOf(i.repo.as('obj', id), i.locale)).filter(Boolean).sort(compareNames).join(', ')
const from = (i: ReportInput, o: ObjEntity, cxn: string[], types?: readonly string[]) => i.repo.cxnsTo(o.id).filter(c => cxn.includes(c.type) && (!types || types.includes(i.repo.as('obj', c.src)?.type ?? ''))).map(c => c.src)
const to = (i: ReportInput, o: ObjEntity, cxn: string[], types?: readonly string[]) => i.repo.cxnsFrom(o.id).filter(c => cxn.includes(c.type) && (!types || types.includes(i.repo.as('obj', c.dst)?.type ?? ''))).map(c => c.dst)
const value = (i: ReportInput, o: { attrs: ObjEntity['attrs'] }, a: string) => displayValue(a, o.attrs[a], i.locale)

/** RACI letters for each function and organisational object. */
export function raci(repo: Repo, functionIds: Id[], locale = 'en'): { cols: ObjEntity[]; rows: { fn: ObjEntity; cells: string[] }[] } {
  const fns = functionIds.map(id => repo.as('obj', id)).filter(o => o !== undefined)
  const cell = new Map<string, Set<string>>(), cols = new Map<Id, ObjEntity>()
  for (const f of fns) for (const c of repo.cxnsTo(f.id)) {
    const letter = connectionType(c.type).raci, o = repo.as('obj', c.src)
    if (!letter || !o || o.restricted || !(ORG_TYPES as readonly string[]).includes(o.type)) continue
    cols.set(o.id, o); const k = `${f.id}|${o.id}`; cell.set(k, (cell.get(k) ?? new Set()).add(letter))
  }
  const list = [...cols.values()].sort(by(locale))
  return { cols: list, rows: fns.map(fn => ({ fn, cells: list.map(o => [...(cell.get(`${fn.id}|${o.id}`) ?? [])].sort((a, b) => 'RASCI'.indexOf(a) - 'RASCI'.indexOf(b)).join('/')) })) }
}

const processModels = (i: ReportInput): ModelEntity[] => (i.modelIds.length ? i.modelIds.map(id => i.repo.as('model', id)).filter(m => m !== undefined) : i.repo.ofKind('model')).filter(m => ['epc', 'bpmn'].includes(modelType(m.type).family)).sort((a, b) => compareNames(nameOf(a, i.locale), nameOf(b, i.locale)))

export const reports: Report[] = [
  { id: 'steps', name: 'Process steps', description: 'Each process as a step list with roles, systems, information and risks', needs: 'processes', build: i => processModels(i).map(m => ({ name: nameOf(m, i.locale), rows: [
    ['No.', 'Step', 'Kind', 'Carried out by', 'Systems', 'Input', 'Output', 'Risks', 'Processing time', 'Next'],
    ...stepsOf(i.repo, m.id, i.locale).map(s => [Number(s.no), s.name || (s.rule ? `${s.rule.toUpperCase()} ${s.next.length > 1 ? 'split' : 'join'}` : ''), s.kind === 'function' ? 'Function' : s.kind === 'event' ? 'Event' : 'Rule', ...(['who', 'system', 'input', 'output', 'risk'] as const).map(c => s.cells[c].map(x => x.name).join(', ')), value(i, i.repo.need('obj', s.defId), 'timeAvg'), s.next.map(n => (n.probability !== undefined ? `${n.no} (${n.probability} %)` : n.no)).join(', ')] as Cell[]),
  ] })) },
  { id: 'raci', name: 'RACI chart', description: 'Who is responsible, accountable, supporting, consulted and informed', needs: 'any', build: i => {
    const { cols, rows } = raci(i.repo, scope(i, 'function').map(o => o.id), i.locale)
    return [{ name: 'RACI', rows: [['Function', ...cols.map(c => nameOf(c, i.locale))], ...rows.filter(r => r.cells.some(Boolean)).map(r => [nameOf(r.fn, i.locale), ...r.cells])] }, { name: 'Without responsibility', rows: [['Function'], ...rows.filter(r => !r.cells.some(c => c.includes('R'))).map(r => [nameOf(r.fn, i.locale)])] }]
  } },
  { id: 'applications', name: 'Application portfolio', description: 'Applications with lifecycle, cost and the functions that depend on them', needs: 'any', build: i => [{ name: 'Applications', rows: [
    ['Application', 'Lifecycle', 'Criticality', 'Hosting', 'End of support', 'Annual cost', 'Functions supported', 'Count', 'Data exchanged with', 'Responsible'],
    ...scope(i, 'application').map(o => { const f = to(i, o, ['supports'], ['function']); return [nameOf(o, i.locale), value(i, o, 'lifecycle'), value(i, o, 'criticality'), value(i, o, 'hosting'), value(i, o, 'endOfLife'), (o.attrs.annualCost as number) ?? null, names(i, f), new Set(f).size, names(i, [...to(i, o, ['exchangesData']), ...from(i, o, ['exchangesData'])]), names(i, from(i, o, ['responsibleForSystem']))] as Cell[] }),
  ] }] },
  { id: 'risks', name: 'Risk and control matrix', description: 'Risks with score, controls, owners and the functions affected', needs: 'any', build: i => [{ name: 'Risks and controls', rows: [
    ['Risk', 'Likelihood', 'Impact', 'Score', 'Level', 'Response', 'Affects', 'Controls', 'Control owners', 'Risk owner'],
    ...scope(i, 'risk').map(o => { const s = riskScore(o.attrs), c = from(i, o, ['mitigates']); return [nameOf(o, i.locale), value(i, o, 'likelihood'), value(i, o, 'impact'), s?.score ?? null, s?.band ?? 'not assessed', value(i, o, 'riskResponse'), names(i, to(i, o, ['occursAt'])), names(i, c), names(i, c.flatMap(id => from(i, i.repo.need('obj', id), ['performsControl']))), names(i, from(i, o, ['ownsRisk']))] as Cell[] }),
  ] }] },
  { id: 'privacy', name: 'Personal data register', description: 'Information marked as personal data, where it is used and by whom', needs: 'any', build: i => [{ name: 'Personal data', rows: [
    ['Information', 'Type', 'Confidentiality', 'Retention', 'Used in', 'Used by', 'Systems'],
    ...scope(i, 'cluster', 'infoCarrier', 'entity', 'erAttribute').filter(o => o.attrs.personalData === true).map(o => { const f = [...to(i, o, ['inputFor', 'providesInput']), ...from(i, o, ['hasOutput', 'createsOutput'])], fn = f.map(id => i.repo.need('obj', id)); return [nameOf(o, i.locale), objectTypes.get(o.type)!.name, value(i, o, 'confidentiality'), value(i, o, 'retention'), names(i, f), names(i, fn.flatMap(x => from(i, x, ['executes']))), names(i, fn.flatMap(x => from(i, x, ['supports'])))] as Cell[] }),
  ] }] },
  { id: 'kpis', name: 'KPI scorecard', description: 'Indicators with target, actual value and status', needs: 'any', build: i => [{ name: 'KPIs', rows: [
    ['KPI', 'Measures', 'Unit', 'Target', 'Actual', 'Warning at', 'Status', 'Owner'],
    ...scope(i, 'kpi').map(o => [nameOf(o, i.locale), names(i, to(i, o, ['measures'])), value(i, o, 'unit'), (o.attrs.target as number) ?? null, (o.attrs.actual as number) ?? null, (o.attrs.threshold as number) ?? null, { good: 'On target', warn: 'Warning', bad: 'Off target', none: 'No data' }[kpiStatus(o)], names(i, from(i, o, ['ownsObjective']))] as Cell[]),
  ] }] },
  { id: 'objects', name: 'Object list', description: 'All objects with their attributes, ready to edit in Excel and import again', needs: 'any', build: i => {
    const all = scope(i).filter(o => o.type !== 'rule'), types = [...new Set(all.map(o => o.type))]
    return types.map(t => ({ name: objectTypes.get(t)?.plural ?? t, rows: objectTable(i.repo, all.filter(o => o.type === t).map(o => o.id), i.locale) }))
  } },
  { id: 'models', name: 'Model inventory', description: 'All models with status, owner, review date and size', needs: 'any', build: i => [{ name: 'Models', rows: [
    ['Model', 'Type', 'Folder', 'Status', 'Responsible', 'Next review', 'Objects', 'Created', 'Created by'],
    ...(i.modelIds.length ? i.modelIds.map(id => i.repo.need('model', id)) : i.repo.ofKind('model')).map(m => [nameOf(m, i.locale), modelType(m.type).name, i.repo.groupPath(m.groupId).reverse().map(g => nameOf(g, i.locale)).join(' / '), m.status, value(i, m, 'owner'), value(i, m, 'reviewDate'), i.repo.occsIn(m.id).length, new Date(m.createdAt).toISOString().slice(0, 10), m.createdBy ?? ''] as Cell[]),
  ] }] },
]

export function kpiStatus(o: ObjEntity): 'good' | 'warn' | 'bad' | 'none' {
  const { target, actual, threshold, direction } = o.attrs
  if (typeof target !== 'number' || typeof actual !== 'number') return 'none'
  const sign = direction === 'lower' ? -1 : 1
  if ((actual - target) * sign >= 0) return 'good'
  return typeof threshold === 'number' && (actual - threshold) * sign >= 0 ? 'warn' : 'bad'
}

/** Printable process manual: diagram, purpose, step table and responsibilities for each chosen process. */
export function processManual(i: ReportInput & { title: string; date: string }): string {
  const models = processModels(i)
  const e = escapeXml
  const table = (rows: Cell[][]) => `<table><thead><tr>${rows[0]!.map(c => `<th>${e(String(c ?? ''))}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map(c => `<td dir="auto">${e(String(c ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  const step = reports.find(r => r.id === 'steps')!
  return `<!doctype html><html lang="${e(i.locale)}" dir="${i.locale === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${e(i.title)}</title><style>
body{font:14px/1.55 'IBM Plex Sans','IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif;color:#1b2430;max-width:1080px;margin:40px auto;padding:0 24px}h1{font-size:30px;margin:0 0 4px}h2{font-size:22px;margin:0 0 10px;page-break-before:always}h3{font-size:16px;margin:26px 0 8px}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #cfd6de;padding:5px 8px;text-align:start;vertical-align:top}th{background:#eef2f6}tr{page-break-inside:avoid}figure{margin:14px 0;border:1px solid #e1e6eb;padding:8px}figure svg{width:100%;height:auto;max-height:240mm}.meta{color:#5a6675}dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 18px}dt{color:#5a6675}dd{margin:0}
@media print{body{margin:0;max-width:none}}</style></head><body><h1>${e(i.title)}</h1><p class="meta">${e(i.date)} · ${models.length} ${models.length === 1 ? 'process' : 'processes'}</p><ol>${models.map(m => `<li><a href="#m-${m.id}">${e(nameOf(m, i.locale))}</a></li>`).join('')}</ol>
${models.map(m => {
    const { cols, rows } = raci(i.repo, [...new Set(i.repo.occsIn(m.id).map(o => o.defId))].filter(id => i.repo.as('obj', id)?.type === 'function'), i.locale)
    const facts = ['owner', 'identifier', 'reviewDate', 'frequency', 'validFrom', 'validTo'].map(a => [attributeTypes.get(a)!.name, value(i, m, a)] as const).filter(([, v]) => v)
    return `<section><h2 id="m-${m.id}">${e(nameOf(m, i.locale))}</h2><p>${e(textOf(m.attrs.description, i.locale)).replace(/\n/g, '<br>')}</p><dl><dt>Status</dt><dd>${m.status}</dd>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${e(v)}</dd>`).join('')}</dl><figure>${renderSvg(i.repo, m.id, { locale: i.locale })}</figure><h3>Steps</h3>${table(step.build({ ...i, modelIds: [m.id] })[0]?.rows ?? [['No steps']])}${cols.length ? `<h3>Responsibilities</h3>${table([['Function', ...cols.map(c => nameOf(c, i.locale))], ...rows.map(r => [nameOf(r.fn, i.locale), ...r.cells])])}<p class="meta">R carries out · A is accountable · S supports · C is consulted · I is informed</p>` : ''}</section>`
  }).join('\n')}</body></html>`
}
