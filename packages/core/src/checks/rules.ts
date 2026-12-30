import { compose, type Draft } from '../commands/draft.ts'
import { appendObject, connect, insertOnConnection, removeFromModel, setAttribute, type Ctx } from '../commands/edit.ts'
import { attributeTypes, DATA_TYPES, isEndSymbol, isStartSymbol, ORG_TYPES, ruleKind, symbolOf, type RuleKind } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Id } from '../types.ts'
import { nameOf, normalize, textOf } from '../util.ts'
import { ModelGraph, type Node } from './graph.ts'

export type Severity = 'error' | 'warning' | 'info'
export interface Fix { label: string; run(d: Draft, ctx: Ctx): void }
export interface Issue {
  rule: string; severity: Severity; message: string
  modelId?: Id
  /** Occurrences or connections to highlight, or definitions for repository rules. */
  ids: Id[]
  fixes?: Fix[]
}
type Found = Omit<Issue, 'rule' | 'severity'>
export type RuleGroup = 'Process logic' | 'BPMN' | 'Naming' | 'Completeness' | 'Relationships' | 'Repository' | 'Custom'
export interface Rule {
  id: string; name: string; group: RuleGroup; severity: Severity
  /** Why the rule exists; shown as help. */
  why: string
  model?(g: ModelGraph): Found[]
  repository?(repo: Repo, locale: string): Found[]
}

const epc = (g: ModelGraph) => g.family === 'epc'
const bpmn = (g: ModelGraph) => g.family === 'bpmn'
const at = (g: ModelGraph, message: string, nodes: Node[], fixes?: Fix[]): Found => ({ modelId: g.model.id, ids: nodes.map(n => n.occ.id), message, ...(fixes?.length ? { fixes } : {}) })
const kindName: Record<RuleKind, string> = { and: 'AND', or: 'OR', xor: 'XOR' }
const isInterface = (n: Node) => n.occ.symbol === 'processInterface'
/** Nodes with at least one kind of flow; isolated ones are reported by their own rule. */
const linked = (g: ModelGraph, n: Node) => g.flowIn(n).length + g.flowOut(n).length > 0

/** First join on every path after a split; undefined when the branches never meet. */
export function joinOf(g: ModelGraph, split: Node): Node | undefined {
  const reach = g.flowOut(split).map(e => {
    const order: Node[] = [], seen = new Set<Node>([split])
    const queue = [e.to]
    while (queue.length) { const n = queue.shift()!; if (seen.has(n)) continue; seen.add(n); order.push(n); for (const x of g.flowOut(n)) queue.push(x.to) }
    return order
  })
  if (reach.length < 2) return undefined
  return reach[0]!.find(n => n.def.type === 'rule' && g.flowIn(n).length > 1 && reach.every(r => r.includes(n)))
}

