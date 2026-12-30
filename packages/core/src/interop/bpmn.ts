import { newId } from '../ids.ts'
import { attributeTypes, isCatchSymbol, isEndSymbol, isStartSymbol, symbolOf } from '../method/index.ts'
import { escapeXml } from '../render/svg.ts'
import { buildScene } from '../render/scene.ts'
import type { Repo } from '../repo/repo.ts'
import type { Attrs, CxnEntity, CxoEntity, Entity, Id, ModelEntity, ObjEntity, OccEntity, Point, Rect } from '../types.ts'
import { nameOf, normalize, textOf } from '../util.ts'
import { ModelGraph, type Node } from '../checks/graph.ts'
import type { ImportedContent } from './aml.ts'
import { childOf, childrenOf, el, parseXml, type XmlNode } from './xml.ts'

const TASKS: Record<string, string> = {
  bpmnTask: 'task', bpmnUserTask: 'userTask', bpmnServiceTask: 'serviceTask', bpmnManualTask: 'manualTask', bpmnSendTask: 'sendTask', bpmnReceiveTask: 'receiveTask', bpmnScriptTask: 'scriptTask', bpmnRuleTask: 'businessRuleTask',
  bpmnCallActivity: 'callActivity', bpmnSubprocess: 'subProcess', bpmnSubprocessOpen: 'subProcess',
}
const GATEWAYS: Record<string, string> = { bpmnXor: 'exclusiveGateway', bpmnAnd: 'parallelGateway', bpmnOr: 'inclusiveGateway', bpmnEventGateway: 'eventBasedGateway', bpmnComplex: 'complexGateway' }
/** Event symbol suffix → event definition element. */
const TRIGGERS: Record<string, string> = { Message: 'messageEventDefinition', Timer: 'timerEventDefinition', Conditional: 'conditionalEventDefinition', Signal: 'signalEventDefinition', Error: 'errorEventDefinition', Escalation: 'escalationEventDefinition', Terminate: 'terminateEventDefinition' }
const xid = (id: string) => `_${id}`

// ---- export ------------------------------------------------------------------------------------------------------

