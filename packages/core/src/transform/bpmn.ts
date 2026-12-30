import type { Draft } from '../commands/draft.ts'
import { setParent } from '../commands/containers.ts'
import { connect, createModel, placeObject, type Ctx } from '../commands/edit.ts'
import { ModelGraph, type Node } from '../checks/graph.ts'
import { ruleKind, symbolOf } from '../method/index.ts'
import type { Id } from '../types.ts'
import { nameOf } from '../util.ts'

export interface EpcToBpmnOptions {
  name?: string; groupId?: Id
  /** What becomes a lane. */
  lanes: 'role' | 'orgUnit' | 'application' | 'none'
  /** Leaves out events that only repeat that a function has finished. */
  dropTrivialEvents: boolean
  /** Shows information carriers and business objects. */
  data: boolean
}

/**
 * Derives a BPMN collaboration from an EPC. Definitions are reused, so both diagrams describe the same process:
 * start and end events stay events, functions become tasks, rules become gateways and executing roles become lanes.
 * Run the automatic layout on the result.
 */
export function epcToBpmn(d: Draft, modelId: Id, o: EpcToBpmnOptions, ctx: Ctx): { modelId: Id; dropped: number } {
  const g = new ModelGraph(d.repo, modelId, ctx.locale)
  if (g.family !== 'epc') throw new Error('Only event-driven process chains can be converted')
  const source = g.model
  const title = nameOf(source, ctx.locale)
  const target = createModel(d, { type: 'bpmn', name: o.name || `${title} (BPMN)`, groupId: o.groupId ?? source.groupId }, ctx)

  const flow = g.flowNodes().filter(n => g.flowIn(n).length + g.flowOut(n).length > 0 || n.def.type === 'function')
  const drop = new Set<Node>()
  if (o.dropTrivialEvents) for (const n of flow) {
    if (n.def.type !== 'event' || g.flowIn(n).length !== 1 || g.flowOut(n).length !== 1) continue
    // An event behind an XOR or OR split names the condition of that branch; it moves onto the connection.
    drop.add(n)
  }
  const laneTypes = o.lanes === 'role' ? ['role', 'position', 'person', 'group', 'orgUnit'] : [o.lanes]
  const laneDef = (n: Node): Id | undefined => {
    if (o.lanes === 'none') return undefined
    const inLane = g.containersOf(n).find(c => laneTypes.includes(c.def.type))
    if (inLane) return inLane.def.id
    const e = n.in.filter(x => laneTypes.includes(x.from.def.type)).sort((a, b) => laneTypes.indexOf(a.from.def.type) - laneTypes.indexOf(b.from.def.type) || rank(a.cxn.type) - rank(b.cxn.type))
    return e[0]?.from.def.id
  }
  const rank = (t: string) => (t === 'executes' || t === 'supports' ? 0 : 1)
  const kept = flow.filter(n => !drop.has(n))
  const own = new Map<Node, Id | undefined>(kept.filter(n => n.def.type === 'function').map(n => [n, laneDef(n)]))
  // Events and gateways follow the step before them, or the one after them at the start.
  for (let pass = 0; pass < 3; pass++) for (const n of kept) {
    if (own.get(n)) continue
    const near = (dir: 'in' | 'out'): Id | undefined => {
      const seen = new Set<Node>(), queue = [n]
      while (queue.length) { const q = queue.shift()!; if (seen.has(q)) continue; seen.add(q); const l = own.get(q); if (l) return l; for (const e of dir === 'in' ? g.flowIn(q) : g.flowOut(q)) queue.push(dir === 'in' ? e.from : e.to) }
      return undefined
    }
    own.set(n, near('in') ?? near('out'))
  }
  const laneIds = [...new Set([...own.values()].filter(x => x !== undefined))]
  if (laneIds.length) placeObject(d, { modelId: target, symbol: 'bpmnPool', name: title, x: 500, y: 200 }, ctx)
  const lanes = new Map<Id, Id>()
  for (const id of laneIds) {
    const type = d.repo.need('obj', id).type
    const symbol = type === 'application' ? 'bpmnSystemLane' : type === 'orgUnit' ? 'bpmnOrgLane' : 'bpmnRoleLane'
    if (symbolOf(symbol).type === type) lanes.set(id, placeObject(d, { modelId: target, symbol, defId: id, x: 500, y: 200 + lanes.size * 150 }, ctx))
    // Positions, persons and groups have no lane symbol; a plain lane carries their name.
    else lanes.set(id, placeObject(d, { modelId: target, symbol: 'bpmnLane', name: nameOf(d.repo.need('obj', id), ctx.locale), x: 500, y: 200 + lanes.size * 150 }, ctx))
  }

  const symbolFor = (n: Node): string => {
    if (n.def.type === 'rule') return { xor: 'bpmnXor', and: 'bpmnAnd', or: 'bpmnOr' }[ruleKind(n.occ.symbol)]
    if (n.def.type === 'event') return !g.flowIn(n).length ? 'bpmnStart' : !g.flowOut(n).length ? 'bpmnEnd' : 'bpmnIntermediate'
    if (n.occ.symbol === 'processInterface' || d.repo.assignmentsOf(n.def.id).some(a => ['epc', 'epcLanes', 'bpmn'].includes(d.repo.as('model', a.modelId)?.type ?? ''))) return 'bpmnCallActivity'
    if (n.occ.symbol === 'systemFunction' || n.def.attrs.automation === 'fully-automated') return 'bpmnServiceTask'
    if (n.def.attrs.automation === 'manual') return 'bpmnManualTask'
    return n.in.some(e => e.cxn.type === 'supports') ? 'bpmnUserTask' : 'bpmnTask'
  }
  const occs = new Map<Node, Id>()
  const put = (n: Node, symbol: string, lane: Id | undefined) => {
    const box = lane ? d.repo.need('occ', lanes.get(lane)!) : undefined
    const at = box ? { x: box.x + 200, y: box.y + box.h / 2 } : { x: n.occ.x, y: n.occ.y }
    // Rules are copied: their symbol belongs to the notation.
    const occ = placeObject(d, { modelId: target, symbol, ...(n.def.type === 'rule' ? { name: nameOf(n.def, ctx.locale) } : { defId: n.def.id }), ...at }, ctx)
    setParent(d, occ, box?.id)
    occs.set(n, occ)
    return occ
  }
  for (const n of kept) put(n, symbolFor(n), own.get(n))

  for (const n of kept) for (const e of g.flowOut(n)) {
    let to = e.to, condition = '', probability = e.cxn.attrs.probability
    for (let i = 0; drop.has(to) && i < 1000; i++) {
      if (n.def.type === 'rule' && ruleKind(n.occ.symbol) !== 'and') condition ||= nameOf(to.def, ctx.locale)
      probability ??= to.def.attrs.probability
      to = g.flowOut(to)[0]!.to
    }
    const s = occs.get(n)!, t = occs.get(to)
    if (!t || s === t) continue
    connect(d, { modelId: target, srcOcc: s, dstOcc: t, attrs: { ...(probability !== undefined ? { probability } : {}), ...(condition ? { condition } : {}) } })
  }
  if (o.data) for (const e of g.edges) {
    const [f, x] = e.from.def.type === 'function' ? [e.from, e.to] : [e.to, e.from]
    if (f.def.type !== 'function' || x.def.type !== 'cluster' || !occs.has(f)) continue
    const occ = occs.get(x) ?? put(x, 'bpmnData', own.get(f))
    connect(d, { modelId: target, srcOcc: e.from === f ? occs.get(f)! : occ, dstOcc: e.from === f ? occ : occs.get(f)! })
  }
  return { modelId: target, dropped: drop.size }
}
