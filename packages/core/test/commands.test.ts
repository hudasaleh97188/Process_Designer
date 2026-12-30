import { describe, expect, it } from 'vitest'
import { compose } from '../src/commands/draft.ts'
import * as edit from '../src/commands/edit.ts'
import { consolidate } from '../src/commands/consolidate.ts'
import { copySelection, createObjectVariant, duplicateModel, insertFragment, paste, saveFragment } from '../src/commands/copy.ts'
import { commands, InvalidArguments, runCommands } from '../src/commands/registry.ts'
import { completeTransaction, DanglingReference } from '../src/repo/cascade.ts'
import { nameOf } from '../src/util.ts'
import { append, ctx, defOf, link, place, run, sampleEpc, setup, snapshot } from './helpers.ts'

describe('definitions and occurrences', () => {
  it('renames every appearance through the definition', () => {
    const { repo, root, model } = setup()
    const a = place(repo, model, 'role', 'Clerk')
    const other = run(repo, d => edit.createModel(d, { type: 'orgChart', name: 'Org', groupId: root }, ctx))
    const b = place(repo, other, 'role', '', 0, 0, { defId: defOf(repo, a) })
    run(repo, d => edit.setAttribute(d, { id: defOf(repo, a), attr: 'name', value: 'Sales clerk' }, ctx))
    expect(nameOf(repo.as('obj', defOf(repo, b)))).toBe('Sales clerk')
    expect(repo.occsOfDef(defOf(repo, a))).toHaveLength(2)
  })

  it('keeps the definition when an occurrence is removed, and reports it as unused', () => {
    const { repo, model } = setup()
    const a = place(repo, model, 'function', 'Check')
    const def = defOf(repo, a)
    const unused = run(repo, d => edit.removeFromModel(d, { ids: [a] }))
    expect(unused).toEqual([def])
    expect(repo.as('obj', def)).toBeDefined()
    expect(repo.occsIn(model)).toHaveLength(0)
  })

  it('deletes with objects only what no other model uses', () => {
    const { repo, root, model } = setup()
    const shared = place(repo, model, 'role', 'Shared'), own = place(repo, model, 'role', 'Own')
    const m2 = run(repo, d => edit.createModel(d, { type: 'orgChart', name: 'Org', groupId: root }, ctx))
    place(repo, m2, 'role', '', 0, 0, { defId: defOf(repo, shared) })
    const [s, o] = [defOf(repo, shared), defOf(repo, own)]
    run(repo, d => edit.deleteItems(d, { ids: [model], withObjects: true }))
    expect(repo.has(s)).toBe(true)
    expect(repo.has(o)).toBe(false)
  })

  it('removes a drawn relationship with its last occurrence but keeps a stated one', () => {
    const { repo, model, root } = setup()
    const f = place(repo, model, 'function', 'Check', 0, 0), r = place(repo, model, 'role', 'Clerk', 300, 0)
    const c = link(repo, model, r, f)
    const rel = repo.need('cxo', c).cxnId
    run(repo, d => edit.removeFromModel(d, { ids: [c] }))
    expect(repo.has(rel)).toBe(false)
    run(repo, d => edit.setRelationship(d, { src: defOf(repo, r), dst: defOf(repo, f), type: 'executes', on: true }))
    const m2 = run(repo, d => edit.createModel(d, { type: 'fad', name: 'FAD', groupId: root }, ctx))
    const f2 = place(repo, m2, 'function', '', 0, 0, { defId: defOf(repo, f) }), r2 = place(repo, m2, 'role', '', 300, 0, { defId: defOf(repo, r) })
    const c2 = link(repo, m2, r2, f2)
    run(repo, d => edit.removeFromModel(d, { ids: [c2] }))
    expect(repo.cxnsFrom(defOf(repo, r)).map(x => x.type)).toEqual(['executes'])
  })
})

