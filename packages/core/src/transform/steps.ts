import type { Draft } from '../commands/draft.ts'
import { appendObject, connect, insertOnConnection, placeObject, removeFromModel, setAttribute, findByName, type Ctx } from '../commands/edit.ts'
import { ModelGraph, type Node } from '../checks/graph.ts'
import { bypass } from '../checks/rules.ts'
import { isEndSymbol, isStartSymbol, modelType, ruleKind, symbolFor, symbolOf, type RuleKind } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Id } from '../types.ts'
import { nameOf, normalize } from '../util.ts'

/** What the columns of the step table collect: object types, and the relationship each new entry gets. */
export const STEP_COLUMNS = [
  { id: 'who', label: 'Carried out by', types: ['role', 'orgUnit', 'position', 'group', 'person'], create: 'role', cxn: 'executes' },
  { id: 'system', label: 'Systems', types: ['application', 'module', 'itFunction'], create: 'application', cxn: 'supports' },
  { id: 'input', label: 'Input', types: ['infoCarrier', 'cluster', 'entity', 'term'], create: 'infoCarrier', cxn: 'providesInput' },
  { id: 'output', label: 'Output', types: ['infoCarrier', 'cluster', 'entity', 'term', 'product'], create: 'infoCarrier', cxn: 'createsOutput' },
  { id: 'risk', label: 'Risks', types: ['risk'], create: 'risk', cxn: 'occursAt' },
] as const
export type StepColumn = (typeof STEP_COLUMNS)[number]['id']

export interface Step {
  occId: Id; defId: Id; kind: 'event' | 'function' | 'rule'; rule?: RuleKind; name: string
  /** Numbering that shows branches, for example 4, 5a, 5b. */
  no: string; indent: number
  /** Steps that follow, by number, with their share of cases. */
  next: { occId: Id; no: string; probability?: number }[]
  cells: Record<StepColumn, { defId: Id; name: string }[]>
}

/** Process as a table, in the order it runs. */
export function stepsOf(repo: Repo, modelId: Id, locale = 'en'): Step[] {
  const g = new ModelGraph(repo, modelId, locale)
  const nodes = g.flowNodes()
  const pos = (n: Node) => (modelType(g.model.type).layout.dir === 'DOWN' ? n.occ.y * 1e5 + n.occ.x : n.occ.x * 1e5 + n.occ.y)
  nodes.sort((a, b) => pos(a) - pos(b))
  // Depth-first, but a join waits until all of its branches are listed.
  const seen = new Set<Node>(), order: { n: Node; indent: number }[] = []
  const left = new Map(nodes.map(n => [n, g.flowIn(n).length]))
  const visit = (root: Node) => {
    const stack: { n: Node; indent: number }[] = [{ n: root, indent: 0 }]
    while (stack.length) {
      const { n, indent } = stack.pop()!
      if (seen.has(n)) continue
      const ins = g.flowIn(n)
      if (ins.length > 1 && ins.some(e => !seen.has(e.from) && reaches(e.from, n)) && stack.length) { stack.unshift({ n, indent: Math.max(0, indent - 1) }); continue }
      seen.add(n)
      const depth = ins.length > 1 ? Math.max(0, Math.min(...ins.map(e => order.find(o => o.n === e.from)?.indent ?? indent)) - 1) : indent
      order.push({ n, indent: depth })
      const outs = g.flowOut(n).map(e => e.to).filter(t => !seen.has(t)).sort((a, b) => pos(b) - pos(a))
      for (const t of outs) stack.push({ n: t, indent: outs.length > 1 ? depth + 1 : depth })
    }
  }
  const reaches = (from: Node, to: Node) => { const q = [from], s = new Set<Node>([to]); while (q.length) { const x = q.pop()!; if (s.has(x)) continue; s.add(x); for (const e of g.flowIn(x)) q.push(e.from) } return [...s].some(x => x !== to && !g.flowIn(x).length) }
  for (const n of nodes) if (!left.get(n)) visit(n)
  for (const n of nodes) visit(n)

  const no = new Map<Node, string>(order.map((o, i) => [o.n, String(i + 1)]))
  return order.map(({ n, indent }) => {
    const cells = Object.fromEntries(STEP_COLUMNS.map(c => [c.id, [] as { defId: Id; name: string }[]])) as Step['cells']
    if (n.def.type === 'function') {
      const add = (col: StepColumn, id: Id) => { if (!cells[col].some(x => x.defId === id)) cells[col].push({ defId: id, name: nameOf(repo.as('obj', id), locale) }) }
      for (const c of repo.cxnsTo(n.def.id)) { const t = repo.as('obj', c.src)?.type ?? ''; for (const col of STEP_COLUMNS) if (col.id !== 'output' && (col.types as readonly string[]).includes(t) && (col.id !== 'who' || c.type === 'executes')) add(col.id, c.src) }
      for (const c of repo.cxnsFrom(n.def.id)) { const t = repo.as('obj', c.dst)?.type ?? ''; if ((STEP_COLUMNS[3].types as readonly string[]).includes(t)) add('output', c.dst) }
    }
    return {
      occId: n.occ.id, defId: n.def.id, kind: n.def.type as Step['kind'], ...(n.def.type === 'rule' ? { rule: ruleKind(n.occ.symbol) } : {}), name: nameOf(n.def, locale), no: no.get(n)!, indent, cells,
      next: g.flowOut(n).map(e => ({ occId: e.to.occ.id, no: no.get(e.to) ?? '', ...(e.cxn.attrs.probability !== undefined ? { probability: Number(e.cxn.attrs.probability) } : {}) })),
    }
  })
}