const list: Rule[] = [
  { id: 'epc.start', name: 'Process starts with an event or process interface', group: 'Process logic', severity: 'error', why: 'The start event states what triggers the process.',
    model: g => (epc(g) ? g.flowNodes().filter(n => linked(g, n) && !g.flowIn(n).length && n.def.type !== 'event' && !isInterface(n)).map(n => at(g, `“${g.name(n)}” starts the process, but only an event or a process interface may do that`, [n],
      n.def.type === 'function' ? [{ label: 'Add start event', run: (d, ctx) => {
        const o = d.repo.need('occ', n.occ.id)
        const { occId } = appendObject(d, { fromOcc: o.id, symbol: 'event', side: 'N', name: `${g.name(n)} required` }, ctx)
        for (const c of [...d.repo.cxosFrom(occId), ...d.repo.cxosTo(occId)]) d.del(c.cxnId)
        connect(d, { modelId: o.modelId, srcOcc: occId, dstOcc: o.id, type: 'activates' })
      } }] : undefined)) : []) },
  { id: 'epc.end', name: 'Process ends with an event or process interface', group: 'Process logic', severity: 'error', why: 'The end event states the result of the process.',
    model: g => (epc(g) ? g.flowNodes().filter(n => linked(g, n) && !g.flowOut(n).length && n.def.type !== 'event' && !isInterface(n)).map(n => at(g, `“${g.name(n)}” ends the process, but only an event or a process interface may do that`, [n],
      n.def.type === 'function' ? [{ label: 'Add end event', run: (d, ctx) => { appendObject(d, { fromOcc: n.occ.id, symbol: 'event', name: `${g.name(n)} completed` }, ctx) } }] : undefined)) : []) },
  { id: 'epc.branch', name: 'Events and functions do not branch', group: 'Process logic', severity: 'error', why: 'Without a rule it is unclear whether all paths, one path or some paths are taken.',
    model: g => {
      if (!epc(g)) return []
      const out: Found[] = []
      for (const n of g.flowNodes()) {
        if (n.def.type === 'rule') continue
        const o = g.flowOut(n), i = g.flowIn(n)
        if (o.length > 1) out.push(at(g, `“${g.name(n)}” has ${o.length} outgoing paths. Use a rule to show which are taken`, [n], (n.def.type === 'event' ? ['ruleAnd'] : ['ruleXor', 'ruleAnd', 'ruleOr']).map(symbol => ({ label: `Insert ${kindName[ruleKind(symbol)]} split`, run: (d: Draft, ctx: Ctx) => insertRule(d, ctx, n.occ.id, symbol, 'out', o.map(e => e.cxo.id)) }))))
        if (i.length > 1) out.push(at(g, `“${g.name(n)}” has ${i.length} incoming paths. Use a rule to join them`, [n], ['ruleXor', 'ruleAnd'].map(symbol => ({ label: `Insert ${kindName[ruleKind(symbol)]} join`, run: (d: Draft, ctx: Ctx) => insertRule(d, ctx, n.occ.id, symbol, 'in', i.map(e => e.cxo.id)) }))))
      }
      return out
    } },
  { id: 'epc.ruleShape', name: 'A rule either splits or joins', group: 'Process logic', severity: 'error', why: 'A rule with several entries and several exits can be read in more than one way.',
    model: g => (epc(g) ? g.ofType('rule').flatMap(n => {
      const i = g.flowIn(n).length, o = g.flowOut(n).length
      if (i > 1 && o > 1) return [at(g, `This rule joins ${i} paths and splits into ${o}. Use two rules`, [n])]
      if (i === 1 && o === 1) return [at(g, 'This rule has one entry and one exit, so it has no effect', [n], [{ label: 'Remove rule', run: d => bypass(d, n.occ.id) }])]
      return []
    }) : []) },
  { id: 'epc.eventDecision', name: 'Events do not decide', group: 'Process logic', severity: 'error', why: 'An event is passive. An OR or XOR split needs a function before it that makes the decision.',
    model: g => (epc(g) ? g.ofType('rule').flatMap(n => {
      const k = ruleKind(n.occ.symbol)
      if (k === 'and' || g.flowOut(n).length < 2) return []
      return g.flowIn(n).filter(e => e.from.def.type === 'event').map(e => at(g, `The event “${g.name(e.from)}” is followed by an ${kindName[k]} split, but events cannot make decisions`, [e.from, n], [
        { label: 'Insert deciding function', run: (d, ctx) => { insertOnConnection(d, { cxoId: e.cxo.id, symbol: 'function', name: 'Decide how to proceed' }, ctx) } }]))
    }) : []) },
  { id: 'epc.alternate', name: 'Events and functions alternate', group: 'Process logic', severity: 'info', why: 'Classic EPC notation. Many teams leave out trivial events today, so this is advice only.',
    model: g => (epc(g) ? g.edges.filter(e => (e.cxn.type === 'precedes' && !isInterface(e.from) && !isInterface(e.to)) || e.cxn.type === 'occursBefore').map(e => ({ modelId: g.model.id, ids: [e.cxo.id], message: `“${g.name(e.from)}” is followed directly by another ${e.from.def.type}, “${g.name(e.to)}”`,
      fixes: e.from.def.type === 'function' ? [{ label: 'Insert event', run: (d, ctx) => { insertOnConnection(d, { cxoId: e.cxo.id, symbol: 'event', name: `${g.name(e.from)} completed` }, ctx) } }] : [] })) : []) },
  { id: 'flow.pairs', name: 'Splits and joins match', group: 'Process logic', severity: 'warning', why: 'An AND split closed by an XOR join runs the rest twice. An XOR split closed by an AND join waits forever.',
    model: g => (epc(g) || bpmn(g) ? g.ofType('rule').flatMap(n => {
      if (g.flowOut(n).length < 2) return []
      const j = joinOf(g, n)
      if (!j) return []
      const a = ruleKind(n.occ.symbol), b = ruleKind(j.occ.symbol)
      if (a === b) return []
      const effect = b === 'and' ? 'The process would wait for paths that are never taken' : a === 'and' ? 'Everything after the join would run more than once' : 'The behaviour is unclear'
      const symbol = b === 'and' || a === 'and' ? n.occ.symbol : undefined
      return [at(g, `An ${kindName[a]} split is closed by an ${kindName[b]} join. ${effect}`, [n, j], symbol ? [{ label: `Change join to ${kindName[a]}`, run: d => { d.patch(j.occ.id, { symbol }); d.patch(j.def.id, { symbol }) } }] : [])]
    }) : []) },
  { id: 'flow.unreachable', name: 'Every step can be reached', group: 'Process logic', severity: 'error', why: 'Steps inside a closed loop without an entry are never carried out.',
    model: g => {
      if (!epc(g) && !bpmn(g)) return []
      const nodes = g.flowNodes()
      const seen = new Set<Node>()
      const queue = nodes.filter(n => !g.flowIn(n).length || g.isBoundary(n))
      while (queue.length) { const n = queue.pop()!; if (seen.has(n)) continue; seen.add(n); for (const e of g.flowOut(n)) queue.push(e.to) }
      const lost = nodes.filter(n => !seen.has(n))
      return lost.length ? [at(g, `${lost.length === 1 ? 'One step' : `${lost.length} steps`} can never be reached from a start`, lost)] : []
    } },
  { id: 'flow.isolated', name: 'No isolated objects', group: 'Process logic', severity: 'warning', why: 'An object without connections adds nothing to the process.',
    model: g => (epc(g) || bpmn(g) || g.family === 'fad' ? [...g.nodes.values()].filter(n => !n.in.length && !n.out.length && !symbolOf(n.occ.symbol).container && n.def.type !== 'annotation' && !g.repo.childOccs(n.occ.id).length && !(g.family === 'fad' && g.nodes.size === 1))
      .map(n => at(g, `“${g.name(n)}” is not connected to anything`, [n], [{ label: 'Remove from model', run: d => { removeFromModel(d, { ids: [n.occ.id] }) } }])) : []) },
  { id: 'flow.probability', name: 'Branch probabilities add up to 100 %', group: 'Process logic', severity: 'warning', why: 'Simulation uses these values to decide which branch a case takes.',
    model: g => (epc(g) || bpmn(g) ? g.ofType('rule').flatMap(n => {
      const o = g.flowOut(n)
      if (o.length < 2 || ruleKind(n.occ.symbol) !== 'xor') return []
      const p = o.map(e => (e.cxn.attrs.probability ?? (e.to.def.type === 'event' ? e.to.def.attrs.probability : undefined)) as number | undefined)
      const given = p.filter(x => x !== undefined)
      if (!given.length) return []
      const sum = given.reduce((t, x) => t + Number(x), 0)
      if (given.length < o.length) return sum > 100 ? [at(g, `The branches add up to ${sum} %`, [n])] : []
      return Math.abs(sum - 100) > 0.5 ? [at(g, `The branches add up to ${Math.round(sum * 10) / 10} % instead of 100 %`, [n], sum > 0 ? [{ label: 'Scale to 100 %', run: d => { for (const [i, e] of o.entries()) d.set(e.cxn.id, ['attrs', 'probability'], Math.round((Number(p[i]) / sum) * 1000) / 10) } }] : [])] : []
    }) : []) },

  { id: 'bpmn.start', name: 'Start events have no incoming flow', group: 'BPMN', severity: 'error', why: 'BPMN 2.0: a start event is where a process begins.', model: g => (bpmn(g) ? g.ofType('event').filter(n => isStartSymbol(n.occ.symbol) && g.flowIn(n).length).map(n => at(g, `The start event “${g.name(n)}” has an incoming sequence flow`, [n])) : []) },
  { id: 'bpmn.end', name: 'End events have no outgoing flow', group: 'BPMN', severity: 'error', why: 'BPMN 2.0: a path stops at its end event.', model: g => (bpmn(g) ? g.ofType('event').filter(n => isEndSymbol(n.occ.symbol) && g.flowOut(n).length).map(n => at(g, `The end event “${g.name(n)}” has an outgoing sequence flow`, [n])) : []) },
  { id: 'bpmn.explicit', name: 'Paths start and end with events', group: 'BPMN', severity: 'warning', why: 'Explicit start and end events make trigger and result visible.',
    model: g => (bpmn(g) ? g.flowNodes().filter(n => linked(g, n) && !g.isBoundary(n) && !isStartSymbol(n.occ.symbol) && !isEndSymbol(n.occ.symbol)).flatMap(n => {
      const out: Found[] = []
      if (!g.flowIn(n).length && n.occ.symbol !== 'bpmnLinkCatch') out.push(at(g, `“${g.name(n)}” begins a path without a start event`, [n]))
      if (!g.flowOut(n).length && n.occ.symbol !== 'bpmnLinkThrow') out.push(at(g, `“${g.name(n)}” ends a path without an end event`, [n], [{ label: 'Add end event', run: (d, ctx) => { appendObject(d, { fromOcc: n.occ.id, symbol: 'bpmnEnd', name: '' }, ctx) } }]))
      return out
    }) : []) },
  { id: 'bpmn.pools', name: 'Sequence flow stays inside a pool', group: 'BPMN', severity: 'error', why: 'BPMN 2.0: participants communicate through message flow.',
    model: g => (bpmn(g) ? g.edges.filter(e => e.cxn.type !== 'messageFlow' && ['function', 'event', 'rule'].includes(e.from.def.type) && ['function', 'event', 'rule'].includes(e.to.def.type)).flatMap(e => {
      const pool = (n: Node) => g.containersOf(n).find(c => c.def.type === 'pool')
      const a = pool(e.from), b = pool(e.to)
      return a && b && a !== b ? [{ modelId: g.model.id, ids: [e.cxo.id], message: `Sequence flow from “${g.name(e.from)}” crosses into another pool`,
        ...(e.from.def.type !== 'rule' && e.to.def.type !== 'rule' ? { fixes: [{ label: 'Change to message flow', run: (d: Draft) => { const c = e.cxo; removeFromModel(d, { ids: [c.id] }); connect(d, { modelId: c.modelId, srcOcc: c.srcOcc, dstOcc: c.dstOcc, type: 'messageFlow' }) } }] } : {}) }] : []
    }) : []) },
  { id: 'bpmn.messages', name: 'Message flow connects different pools', group: 'BPMN', severity: 'error', why: 'BPMN 2.0: messages are exchanged between participants, not inside one.',
    model: g => (bpmn(g) ? g.edges.filter(e => e.cxn.type === 'messageFlow').flatMap(e => {
      const pool = (n: Node) => (n.def.type === 'pool' ? n : g.containersOf(n).find(c => c.def.type === 'pool'))
      const a = pool(e.from), b = pool(e.to)
      return a && a === b ? [{ modelId: g.model.id, ids: [e.cxo.id], message: `Message flow from “${g.name(e.from)}” stays inside one pool` }] : []
    }) : []) },
  { id: 'bpmn.gateway', name: 'Gateways split or join', group: 'BPMN', severity: 'warning', why: 'A gateway with one entry and one exit has no effect.',
    model: g => (bpmn(g) ? g.ofType('rule').filter(n => g.flowIn(n).length <= 1 && g.flowOut(n).length <= 1 && linked(g, n)).map(n => at(g, `The gateway “${g.name(n)}” neither splits nor joins`, [n], [{ label: 'Remove gateway', run: d => bypass(d, n.occ.id) }])) : []) },
  { id: 'bpmn.implicitSplit', name: 'Tasks do not split the flow', group: 'BPMN', severity: 'warning', why: 'Several flows leaving a task all run at once, which readers often miss. A parallel gateway makes it explicit.',
    model: g => (bpmn(g) ? g.flowNodes().filter(n => n.def.type !== 'rule' && g.flowOut(n).filter(e => e.cxo.flow !== 'conditional' && e.cxo.flow !== 'default').length > 1).map(n => at(g, `“${g.name(n)}” has several outgoing flows without a gateway`, [n],
      ['bpmnAnd', 'bpmnXor'].map(symbol => ({ label: `Insert ${symbolOf(symbol).name.toLowerCase()}`, run: (d: Draft, ctx: Ctx) => insertRule(d, ctx, n.occ.id, symbol, 'out', g.flowOut(n).map(e => e.cxo.id)) })))) : []) },

  { id: 'name.missing', name: 'Objects have a name', group: 'Naming', severity: 'warning', why: 'Unnamed objects cannot be found or reused.',
    model: g => [...g.nodes.values()].filter(n => !n.def.restricted && !nameOf(n.def, g.locale) && n.def.type !== 'rule' && !['bpmnEnd', 'bpmnStart', 'bpmnIntermediate', 'bpmnAnnotation'].includes(n.occ.symbol)).map(n => at(g, `A ${symbolOf(n.occ.symbol).name.toLowerCase()} has no name`, [n])) },
  { id: 'name.function', name: 'Functions are named as actions', group: 'Naming', severity: 'info', why: '“Check invoice” says what is done. “Invoice” does not.',
    model: g => (epc(g) || bpmn(g) || g.family === 'fad' ? g.ofType('function').filter(n => { const t = nameOf(n.def, 'en'); return !!t && g.locale === 'en' && !symbolOf(n.occ.symbol).container && t.trim().split(/\s+/).length < 2 }).map(n => at(g, `“${g.name(n)}” is a single word. Use a verb and an object`, [n])) : []) },
  { id: 'name.duplicate', name: 'No duplicate definitions', group: 'Repository', severity: 'warning', why: 'The same thing defined twice splits every analysis. Consolidate the definitions.',
    repository: (repo, locale) => {
      const groups = new Map<string, Id[]>()
      for (const o of repo.ofKind('obj')) {
        if (o.type === 'rule' || o.type === 'annotation' || o.restricted) continue
        const n = normalize(nameOf(o, locale))
        if (n) { const k = `${o.type}|${n}`; const a = groups.get(k); if (a) a.push(o.id); else groups.set(k, [o.id]) }
      }
      return [...groups.values()].filter(ids => ids.length > 1 && !related(repo, ids)).map(ids => ({ ids, message: `“${nameOf(repo.need('obj', ids[0]!), locale)}” is defined ${ids.length} times` }))
    } },

  { id: 'fill.responsible', name: 'Every function has someone who carries it out', group: 'Relationships', severity: 'warning', why: 'Work without an owner tends not to get done.',
    model: g => (epc(g) || bpmn(g) ? g.ofType('function').filter(n => !isInterface(n) && !symbolOf(n.occ.symbol).container && n.occ.symbol !== 'systemFunction' && n.occ.symbol !== 'bpmnServiceTask' && n.occ.symbol !== 'bpmnScriptTask' && !g.repo.cxnsTo(n.def.id).some(c => c.type === 'executes') && !g.repo.assignmentsOf(n.def.id).length)
      .map(n => at(g, `Nobody is assigned to carry out “${g.name(n)}”`, [n])) : []) },
  { id: 'fill.system', name: 'Automated functions name their system', group: 'Relationships', severity: 'warning', why: 'Needed to see what stops when an application is unavailable.',
    model: g => (epc(g) || bpmn(g) ? g.ofType('function').filter(n => (n.occ.symbol === 'systemFunction' || n.occ.symbol === 'bpmnServiceTask' || n.def.attrs.automation === 'fully-automated') && !g.repo.cxnsTo(n.def.id).some(c => c.type === 'supports'))
      .map(n => at(g, `“${g.name(n)}” is automated, but no application is assigned`, [n])) : []) },
  { id: 'fill.riskControl', name: 'Every risk has a control', group: 'Relationships', severity: 'warning', why: 'A risk without a control is accepted by accident.',
    model: g => g.ofType('risk').filter(n => n.def.attrs.riskResponse !== 'accept' && !g.repo.cxnsTo(n.def.id).some(c => c.type === 'mitigates')).map(n => at(g, `No control reduces the risk “${g.name(n)}”`, [n], [{ label: 'Accept risk', run: (d, ctx) => setAttribute(d, { id: n.def.id, attr: 'riskResponse', value: 'accept' }, ctx) }])) },
  { id: 'fill.data', name: 'Outputs are used', group: 'Relationships', severity: 'info', why: 'Information that nobody uses may not need to be produced.',
    repository: (repo, locale) => repo.ofKind('obj').filter(o => (DATA_TYPES as readonly string[]).includes(o.type) && repo.cxnsTo(o.id).some(c => c.type === 'hasOutput' || c.type === 'createsOutput') && !repo.cxnsFrom(o.id).some(c => c.type === 'inputFor' || c.type === 'providesInput')).map(o => ({ ids: [o.id], message: `“${nameOf(o, locale)}” is produced, but no function uses it` })) },
  { id: 'fill.description', name: 'Released models are described and owned', group: 'Completeness', severity: 'warning', why: 'Readers need to know what a process is for and whom to ask.',
    model: g => {
      if (g.model.status !== 'approved' && g.model.status !== 'published') return []
      const missing = ['description', 'owner'].filter(a => !textOf(g.model.attrs[a], g.locale))
      return missing.length ? [{ modelId: g.model.id, ids: [], message: `Missing: ${missing.map(a => attributeTypes.get(a)!.name.toLowerCase()).join(', ')}` }] : []
    } },
  { id: 'fill.review', name: 'Review date has not passed', group: 'Completeness', severity: 'warning', why: 'Outdated models lose the trust of their readers.',
    model: g => { const r = g.model.attrs.reviewDate; return typeof r === 'string' && r < new Date().toISOString().slice(0, 10) ? [{ modelId: g.model.id, ids: [], message: `The review was due on ${r}` }] : [] } },
  { id: 'org.loops', name: 'The organisation has no circular reporting', group: 'Relationships', severity: 'error', why: 'A unit cannot be above itself.',
    repository: (repo, locale) => {
      const out: Found[] = [], done = new Set<Id>()
      for (const o of repo.ofKind('obj')) {
        if (!(ORG_TYPES as readonly string[]).includes(o.type) || done.has(o.id)) continue
        const path: Id[] = []
        const walk = (id: Id): boolean => {
          const i = path.indexOf(id)
          if (i >= 0) { out.push({ ids: path.slice(i), message: `Circular structure: ${[...path.slice(i), id].map(x => nameOf(repo.as('obj', x), locale)).join(' → ')}` }); return true }
          if (done.has(id)) return false
          path.push(id)
          const hit = repo.cxnsFrom(id).filter(c => c.type === 'composedOf' || c.type === 'superiorOf').some(c => walk(c.dst))
          path.pop(); done.add(id)
          return hit
        }
        walk(o.id)
      }
      return out
    } },
]
export const rules: ReadonlyMap<string, Rule> = new Map(list.map(r => [r.id, r]))