export function exportBpmn(repo: Repo, modelId: Id, locale = 'en'): string {
  const g = new ModelGraph(repo, modelId, locale)
  if (g.family !== 'bpmn') throw new Error('Only BPMN models can be exported as BPMN. Convert the model first')
  const pools = g.ofType('pool')
  const poolOf = (n: Node) => g.containersOf(n).find(c => c.def.type === 'pool')
  const isLane = (n: Node) => symbolOf(n.occ.symbol).container === 'row' && n.occ.symbol !== 'bpmnPool'
  const parentSub = (n: Node) => g.containersOf(n).find(c => c.occ.symbol === 'bpmnSubprocessOpen')
  const host = (n: Node) => (g.isBoundary(n) ? g.nodes.get(n.occ.parentId!) : undefined)
  const scopeKey = (n: Node) => (parentSub(n) ?? poolOf(n))?.occ.id ?? ''
  const name = (n: Node) => nameOf(n.def, locale) || undefined
  const doc = (n: { attrs: Attrs }) => { const t = textOf(n.attrs.description, locale); return t ? el('documentation', {}, escapeXml(t)) : '' }

  const flows = g.edges.filter(e => ['flow'].includes(tagOf(e.cxn.type)))
  const element = (n: Node): string => {
    const inc = flows.filter(e => e.to === n).map(e => el('incoming', {}, xid(e.cxo.id))), out = flows.filter(e => e.from === n).map(e => el('outgoing', {}, xid(e.cxo.id)))
    const s = n.occ.symbol, base = { id: xid(n.occ.id), name: name(n) }
    if (s in TASKS) {
      const loop = n.def.attrs.loop
      const multi = loop === 'standard-loop' ? el('standardLoopCharacteristics') : loop === 'parallel-multi-instance' ? el('multiInstanceLoopCharacteristics', { isSequential: false }) : loop === 'sequential-multi-instance' ? el('multiInstanceLoopCharacteristics', { isSequential: true }) : ''
      const inner = s === 'bpmnSubprocessOpen' ? content(n.occ.id) : []
      return el(TASKS[s]!, base, [doc(n.def), ...inc, ...out, multi, ...inner])
    }
    if (s in GATEWAYS) { const def = flows.find(e => e.from === n && e.cxo.flow === 'default'); return el(GATEWAYS[s]!, { ...base, gatewayDirection: inc.length > 1 && out.length <= 1 ? 'Converging' : out.length > 1 && inc.length <= 1 ? 'Diverging' : inc.length > 1 ? 'Mixed' : undefined, default: def ? xid(def.cxo.id) : undefined }, [doc(n.def), ...inc, ...out]) }
    const trigger = Object.keys(TRIGGERS).find(k => s.endsWith(k))
    const timer = textOf(n.def.attrs.timer)
    const def = trigger ? el(TRIGGERS[trigger]!, { id: xid(`${n.occ.id}_def`) }, trigger === 'Timer' && timer ? el(/^R/.test(timer) ? 'timeCycle' : /^P/.test(timer) ? 'timeDuration' : 'timeDate', {}, escapeXml(timer)) : trigger === 'Conditional' ? el('condition', {}, escapeXml(name(n) ?? '')) : '')
      : s.startsWith('bpmnLink') ? el('linkEventDefinition', { id: xid(`${n.occ.id}_def`), name: name(n) ?? 'Link' }) : ''
    const at = host(n)
    if (at) return el('boundaryEvent', { ...base, attachedToRef: xid(at.occ.id) }, [doc(n.def), ...out, def])
    const kind = isStartSymbol(s) ? 'startEvent' : isEndSymbol(s) ? 'endEvent' : isCatchSymbol(s) && s !== 'bpmnIntermediate' || s === 'bpmnLinkCatch' ? 'intermediateCatchEvent' : 'intermediateThrowEvent'
    return el(kind, base, [doc(n.def), ...inc, ...out, def])
  }
  const isFlowNode = (n: Node) => ['function', 'event', 'rule'].includes(n.def.type)
  /** Everything directly inside a pool, an open subprocess, or the diagram itself. */
  function content(scope: string): string[] {
    const inside = [...g.nodes.values()].filter(n => scopeKey(n) === scope && n.occ.id !== scope && n.def.type !== 'pool' && !isLane(n))
    const out = inside.filter(isFlowNode).map(element)
    for (const e of flows) if (scopeKey(e.from) === scope && scopeKey(e.to) === scope && isFlowNode(e.from) && isFlowNode(e.to)) {
      const cond = textOf(e.cxn.attrs.condition, locale)
      out.push(el('sequenceFlow', { id: xid(e.cxo.id), sourceRef: xid(e.from.occ.id), targetRef: xid(e.to.occ.id), name: cond || undefined }, cond && e.cxo.flow === 'conditional' ? el('conditionExpression', { 'xsi:type': 'tFormalExpression' }, escapeXml(cond)) : ''))
    }
    for (const n of inside.filter(q => q.def.type === 'cluster')) {
      if (n.occ.symbol === 'bpmnDataStore') out.push(el('dataStoreReference', { id: xid(n.occ.id), name: name(n), dataStoreRef: xid(`${n.def.id}_store`) }))
      else out.push(el('dataObject', { id: xid(`${n.occ.id}_data`) }), el('dataObjectReference', { id: xid(n.occ.id), name: name(n), dataObjectRef: xid(`${n.occ.id}_data`) }))
    }
    for (const n of inside.filter(q => q.def.type === 'annotation')) out.push(el('textAnnotation', { id: xid(n.occ.id) }, el('text', {}, escapeXml(name(n) ?? ''))))
    for (const e of g.edges) if (!flows.includes(e) && e.cxn.type !== 'messageFlow' && [e.from, e.to].some(n => ['cluster', 'annotation'].includes(n.def.type)) && scopeKey(e.from) === scope) out.push(el('association', { id: xid(e.cxo.id), sourceRef: xid(e.from.occ.id), targetRef: xid(e.to.occ.id), associationDirection: e.from.def.type === 'annotation' || e.to.def.type === 'annotation' ? 'None' : 'One' }))
    return out
  }
  const lanes = (scope: string): string => {
    const list = [...g.nodes.values()].filter(n => isLane(n) && (n.occ.parentId ?? '') === scope)
    return list.length ? el('laneSet', { id: xid(`${scope || modelId}_lanes`) }, list.sort((a, b) => a.occ.y - b.occ.y).map(l => el('lane', { id: xid(l.occ.id), name: name(l) }, [...[...g.nodes.values()].filter(n => isFlowNode(n) && !parentSub(n) && g.containersOf(n).find(isLane) === l).map(n => el('flowNodeRef', {}, xid(n.occ.id))), lanes(l.occ.id).replace('<laneSet', '<childLaneSet').replace('</laneSet>', '</childLaneSet>')]))) : ''
  }
  const processes: string[] = []
  const participants: string[] = []
  for (const p of pools) {
    const body = [lanes(p.occ.id), ...content(p.occ.id)].filter(Boolean)
    const pid = xid(`${p.occ.id}_process`)
    if (body.length) processes.push(el('process', { id: pid, name: name(p), isExecutable: false }, body))
    participants.push(el('participant', { id: xid(p.occ.id), name: name(p), processRef: body.length ? pid : undefined }))
  }
  const loose = [lanes(''), ...content('')].filter(Boolean)
  if (loose.length || !pools.length) processes.push(el('process', { id: xid(`${modelId}_process`), name: nameOf(g.model, locale), isExecutable: false }, [doc(g.model), ...loose]))
  const messages = g.edges.filter(e => e.cxn.type === 'messageFlow').map(e => el('messageFlow', { id: xid(e.cxo.id), sourceRef: xid(e.from.occ.id), targetRef: xid(e.to.occ.id), name: textOf(e.cxn.attrs.condition, locale) || undefined }))
  const stores = [...new Map(g.ofType('cluster').filter(n => n.occ.symbol === 'bpmnDataStore').map(n => [n.def.id, n])).values()].map(n => el('dataStore', { id: xid(`${n.def.id}_store`), name: name(n) }))

  const scene = buildScene(repo, modelId, { locale })
  const written = new Set([...[...processes, ...messages].join('').matchAll(/ id="_([^"]+)"/g)].map(m => m[1]!))
  const b = (r: Rect) => el('dc:Bounds', { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h) })
  const di = [
    ...scene.nodes.map(n => el('bpmndi:BPMNShape', { id: xid(`${n.id}_di`), bpmnElement: xid(n.id), isHorizontal: n.sym.container === 'row' ? true : undefined, isExpanded: n.occ.symbol === 'bpmnSubprocessOpen' ? true : n.occ.symbol === 'bpmnSubprocess' ? false : undefined }, [b(n.rect)])),
    ...scene.edges.filter(e => written.has(e.id)).map(e => el('bpmndi:BPMNEdge', { id: xid(`${e.id}_di`), bpmnElement: xid(e.id) }, e.points.map(p => el('di:waypoint', { x: Math.round(p.x), y: Math.round(p.y) })))),
  ]
  const collab = pools.length ? el('collaboration', { id: xid(`${modelId}_collab`) }, [...participants, ...messages]) : ''
  return `<?xml version="1.0" encoding="UTF-8"?>\n${el('definitions', {
    xmlns: 'http://www.omg.org/spec/BPMN/20100524/MODEL', 'xmlns:bpmndi': 'http://www.omg.org/spec/BPMN/20100524/DI', 'xmlns:dc': 'http://www.omg.org/spec/DD/20100524/DC', 'xmlns:di': 'http://www.omg.org/spec/DD/20100524/DI', 'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    id: xid(`${modelId}_definitions`), name: nameOf(g.model, locale), targetNamespace: 'urn:process-designer', exporter: 'Process Designer', exporterVersion: '1.0',
  }, [...stores, collab, ...processes, el('bpmndi:BPMNDiagram', { id: xid(`${modelId}_diagram`) }, [el('bpmndi:BPMNPlane', { id: xid(`${modelId}_plane`), bpmnElement: pools.length ? xid(`${modelId}_collab`) : xid(`${modelId}_process`) }, di)])])}\n`
}
const FLOW = new Set(['activates', 'creates', 'precedes', 'leadsToRule', 'leadsToEvent', 'evaluatedBy', 'links', 'occursBefore'])
const tagOf = (type: string) => (FLOW.has(type) ? 'flow' : 'other')