const symbolOfKind = (modelTypeId: string, kind: Step['kind'], last = false): string => {
  const b = modelType(modelTypeId).family === 'bpmn'
  return kind === 'function' ? (b ? 'bpmnTask' : 'function') : kind === 'event' ? (b ? (last ? 'bpmnEnd' : 'bpmnIntermediate') : 'event') : b ? 'bpmnXor' : 'ruleXor'
}

/** Adds a step after another one. With a single successor the new step goes in between. */
export function addStep(d: Draft, a: { modelId: Id; after?: Id; kind: 'function' | 'event' | 'rule'; name: string; branch?: boolean }, ctx: Ctx): Id {
  const model = d.repo.need('model', a.modelId)
  const symbol = symbolOfKind(model.type, a.kind)
  const known = a.kind === 'function' && a.name ? findByName(d.repo, 'function', a.name)[0] : undefined
  if (!a.after) {
    const first = d.repo.occsIn(a.modelId).filter(o => !symbolOf(o.symbol).container)
    const s = a.kind === 'event' && modelType(model.type).family === 'bpmn' && !first.length ? 'bpmnStart' : symbol
    return placeObject(d, { modelId: a.modelId, symbol: s, name: a.name, ...(known ? { defId: known.id } : {}), x: 400, y: first.length ? Math.max(...first.map(o => o.y + o.h)) + 80 : 80 }, ctx)
  }
  const out = d.repo.cxosFrom(a.after).filter(c => ['event', 'function', 'rule'].includes(d.repo.need('obj', d.repo.need('occ', c.dstOcc).defId).type))
  if (out.length === 1 && !a.branch) return insertOnConnection(d, { cxoId: out[0]!.id, symbol, name: a.name, ...(known ? { defId: known.id } : {}) }, ctx)
  return appendObject(d, { fromOcc: a.after, symbol, name: a.name, ...(known ? { defId: known.id } : {}) }, ctx).occId
}

/** Removes a step and closes the gap when it had one predecessor and one successor. */
export function removeStep(d: Draft, a: { occId: Id }): void {
  const flow = (ids: Id[]) => ids.filter(id => ['event', 'function', 'rule'].includes(d.repo.need('obj', d.repo.need('occ', id).defId).type))
  const before = flow(d.repo.cxosTo(a.occId).map(c => c.srcOcc)), after = flow(d.repo.cxosFrom(a.occId).map(c => c.dstOcc))
  // Satellites that served only this step go with it.
  const sats = [...d.repo.cxosTo(a.occId).map(c => c.srcOcc), ...d.repo.cxosFrom(a.occId).map(c => c.dstOcc)].filter(id => !before.includes(id) && !after.includes(id) && d.repo.cxosFrom(id).length + d.repo.cxosTo(id).length === 1)
  removeFromModel(d, { ids: sats })
  const modelId = d.repo.need('occ', a.occId).modelId
  if (before.length === 1 && after.length === 1) { for (const c of [...d.repo.cxosTo(a.occId), ...d.repo.cxosFrom(a.occId)]) if (![before[0], after[0]].includes(c.srcOcc) && ![before[0], after[0]].includes(c.dstOcc)) d.del(c.id); bypassOnly(d, a.occId, modelId, before[0]!, after[0]!) }
  else removeFromModel(d, { ids: [a.occId] })
}
function bypassOnly(d: Draft, occId: Id, modelId: Id, from: Id, to: Id): void {
  removeFromModel(d, { ids: [occId] })
  try { connect(d, { modelId, srcOcc: from, dstOcc: to }) } catch { /* No direct connection exists for this pair. */ }
}