describe('connecting', () => {
  it('picks the method’s preferred type and turns the arrow when only the opposite is valid', () => {
    const { repo, model } = setup()
    const e = place(repo, model, 'event', 'Started', 0, 0), f = place(repo, model, 'function', 'Check', 0, 200), r = place(repo, model, 'role', 'Clerk', 300, 200)
    const type = (id: string) => repo.need('cxn', repo.need('cxo', id).cxnId).type
    expect(type(link(repo, model, e, f))).toBe('activates')
    const c = link(repo, model, f, r)
    expect(type(c)).toBe('executes')
    expect(repo.need('cxo', c).srcOcc).toBe(r)
  })
  it('refuses what the method does not allow', () => {
    const { repo, model } = setup()
    const e = place(repo, model, 'event', 'Started'), r = place(repo, model, 'role', 'Clerk', 300, 0)
    expect(() => link(repo, model, e, r)).toThrow(/does not allow/)
    expect(() => link(repo, model, e, e)).toThrow(/itself/)
    expect(() => place(repo, model, 'bpmnTask', 'x')).toThrow(/not allowed/)
  })
  it('does not draw the same connection twice', () => {
    const { repo, model } = setup()
    const e = place(repo, model, 'event', 'Started'), f = place(repo, model, 'function', 'Check', 0, 200)
    expect(link(repo, model, e, f)).toBe(link(repo, model, e, f))
  })
  it('inserts an object into a connection and makes room', () => {
    const { repo, model } = setup()
    const f1 = place(repo, model, 'function', 'A', 200, 50), f2 = append(repo, f1, 'function', 'B')
    const below = append(repo, f2, 'event', 'Done')
    const y = repo.need('occ', below).y
    const cxo = repo.cxosFrom(f1)[0]!.id
    const x = run(repo, d => edit.insertOnConnection(d, { cxoId: cxo, symbol: 'event', name: 'Between' }, ctx))
    const [a, b, c] = [f1, x, f2].map(id => repo.need('occ', id))
    expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.h + 30)
    expect(c!.y).toBeGreaterThanOrEqual(b!.y + b!.h + 30)
    expect(repo.need('occ', below).y).toBeGreaterThan(y)
    expect(repo.cxosFrom(f1).map(q => q.dstOcc)).toEqual([x])
    expect(repo.cxosFrom(x).map(q => q.dstOcc)).toEqual([f2])
  })
  it('reverses, retypes and reconnects', () => {
    const { repo, model } = setup()
    const a = place(repo, model, 'function', 'A'), b = place(repo, model, 'function', 'B', 0, 200), c = place(repo, model, 'function', 'C', 0, 400), r = place(repo, model, 'role', 'R', 300, 0)
    const ab = link(repo, model, a, b)
    const x = run(repo, d => edit.reverseConnection(d, { cxoId: ab }))
    expect(repo.need('cxo', x)).toMatchObject({ srcOcc: b, dstOcc: a })
    const y = run(repo, d => edit.reconnect(d, { cxoId: x, end: 'dst', occId: c }))
    expect(repo.need('cxo', y)).toMatchObject({ srcOcc: b, dstOcc: c })
    expect(repo.findCxn(defOf(repo, b), defOf(repo, a), 'precedes')).toBeUndefined()
    const e = link(repo, model, r, a)
    run(repo, d => edit.changeConnectionType(d, { cxoId: e, type: 'accountableFor' }))
    expect(repo.cxnsFrom(defOf(repo, r)).map(q => q.type)).toEqual(['accountableFor'])
  })
  it('places appended satellites without overlap', () => {
    const { repo, model } = setup()
    const f = place(repo, model, 'function', 'Check', 400, 100)
    for (const n of ['A', 'B', 'C', 'D']) append(repo, f, 'role', n)
    const occs = repo.occsIn(model)
    for (const p of occs) for (const q of occs) if (p !== q) expect(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y).toBe(true)
  })
})

describe('lanes and containers', () => {
  it('derives responsibility from the lane and updates it when the function moves', () => {
    const { repo, model } = setup('bpmn')
    const pool = place(repo, model, 'bpmnPool', 'Company', 500, 200)
    const l1 = place(repo, model, 'bpmnRoleLane', 'Clerk', 500, 200), l2 = place(repo, model, 'bpmnRoleLane', 'Manager', 500, 300)
    expect(repo.need('occ', l1).parentId).toBe(pool)
    const [a, b, p] = [l1, l2, pool].map(id => repo.need('occ', id))
    expect(b!.y).toBe(a!.y + a!.h)
    expect(p!.h).toBe(a!.h + b!.h)
    const t = place(repo, model, 'bpmnTask', 'Check', a!.x + 300, a!.y + a!.h / 2)
    expect(repo.need('occ', t).parentId).toBe(l1)
    expect(repo.findCxn(defOf(repo, l1), defOf(repo, t), 'executes')?.origin).toBe('container')
    run(repo, d => edit.moveOccurrences(d, { ids: [t], dx: 0, dy: a!.h }))
    expect(repo.findCxn(defOf(repo, l1), defOf(repo, t), 'executes')).toBeUndefined()
    expect(repo.findCxn(defOf(repo, l2), defOf(repo, t), 'executes')).toBeDefined()
    const x = repo.need('occ', t).x
    run(repo, d => edit.moveOccurrences(d, { ids: [pool], dx: 100, dy: 0 }))
    expect(repo.need('occ', t).x).toBe(x + 100)
    expect(repo.need('occ', l2).x).toBe(b!.x + 100)
  })
  it('swaps lanes by dragging and closes the gap when one is removed', () => {
    const { repo, model } = setup('epcLanes')
    const [a, b, c] = ['A', 'B', 'C'].map((n, i) => place(repo, model, 'roleLane', n, 200 + i * 270, 300)) as [string, string, string]
    const t = place(repo, model, 'function', 'Check', repo.need('occ', b).x + 120, 200)
    run(repo, d => edit.moveOccurrences(d, { ids: [a], dx: 300, dy: 0 }))
    const xs = () => [a, b, c].map(id => repo.as('occ', id)?.x)
    expect(xs()[1]!).toBeLessThan(xs()[0]!)
    expect(repo.need('occ', t).parentId).toBe(b)
    run(repo, d => edit.removeFromModel(d, { ids: [a] }))
    const B = repo.need('occ', b), C = repo.need('occ', c)
    expect(C.x).toBe(B.x + B.w)
  })
  it('attaches an intermediate event to the border of a task', () => {
    const { repo, model } = setup('bpmn')
    const t = place(repo, model, 'bpmnTask', 'Wait', 300, 200)
    const e = place(repo, model, 'bpmnCatchTimer', '2 days', 330, 232)
    const T = repo.need('occ', t), E = repo.need('occ', e)
    expect(E.parentId).toBe(t)
    expect(E.y + E.h / 2).toBe(T.y + T.h)
    run(repo, d => edit.moveOccurrences(d, { ids: [t], dx: 50, dy: 10 }))
    expect(repo.need('occ', e)).toMatchObject({ x: E.x + 50, y: E.y + 10, parentId: t })
  })
})