// ---- import ------------------------------------------------------------------------------------------------------

const taskSymbol = new Map(Object.entries(TASKS).filter(([s]) => !s.startsWith('bpmnSub')).map(([s, t]) => [t, s]))
const gatewaySymbol = new Map(Object.entries(GATEWAYS).map(([s, t]) => [t, s]))
const flowType = (a: string, b: string): string =>
  (({ 'event>function': 'activates', 'function>event': 'creates', 'function>function': 'precedes', 'function>rule': 'leadsToRule', 'rule>function': 'activates', 'rule>event': 'leadsToEvent', 'event>rule': 'evaluatedBy', 'rule>rule': 'links', 'event>event': 'occursBefore' }) as Record<string, string>)[`${a}>${b}`] ?? 'related'

export interface BpmnImportOptions { name?: string; groupId: Id; locale?: string; /** Existing definitions offered for reuse by type and name. */ repo?: Repo }

/** Reads BPMN 2.0. Lanes, pools, tasks and data become definitions; those that already exist by name are reused. */
export function importBpmn(xml: string, opts: BpmnImportOptions): ImportedContent & { reused: number } {
  const doc = parseXml(xml)
  if (doc.local !== 'definitions') throw new Error('This is not a BPMN 2.0 file')
  const locale = opts.locale ?? 'en'
  const entities: Entity[] = [], notes = new Map<string, number>()
  const note = (s: string) => notes.set(s, (notes.get(s) ?? 0) + 1)
  const collab = childOf(doc, 'collaboration'), processes = childrenOf(doc, 'process')
  const stores = new Map(childrenOf(doc, 'dataStore').map(s => [s.attrs.id, s.attrs.name]))
  const title = opts.name || doc.attrs.name || processes.find(p => p.attrs.name)?.attrs.name || 'Imported BPMN diagram'
  const model: ModelEntity = { kind: 'model', id: newId(), type: 'bpmn', groupId: opts.groupId, attrs: { name: { [locale]: title } }, status: 'draft', createdAt: Date.now() }
  entities.push(model)

  const bounds = new Map<string, Rect>(), way = new Map<string, Point[]>(), expanded = new Map<string, boolean>()
  for (const dg of childrenOf(doc, 'BPMNDiagram')) for (const plane of childrenOf(dg, 'BPMNPlane')) for (const s of plane.children) {
    const ref = s.attrs.bpmnElement ?? ''
    if (s.local === 'BPMNShape') {
      const b = childOf(s, 'Bounds')
      const r = { x: Number(b?.attrs.x), y: Number(b?.attrs.y), w: Number(b?.attrs.width), h: Number(b?.attrs.height) }
      if (Object.values(r).every(Number.isFinite) && !bounds.has(ref)) bounds.set(ref, r)
      if (s.attrs.isExpanded) expanded.set(ref, s.attrs.isExpanded === 'true')
      if (s.attrs.isHorizontal === 'false') note('Vertical pools are shown horizontally; run the automatic layout')
    } else if (s.local === 'BPMNEdge') way.set(ref, childrenOf(s, 'waypoint').map(p => ({ x: Number(p.attrs.x), y: Number(p.attrs.y) })))
  }
  let missing = 0, reused = 0
  const defs = new Map<string, Id>(), occs = new Map<string, OccEntity>(), types = new Map<Id, string>()
  const byName = new Map<string, Id>()
  const define = (type: string, name: string, attrs: Attrs, symbol: string, share: boolean): Id => {
    const key = `${type}|${normalize(name)}`
    if (share && name) {
      const here = byName.get(key)
      if (here) return here
      const known = opts.repo?.objsOfType(type).find(o => normalize(nameOf(o, locale)) === normalize(name) || normalize(nameOf(o)) === normalize(name))
      if (known) { reused++; byName.set(key, known.id); if (!entities.some(e => e.id === known.id)) entities.push(known); types.set(known.id, type); return known.id }
    }
    const o: ObjEntity = { kind: 'obj', id: newId(), type, groupId: opts.groupId, attrs: name ? { name: { [locale]: name }, ...attrs } : attrs }
    if (!symbolOf(symbol).container) o.symbol = symbol
    entities.push(o); types.set(o.id, type)
    if (share && name) byName.set(key, o.id)
    return o.id
  }
  const place = (ref: string, defId: Id, symbol: string, parent?: string) => {
    const s = symbolOf(symbol)
    let r = bounds.get(ref)
    if (!r) { missing++; r = { x: 60 + (missing % 8) * 170, y: 60 + Math.floor(missing / 8) * 130, w: s.w, h: s.h } }
    const o: OccEntity = { kind: 'occ', id: newId(), modelId: model.id, defId, symbol, x: Math.round(r.x), y: Math.round(r.y), w: Math.max(16, Math.round(r.w)), h: Math.max(16, Math.round(r.h)), z: s.container ? 0 : entities.length }
    const p = parent && occs.get(parent)
    if (p) o.parentId = p.id
    entities.push(o); occs.set(ref, o); defs.set(ref, defId)
  }
  const docOf = (n: XmlNode): Attrs => { const t = childrenOf(n, 'documentation').map(d => d.text.trim()).filter(Boolean).join('\n'); return t ? { description: { [locale]: t } } : {} }
  const laneType = (name: string): [string, string] => {
    for (const [type, symbol] of [['role', 'bpmnRoleLane'], ['orgUnit', 'bpmnOrgLane'], ['application', 'bpmnSystemLane']] as const) if (opts.repo?.objsOfType(type).some(o => normalize(nameOf(o, locale)) === normalize(name))) return [type, symbol]
    return ['role', 'bpmnRoleLane']
  }

  const laneOf = new Map<string, string>()
  const readLanes = (set: XmlNode | undefined, parent: string | undefined) => {
    for (const l of childrenOf(set, 'lane')) {
      const id = l.attrs.id ?? newId(), nm = l.attrs.name ?? ''
      const [type, symbol] = nm ? laneType(nm) : ['lane', 'bpmnLane'] as const
      place(id, define(type, nm, {}, symbol, true), symbol, parent)
      for (const f of childrenOf(l, 'flowNodeRef')) laneOf.set(f.text.trim(), id)
      readLanes(childOf(l, 'childLaneSet'), id)
    }
  }
  const eventSymbol = (n: XmlNode): string => {
    const def = n.children.find(c => c.local.endsWith('EventDefinition') || c.local === 'eventDefinitionRef')?.local
    const trigger = Object.entries(TRIGGERS).find(([, e]) => e === def)?.[0]
    const kind = { startEvent: 'bpmnStart', endEvent: 'bpmnEnd', intermediateCatchEvent: 'bpmnCatch', intermediateThrowEvent: 'bpmnThrow', boundaryEvent: 'bpmnCatch' }[n.local]!
    if (def === 'linkEventDefinition') return n.local === 'intermediateCatchEvent' ? 'bpmnLinkCatch' : 'bpmnLinkThrow'
    const wanted = trigger ? kind + trigger : kind === 'bpmnCatch' || kind === 'bpmnThrow' ? 'bpmnIntermediate' : kind
    if (symbolOf(wanted).id === wanted) return wanted
    note(`${n.local} with ${def} was imported without its trigger`)
    return kind === 'bpmnCatch' || kind === 'bpmnThrow' ? 'bpmnIntermediate' : kind
  }
  const pendingFlows: { n: XmlNode; kind: 'sequence' | 'message' | 'association' }[] = []
  const readScope = (scope: XmlNode, container: string | undefined) => {
    for (const n of scope.children) {
      const id = n.attrs.id ?? '', name = n.attrs.name ?? ''
      const parent = laneOf.get(id) ?? container
      const loop: Attrs = childOf(n, 'standardLoopCharacteristics') ? { loop: 'standard-loop' } : childOf(n, 'multiInstanceLoopCharacteristics') ? { loop: childOf(n, 'multiInstanceLoopCharacteristics')!.attrs.isSequential === 'true' ? 'sequential-multi-instance' : 'parallel-multi-instance' } : {}
      if (taskSymbol.has(n.local)) { const s = taskSymbol.get(n.local)!; place(id, define('function', name, { ...docOf(n), ...loop }, s, true), s, parent) }
      else if (n.local === 'subProcess' || n.local === 'transaction' || n.local === 'adHocSubProcess') {
        const open = expanded.get(id) ?? n.children.some(c => bounds.has(c.attrs.id ?? ''))
        const s = open ? 'bpmnSubprocessOpen' : 'bpmnSubprocess'
        place(id, define('function', name, { ...docOf(n), ...loop }, s, true), s, parent)
        if (open) readScope(n, id)
        else if (n.children.some(c => c.local.endsWith('Task') || c.local === 'task')) note(`The contents of the collapsed subprocess “${name}” were not imported`)
        if (n.attrs.triggeredByEvent === 'true') note('Event subprocesses are imported as ordinary subprocesses')
      } else if (gatewaySymbol.has(n.local)) { const s = gatewaySymbol.get(n.local)!; place(id, define('rule', name, docOf(n), s, false), s, parent) }
      else if (/Event$/.test(n.local)) {
        const s = eventSymbol(n), t = childOf(n, 'timerEventDefinition')
        const timer = t && (childOf(t, 'timeCycle') ?? childOf(t, 'timeDuration') ?? childOf(t, 'timeDate'))?.text.trim()
        const make = () => place(id, define('event', name, { ...docOf(n), ...(timer ? { timer } : {}) }, s, !!name), s, n.local === 'boundaryEvent' ? n.attrs.attachedToRef : parent)
        if (n.local === 'boundaryEvent' && !occs.has(n.attrs.attachedToRef ?? '')) deferred.push(make)
        else make()
      } else if (n.local === 'dataObjectReference') place(id, define('cluster', name, docOf(n), 'bpmnData', true), 'bpmnData', parent)
      else if (n.local === 'dataStoreReference') place(id, define('cluster', name || stores.get(n.attrs.dataStoreRef) || '', docOf(n), 'bpmnDataStore', true), 'bpmnDataStore', parent)
      else if (n.local === 'textAnnotation') place(id, define('annotation', childOf(n, 'text')?.text.trim() ?? '', {}, 'bpmnAnnotation', false), 'bpmnAnnotation', parent)
      else if (n.local === 'sequenceFlow') pendingFlows.push({ n, kind: 'sequence' })
      else if (n.local === 'association') pendingFlows.push({ n, kind: 'association' })
      if (n.local.endsWith('Task') || n.local === 'task' || n.local === 'callActivity') for (const a of n.children) {
        if (a.local === 'dataInputAssociation') { const from = childOf(a, 'sourceRef')?.text.trim(); if (from) pendingFlows.push({ n: { ...a, attrs: { id: a.attrs.id ?? '', sourceRef: from, targetRef: id } }, kind: 'association' }) }
        if (a.local === 'dataOutputAssociation') { const to = childOf(a, 'targetRef')?.text.trim(); if (to) pendingFlows.push({ n: { ...a, attrs: { id: a.attrs.id ?? '', sourceRef: id, targetRef: to } }, kind: 'association' }) }
      }
    }
  }
  const deferred: (() => void)[] = []
  const done = new Set<XmlNode>()
  for (const p of childrenOf(collab, 'participant')) {
    const id = p.attrs.id ?? newId()
    place(id, define('pool', p.attrs.name ?? '', docOf(p), 'bpmnPool', true), 'bpmnPool')
    const proc = processes.find(x => x.attrs.id === p.attrs.processRef)
    if (proc) { done.add(proc); for (const s of childrenOf(proc, 'laneSet')) readLanes(s, id); readScope(proc, id) }
  }
  for (const proc of processes) if (!done.has(proc)) { for (const s of childrenOf(proc, 'laneSet')) readLanes(s, undefined); readScope(proc, undefined); Object.assign(model.attrs, docOf(proc)) }
  for (const f of deferred) f()
  if (collab) { readScope({ ...collab, children: childrenOf(collab, 'textAnnotation').concat(childrenOf(collab, 'association')) }, undefined); for (const m of childrenOf(collab, 'messageFlow')) pendingFlows.push({ n: m, kind: 'message' }) }

  const defaults = new Set<string>()
  const scan = (n: XmlNode) => { if (n.attrs.default) defaults.add(n.attrs.default); n.children.forEach(scan) }
  processes.forEach(scan)
  const known = new Map<string, CxnEntity>()
  for (const { n, kind } of pendingFlows) {
    const s = occs.get(n.attrs.sourceRef ?? ''), t = occs.get(n.attrs.targetRef ?? '')
    if (!s || !t) { note('A connection leads to an element that was not imported'); continue }
    const a = types.get(s.defId)!, b = types.get(t.defId)!
    const type = kind === 'message' ? 'messageFlow' : kind === 'sequence' ? flowType(a, b) : a === 'annotation' || b === 'annotation' ? 'annotates' : a === 'cluster' && b === 'function' ? 'inputFor' : a === 'function' && b === 'cluster' ? 'hasOutput' : 'related'
    const key = `${s.defId}|${t.defId}|${type}`
    let c = known.get(key)
    if (!c) {
      const cond = childOf(n, 'conditionExpression')?.text.trim() || n.attrs.name
      c = { kind: 'cxn', id: newId(), type, src: s.defId, dst: t.defId, attrs: cond ? { condition: cond } : {} }
      known.set(key, c); entities.push(c)
    }
    const e: CxoEntity = { kind: 'cxo', id: newId(), modelId: model.id, cxnId: c.id, srcOcc: s.id, dstOcc: t.id }
    if (defaults.has(n.attrs.id ?? '')) e.flow = 'default'
    else if (childOf(n, 'conditionExpression') && a === 'function') e.flow = 'conditional'
    const pts = way.get(n.attrs.id ?? '')?.slice(1, -1).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }))
    if (pts?.length) e.points = pts
    entities.push(e)
  }
  if (!attributeTypes.has('condition')) throw new Error('Method is incomplete')
  return { entities, reused, needsLayout: missing > 0, warnings: [...notes].map(([t, n]) => (n > 1 ? `${t} (${n} times)` : t)) }
}