export function renameStep(d: Draft, a: { occId: Id; name: string }, ctx: Ctx): void {
  setAttribute(d, { id: d.repo.need('occ', a.occId).defId, attr: 'name', value: a.name }, ctx)
}

/**
 * Replaces the entries of one cell by a list of names. Existing objects are reused by name; missing ones are created.
 * New entries appear in the diagram, removed ones disappear from it.
 */
export function setStepCell(d: Draft, a: { occId: Id; column: StepColumn; names: string[] }, ctx: Ctx): void {
  const col = STEP_COLUMNS.find(c => c.id === a.column)!
  const occ = d.repo.need('occ', a.occId), model = d.repo.need('model', occ.modelId)
  const out = a.column === 'output'
  const wanted = [...new Map(a.names.map(n => n.trim()).filter(Boolean).reverse().map(n => [normalize(n), n])).values()].reverse()
  const current = stepsCell(d.repo, occ.defId, a.column)
  for (const id of current) {
    if (wanted.some(n => normalize(n) === normalize(nameOf(d.repo.need('obj', id), ctx.locale)))) continue
    const rel = (out ? d.repo.cxnsFrom(occ.defId).filter(c => c.dst === id) : d.repo.cxnsTo(occ.defId).filter(c => c.src === id)).filter(c => a.column !== 'who' || c.type === 'executes')
    const drawn = d.repo.occsOfDef(id).filter(o => o.modelId === model.id && [...d.repo.cxosFrom(o.id), ...d.repo.cxosTo(o.id)].some(c => rel.some(r => r.id === c.cxnId)))
    d.del(...rel.map(r => r.id))
    removeFromModel(d, { ids: drawn.filter(o => !symbolOf(o.symbol).container && d.repo.cxosFrom(o.id).length + d.repo.cxosTo(o.id).length === 0).map(o => o.id) })
  }
  for (const name of wanted) {
    if (stepsCell(d.repo, occ.defId, a.column).some(id => normalize(nameOf(d.repo.need('obj', id), ctx.locale)) === normalize(name))) continue
    const known = col.types.map(t => findByName(d.repo, t, name)[0]).find(Boolean)
    const symbol = symbolFor(model.type, known?.type ?? col.create, known?.symbol)
    if (symbol && !symbolOf(symbol).container) { const r = appendObject(d, { fromOcc: a.occId, symbol, name, ...(known ? { defId: known.id } : {}) }, ctx); if (a.column === 'input' || out) direct(d, r.cxoId, a.occId, r.occId, out); continue }
    // The model type has no symbol for this object: record the relationship without drawing it.
    const type = known?.type ?? col.create
    const id = known?.id ?? d.add({ kind: 'obj', id: globalThis.crypto.randomUUID(), type, groupId: model.groupId, attrs: { name: { [ctx.locale]: name } } }).id
    const cxn = ['cluster', 'entity', 'term'].includes(type) ? (out ? 'hasOutput' : 'inputFor') : type === 'product' ? 'hasProduct' : col.cxn
    const [src, dst] = out ? [occ.defId, id] : [id, occ.defId]
    if (!d.repo.findCxn(src, dst, cxn)) d.add({ kind: 'cxn', id: globalThis.crypto.randomUUID(), type: cxn, src, dst, attrs: {}, origin: 'stated' })
  }
}
const stepsCell = (repo: Repo, defId: Id, column: StepColumn): Id[] => {
  const col = STEP_COLUMNS.find(c => c.id === column)!
  const ok = (id: Id) => (col.types as readonly string[]).includes(repo.as('obj', id)?.type ?? '')
  return column === 'output' ? repo.cxnsFrom(defId).filter(c => ok(c.dst)).map(c => c.dst) : repo.cxnsTo(defId).filter(c => ok(c.src) && (column !== 'who' || c.type === 'executes')).map(c => c.src)
}
/** Data may be connected either way; make sure an input points at the function and an output away from it. */
function direct(d: Draft, cxoId: Id, fn: Id, data: Id, out: boolean): void {
  const c = d.repo.need('cxo', cxoId)
  if ((c.srcOcc === fn) === out) return
  const modelId = c.modelId
  removeFromModel(d, { ids: [cxoId] })
  connect(d, out ? { modelId, srcOcc: fn, dstOcc: data } : { modelId, srcOcc: data, dstOcc: fn })
}

export const isTerminal = (symbol: string) => isStartSymbol(symbol) || isEndSymbol(symbol)
export { bypass }