describe('copying', () => {
  it('pastes occurrences, definitions and variants', () => {
    const s = sampleEpc()
    const { repo, root } = s
    const clip = copySelection(repo, [s.start, s.check])
    const target = run(repo, d => edit.createModel(d, { type: 'epc', name: 'Target', groupId: root }, ctx))
    const defs = repo.countKind('obj'), cxns = repo.countKind('cxn')
    run(repo, d => paste(d, { modelId: target, clip, mode: 'occurrence' }))
    expect(repo.countKind('obj')).toBe(defs)
    expect(repo.countKind('cxn')).toBe(cxns)
    expect(repo.cxosIn(target)).toHaveLength(1)
    run(repo, d => paste(d, { modelId: target, clip, mode: 'definition' }))
    expect(repo.countKind('obj')).toBe(defs + 2)
    run(repo, d => paste(d, { modelId: target, clip, mode: 'variant' }))
    expect(repo.variantsOf(defOf(repo, s.check))).toHaveLength(1)
    const at = repo.occsIn(target).map(o => `${o.x},${o.y}`)
    expect(new Set(at).size).toBe(at.length)
  })
  it('converts symbols between model types and brings definitions into another database', () => {
    const s = sampleEpc()
    const clip = copySelection(s.repo, [s.start, s.check, s.clerk])
    const { repo, model } = setup('bpmn')
    const r = run(repo, d => paste(d, { modelId: model, clip, mode: 'occurrence', at: { x: 0, y: 0 } }))
    expect(r.skipped).toBe(1)
    expect(repo.occsIn(model).map(o => o.symbol).sort()).toEqual(['bpmnStart', 'bpmnTask'])
    expect(repo.has(defOf(s.repo, s.check))).toBe(true)
  })
  it('duplicates a model as a variant', () => {
    const s = sampleEpc()
    const copy = run(s.repo, d => duplicateModel(d, { modelId: s.model, name: 'Austria', mode: 'variant' }, ctx))
    expect(s.repo.variantsOf(s.model).map(v => v.id)).toEqual([copy])
    expect(s.repo.occsIn(copy)).toHaveLength(s.repo.occsIn(s.model).length)
    expect(s.repo.cxosIn(copy)).toHaveLength(s.repo.cxosIn(s.model).length)
  })
  it('fragments always create new definitions', () => {
    const s = sampleEpc()
    const id = run(s.repo, d => saveFragment(d, { name: 'Approval', modelType: 'epc', ids: [s.check, s.split, s.clerk] }))
    const n = s.repo.countKind('obj')
    const r = run(s.repo, d => insertFragment(d, { fragmentId: id, modelId: s.model, at: { x: 1000, y: 0 } }))
    expect(r.ids).toHaveLength(3)
    expect(s.repo.countKind('obj')).toBe(n + 3)
  })
  it('creates an object variant that keeps assignments', () => {
    const s = sampleEpc()
    const def = defOf(s.repo, s.check)
    run(s.repo, d => edit.createAssignedModel(d, { ownerId: def, type: 'fad' }, ctx))
    const v = run(s.repo, d => createObjectVariant(d, { objId: def }, ctx))
    expect(s.repo.need('obj', v).masterId).toBe(def)
    expect(s.repo.assignmentsOf(v)).toHaveLength(1)
  })
})