/** Definitions linked as variants are allowed to share a name. */
const related = (repo: Repo, ids: Id[]): boolean => ids.filter(id => !ids.includes(repo.need('obj', id).masterId ?? '')).length < 2

/** Puts a rule before or after a symbol and reroutes the given connections through it. */
function insertRule(d: Draft, ctx: Ctx, occId: Id, symbol: string, where: 'in' | 'out', cxoIds: Id[]): void {
  const o = d.repo.need('occ', occId)
  const horizontal = symbol.startsWith('bpmn')
  const { occId: rule, cxoId } = appendObject(d, { fromOcc: occId, symbol, side: horizontal ? (where === 'in' ? 'W' : 'E') : where === 'in' ? 'N' : 'S', name: '' }, ctx)
  if (where === 'in') { const c = d.repo.need('cxo', cxoId); d.del(c.cxnId); connect(d, { modelId: o.modelId, srcOcc: rule, dstOcc: occId }) }
  for (const id of cxoIds) {
    const c = d.repo.need('cxo', id), attrs = d.repo.need('cxn', c.cxnId).attrs
    removeFromModel(d, { ids: [id] })
    connect(d, where === 'out' ? { modelId: o.modelId, srcOcc: rule, dstOcc: c.dstOcc, attrs } : { modelId: o.modelId, srcOcc: c.srcOcc, dstOcc: rule, attrs })
  }
}
/** Removes a symbol and connects its neighbours directly. */
export function bypass(d: Draft, occId: Id): void {
  const o = d.repo.need('occ', occId)
  const from = d.repo.cxosTo(occId)[0]?.srcOcc, to = d.repo.cxosFrom(occId)[0]?.dstOcc
  removeFromModel(d, { ids: [occId], definitions: true })
  if (from && to) try { connect(d, { modelId: o.modelId, srcOcc: from, dstOcc: to }) } catch { /* The method has no direct connection for this pair. */ }
}

export const applyFix = (repo: Repo, fix: Fix, ctx: Ctx) => compose(repo, d => fix.run(d, ctx))