describe('consolidation', () => {
  it('moves everything to the master and fills only undisputed attributes', () => {
    const { repo, model } = setup()
    const f = place(repo, model, 'function', 'Check', 0, 0), g = place(repo, model, 'function', 'Pay', 0, 200)
    const [a, b, c] = ['SAP', 'SAP ERP', 'Sap'].map((n, i) => place(repo, model, 'application', n, 300, i * 100)) as [string, string, string]
    link(repo, model, a, f); link(repo, model, b, f); link(repo, model, c, g)
    const set = (o: string, attr: string, value: string) => run(repo, d => edit.setAttribute(d, { id: defOf(repo, o), attr, value }, ctx))
    set(b, 'vendor', 'SAP SE'); set(c, 'vendor', 'SAP SE'); set(b, 'version', '1'); set(c, 'version', '2')
    const [A, B, C] = [a, b, c].map(o => defOf(repo, o)) as [string, string, string]
    const r = run(repo, d => consolidate(d, { masterId: A, ids: [B, C] }))
    expect(r).toEqual({ merged: 2, conflicts: ['version'] })
    expect(repo.need('obj', A).attrs).toMatchObject({ name: { en: 'SAP' }, vendor: 'SAP SE' })
    expect(repo.need('obj', A).attrs.version).toBeUndefined()
    expect(repo.has(B) || repo.has(C)).toBe(false)
    expect(repo.occsOfDef(A)).toHaveLength(3)
    expect(repo.cxnsFrom(A).map(x => x.dst).sort()).toEqual([defOf(repo, f), defOf(repo, g)].sort())
    expect(repo.cxosIn(model)).toHaveLength(3)
  })
})

describe('transactions', () => {
  it('completes a deletion that raced with a new occurrence', () => {
    const { repo, model } = setup()
    const a = place(repo, model, 'role', 'Clerk')
    const { ops } = compose(repo, d => d.del(defOf(repo, a)))
    place(repo, model, 'role', '', 300, 0, { defId: defOf(repo, a) })
    repo.apply(completeTransaction(repo, ops), { strict: true })
    expect(repo.occsIn(model)).toHaveLength(0)
  })
  it('rejects a change that refers to a deleted item', () => {
    const { repo, model } = setup()
    const a = place(repo, model, 'role', 'Clerk'), f = place(repo, model, 'function', 'Check', 300, 0)
    const { ops } = compose(repo, d => edit.connect(d, { modelId: model, srcOcc: a, dstOcc: f }))
    run(repo, d => edit.removeFromModel(d, { ids: [a], definitions: true }))
    const before = snapshot(repo)
    expect(() => completeTransaction(repo, ops)).toThrow(DanglingReference)
    expect(snapshot(repo)).toBe(before)
  })
  it('rejects prototype pollution and moving a folder into itself', () => {
    const { repo, root } = setup()
    expect(() => repo.apply([{ t: 'set', id: root, p: ['attrs', '__proto__', 'x'], v: 1 }])).toThrow()
    const sub = run(repo, d => edit.createGroup(d, { parentId: root, name: 'Sub' }, ctx))
    expect(() => completeTransaction(repo, [{ t: 'set', id: root, p: ['parentId'], v: sub }])).toThrow(/itself/)
  })
})

describe('command registry', () => {
  it('chains steps, validates input and leaves the repository unchanged on failure', () => {
    const { repo, root } = setup()
    const { ops, result } = runCommands(repo, [
      { command: 'createModel', args: { groupId: root, type: 'epc', name: 'Generated' } },
      { command: 'placeObject', args: { modelId: '$0', symbol: 'event', name: 'Started', x: 100, y: 50 } },
      { command: 'appendObject', args: { fromOcc: '$1', symbol: 'function', name: 'Do it' } },
      { command: 'appendObject', args: { fromOcc: '$2.occId', symbol: 'event', name: 'Done' } },
      { command: 'setStatus', args: { modelId: '$0', status: 'review' } },
    ], ctx)
    repo.apply(ops, { strict: true })
    expect(repo.occsIn(result[0] as string)).toHaveLength(3)
    expect(repo.need('model', result[0] as string).status).toBe('review')
    const before = snapshot(repo)
    for (const bad of [
      { command: 'createModel', args: { groupId: root, type: 'nope', name: 'x' } },
      { command: 'createModel', args: { groupId: root, type: 'epc' } },
      { command: 'createModel', args: { groupId: root, type: 'epc', name: 'x', extra: 1 } },
      { command: 'constructor', args: {} },
    ]) expect(() => runCommands(repo, [{ command: 'createGroup', args: { parentId: root, name: 'tmp' } }, bad], ctx)).toThrow(InvalidArguments)
    expect(snapshot(repo)).toBe(before)
  })
  it('describes every command', () => { for (const c of commands.values()) expect(c.description.length).toBeGreaterThan(10) })
})
