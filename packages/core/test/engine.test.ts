import { beforeAll, describe, expect, it } from 'vitest'
import { checkModel, checkRepository, applyFix } from '../src/checks/index.ts'
import { compose } from '../src/commands/draft.ts'
import { appendObject, connect, createObject, moveOccurrences, placeObject, setAttribute } from '../src/commands/edit.ts'
import { compareModels, compareRepos, findDuplicates, impactOf, processManual, raci, reports, runQuery, sampleQueries, similarity } from '../src/analyze/index.ts'
import { applyLayout, computeLayout } from '../src/layout/index.ts'
import { modelType, symbolOf } from '../src/method/index.ts'
import { renderSvg } from '../src/render/svg.ts'
import { Repo } from '../src/repo/repo.ts'
import { sampleEntities } from '../src/sample/index.ts'
import { isoMinutes, simulate } from '../src/simulate/engine.ts'
import { addStep, epcToBpmn, generateModel, matrixView, removeStep, setMatrixCell, setStepCell, stepsOf } from '../src/transform/index.ts'
import type { Entity } from '../src/types.ts'
import { nameOf } from '../src/util.ts'
import type { Draft } from '../src/commands/draft.ts'
import { ctx, defOf, run, sampleEpc, setup } from './helpers.ts'

const place = (d: Draft, modelId: string, symbol: string, name: string, x: number, y: number) => placeObject(d, { modelId, symbol, name, x, y }, ctx)
const link = (d: Draft, modelId: string, a: string, b: string) => connect(d, { modelId, srcOcc: a, dstOcc: b })

let sample: Entity[]
beforeAll(async () => { sample = await sampleEntities(ctx) })
const model = (repo: Repo, name: string) => repo.ofKind('model').find(m => nameOf(m) === name)!

describe('checks', () => {
  it('finds nothing serious in the example database', () => {
    const repo = new Repo(sample)
    const errors = repo.ofKind('model').flatMap(m => checkModel(repo, m.id).filter(i => i.severity === 'error').map(i => `${nameOf(m)}: ${i.message}`))
    expect(errors).toEqual([])
  })
  it('reports structural mistakes and repairs them', () => {
    const s = sampleEpc()
    expect(checkModel(s.repo, s.model).filter(i => i.severity === 'error')).toEqual([])
    run(s.repo, d => { const e = place(d, s.model, 'event', 'Stray', 900, 900); const f = place(d, s.model, 'function', '', 1200, 900); link(d, s.model, e, f) })
    const issues = checkModel(s.repo, s.model)
    expect(issues.length).toBeGreaterThan(0)
    for (const i of issues) { expect(i.message).not.toMatch(/undefined|\[object/); for (const f of i.fixes ?? []) expect(() => applyFix(new Repo([...s.repo.all()]), f, ctx)).not.toThrow() }
  })
  it('checks the whole repository', () => {
    const repo = new Repo(sample)
    for (const i of checkRepository(repo)) expect(i.message).not.toMatch(/undefined|\[object/)
  })
})

describe('layout', () => {
  it('arranges every model of the example without overlaps', async () => {
    const repo = new Repo(sample)
    for (const m of repo.ofKind('model')) {
      if (m.type === 'matrix') continue
      const r = await computeLayout(repo, m.id)
      run(repo, d => applyLayout(d, r))
      const list = repo.occsIn(m.id)
      const inside = (id: string | undefined, p: string): boolean => !!id && (id === p || inside(repo.as('occ', id)?.parentId, p))
      const clash: string[] = []
      list.forEach((a, i) => list.slice(i + 1).forEach(b => {
        if (inside(a.parentId, b.id) || inside(b.parentId, a.id)) return
        const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
        if (w > 2 && h > 2) clash.push(`${nameOf(repo.as('obj', a.defId)) || a.symbol} / ${nameOf(repo.as('obj', b.defId)) || b.symbol}`)
      }))
      expect(clash, nameOf(m)).toEqual([])
      for (const o of list) { const p = repo.as('occ', o.parentId); if (p && symbolOf(p.symbol).container) expect(o.x >= p.x - 1 && o.y >= p.y - 1 && o.x + o.w <= p.x + p.w + 1 && o.y + o.h <= p.y + p.h + 1, `${nameOf(m)}: ${nameOf(repo.as('obj', o.defId))} inside its container`).toBe(true) }
    }
  })
  it('keeps the flow running in one direction', async () => {
    const s = sampleEpc()
    run(s.repo, d => moveOccurrences(d, { ids: [s.repo.occsIn(s.model)[0]!.id], dx: 700, dy: 900 }))
    const r = await computeLayout(s.repo, s.model)
    run(s.repo, d => applyLayout(d, r))
    for (const c of s.repo.cxosIn(s.model)) { const a = s.repo.need('occ', c.srcOcc), b = s.repo.need('occ', c.dstOcc); if (['event', 'function', 'rule'].includes(s.repo.need('obj', a.defId).type) && ['event', 'function', 'rule'].includes(s.repo.need('obj', b.defId).type)) expect(b.y).toBeGreaterThan(a.y) }
  })
})

describe('EPC to BPMN', () => {
  it('reuses definitions, turns roles into lanes and keeps the routes', async () => {
    const repo = new Repo(sample)
    const m = model(repo, 'Handle customer order'), objs = repo.countKind('obj')
    const { modelId } = run(repo, d => epcToBpmn(d, m.id, { lanes: 'role', dropTrivialEvents: true, data: true }, ctx))
    const fn = (id: string) => [...new Set(repo.occsIn(id).map(o => o.defId))].filter(id2 => repo.need('obj', id2).type === 'function').sort()
    expect(fn(modelId)).toEqual(fn(m.id))
    // New definitions are only the pool, gateways and lanes for positions.
    expect(repo.countKind('obj') - objs).toBe(new Set(repo.occsIn(modelId).map(o => o.defId).filter(id => !sample.some(e => e.id === id))).size)
    const r = await computeLayout(repo, modelId)
    run(repo, d => applyLayout(d, r))
    expect(checkModel(repo, modelId).filter(i => i.severity === 'error').map(i => i.message)).toEqual([])
    const res = simulate(repo, modelId, { casesPerDay: 20, days: 20, hoursPerDay: 8, seed: 1 })
    expect(res.stuck).toBe(0); expect(res.completed).toBeGreaterThan(100)
  })
})

describe('step table', () => {
  it('lists the process in order and edits the diagram', () => {
    const s = sampleEpc()
    const steps = stepsOf(s.repo, s.model)
    expect(steps[0]!.kind).toBe('event')
    for (const st of steps) for (const n of st.next) expect(steps.some(x => x.occId === n.occId && x.no === n.no)).toBe(true)
    const f = steps.find(x => x.kind === 'function')!
    const count = s.repo.occsIn(s.model).length
    const id = run(s.repo, d => addStep(d, { modelId: s.model, after: f.occId, kind: 'function', name: 'Inserted step' }, ctx))
    expect(stepsOf(s.repo, s.model).findIndex(x => x.occId === id)).toBeGreaterThan(stepsOf(s.repo, s.model).findIndex(x => x.occId === f.occId))
    run(s.repo, d => setStepCell(d, { occId: id, column: 'who', names: ['New role', 'new role ', 'Clerk'] }, ctx))
    run(s.repo, d => setStepCell(d, { occId: id, column: 'input', names: ['Order form'] }, ctx))
    run(s.repo, d => setStepCell(d, { occId: id, column: 'output', names: ['Receipt'] }, ctx))
    let cells = stepsOf(s.repo, s.model).find(x => x.occId === id)!.cells
    expect(cells.who.map(x => x.name).sort()).toEqual(['Clerk', 'New role'])
    expect(cells.input.map(x => x.name)).toEqual(['Order form']); expect(cells.output.map(x => x.name)).toEqual(['Receipt'])
    run(s.repo, d => setStepCell(d, { occId: id, column: 'who', names: ['Clerk'] }, ctx))
    cells = stepsOf(s.repo, s.model).find(x => x.occId === id)!.cells
    expect(cells.who.map(x => x.name)).toEqual(['Clerk'])
    run(s.repo, d => removeStep(d, { occId: id }))
    expect(s.repo.occsIn(s.model).length).toBe(count)
    expect(stepsOf(s.repo, s.model).map(x => x.name)).toEqual(steps.map(x => x.name))
  })
  it('covers each step exactly once in every process of the example', () => {
    const repo = new Repo(sample)
    for (const m of repo.ofKind('model')) if (['epc', 'bpmn'].includes(modelType(m.type).family)) { const st = stepsOf(repo, m.id); expect(new Set(st.map(x => x.occId)).size).toBe(st.length); expect(st.length).toBe(repo.occsIn(m.id).filter(o => ['event', 'function', 'rule'].includes(repo.need('obj', o.defId).type)).length) }
  })
})

describe('generated models and matrices', () => {
  it('draws what the repository knows without creating definitions', async () => {
    const repo = new Repo(sample)
    const fn = repo.objsOfType('function').find(o => repo.cxnsTo(o.id).length > 2)!
    const objs = repo.countKind('obj'), cxns = repo.countKind('cxn')
    const id = run(repo, d => generateModel(d, { type: 'fad', name: 'Generated', groupId: fn.groupId, objIds: [fn.id], depth: 1 }, ctx))
    expect(repo.occsIn(id).length).toBeGreaterThan(2)
    expect([repo.countKind('obj'), repo.countKind('cxn')]).toEqual([objs, cxns])
    const r = await computeLayout(repo, id); run(repo, d => applyLayout(d, r))
  })
  it('writes relationships from the matrix', () => {
    const repo = new Repo(sample)
    const m = repo.ofKind('model').find(x => x.type === 'matrix')!
    const v = matrixView(repo, m.id)
    const row = v.config.rows[0]!, col = v.config.cols.find(c => !v.cell(row, c).length)!
    run(repo, d => setMatrixCell(d, { modelId: m.id, row, col, on: true }))
    expect(matrixView(repo, m.id).cell(row, col)).toHaveLength(1)
    run(repo, d => setMatrixCell(d, { modelId: m.id, row, col, on: false }))
    expect(matrixView(repo, m.id).cell(row, col)).toHaveLength(0)
  })
})

describe('comparison', () => {
  it('sees additions, removals, changes and moves', () => {
    const s = sampleEpc()
    const before = new Repo(structuredClone([...s.repo.all()]))
    const occs = s.repo.occsIn(s.model).filter(o => s.repo.need('obj', o.defId).type === 'function')
    expect(compareModels({ repo: before, modelId: s.model }, { repo: s.repo, modelId: s.model }).changes).toEqual([])
    run(s.repo, d => { setAttribute(d, { id: occs[0]!.defId, attr: 'name', value: 'Different' }, ctx); moveOccurrences(d, { ids: [occs[1]!.id], dx: 300, dy: 0 }); appendObject(d, { fromOcc: occs[2]!.id, symbol: 'role', name: 'Reviewer' }, ctx) })
    const d = compareModels({ repo: before, modelId: s.model }, { repo: s.repo, modelId: s.model })
    expect(d.changes.filter(c => c.what === 'object').map(c => c.kind).sort()).toEqual(['added', 'changed', 'moved'])
    expect(d.changes.find(c => c.kind === 'changed')!.attrs![0]).toMatchObject({ label: 'Name', after: 'Different' })
    expect(d.changes.filter(c => c.what === 'connection')).toHaveLength(1)
    const all = compareRepos(before, s.repo)
    expect(all.filter(c => c.what === 'object').map(c => [c.kind, c.label]).sort()).toEqual([['added', 'Reviewer'], ['changed', 'Different']])
    expect(all.find(c => c.what === 'model')!.detail).toEqual(['Diagram changed'])
  })
})

describe('queries, impact and duplicates', () => {
  it('answers the prepared questions', () => {
    const repo = new Repo(sample)
    for (const q of sampleQueries) { const r = runQuery(repo, q.query); expect(r.head.join(), q.name).not.toMatch(/undefined/); for (const row of r.cells) expect(row).toHaveLength(r.head.length); expect(r.rows.length, q.name).toBeGreaterThan(0) }
  })
  it('follows several relationships and supports “none”', () => {
    const s = sampleEpc()
    const all = runQuery(s.repo, { type: 'function', hops: [] }).rows.length
    const withRole = new Set(runQuery(s.repo, { type: 'function', hops: [{ cxn: 'executes', direction: 'in', type: '*' }] }).rows.map(r => r[0])).size
    const without = runQuery(s.repo, { type: 'function', hops: [{ cxn: 'executes', direction: 'in', type: '*', match: 'none' }] }).rows.length
    expect(withRole + without).toBe(all)
  })
  it('traces impact by distance', () => {
    const repo = new Repo(sample)
    const app = repo.objsOfType('application').find(a => repo.cxnsFrom(a.id).some(c => c.type === 'supports'))!
    const near = impactOf(repo, app.id, 1), far = impactOf(repo, app.id, 3)
    expect(near.every(i => i.distance === 1 && i.via === app.id)).toBe(true)
    expect(far.length).toBeGreaterThan(near.length)
    expect(new Set(far.map(i => i.id)).size).toBe(far.length)
  })
  it('recognises names that mean the same', () => {
    expect(similarity('Check credit', 'Credit-check')).toBe(1)
    expect(similarity('Check order', 'Ship goods')).toBeLessThan(0.3)
    const { repo, root } = setup()
    run(repo, d => { for (const n of ['Approve purchase order', 'Approve purchase orders', 'Send invoice', 'Purchase order approve']) createObject(d, { type: 'function', name: n, groupId: root }, ctx) })
    const g = findDuplicates(repo)
    expect(g).toHaveLength(1); expect(g[0]!.ids).toHaveLength(3)
  })
})

describe('reports', () => {
  it('builds every report', () => {
    const repo = new Repo(sample)
    for (const r of reports) { const sheets = r.build({ repo, locale: 'en', modelIds: [] }); expect(sheets.length, r.id).toBeGreaterThan(0); for (const s of sheets) { expect(s.rows[0]!.length).toBeGreaterThan(0); expect(JSON.stringify(s.rows)).not.toMatch(/undefined|\[object/) } }
    const html = processManual({ repo, locale: 'en', modelIds: [model(repo, 'Handle customer order').id], title: 'Manual <1>', date: '2026-01-01' })
    expect(html).toContain('Manual &lt;1&gt;'); expect(html).toContain('<svg'); expect(html).not.toMatch(/undefined|NaN/)
  })
  it('derives RACI from relationships', () => {
    const s = sampleEpc()
    const f = s.repo.objsOfType('function').find(o => s.repo.cxnsTo(o.id).some(c => c.type === 'executes'))!
    const { cols, rows } = raci(s.repo, [f.id])
    expect(rows[0]!.cells[cols.findIndex(c => nameOf(c) === 'Clerk')]).toContain('R')
  })
})

describe('simulation', () => {
  /** start → work → end, one person. */
  const line = (attrs: Record<string, number>, headcount = 1) => {
    const s = setup()
    const f = run(s.repo, d => { const a = place(d, s.model, 'event', 'Start', 300, 100), b = place(d, s.model, 'function', 'Work', 300, 300), c = place(d, s.model, 'event', 'End', 300, 500), r = place(d, s.model, 'role', 'Clerk', 600, 300); link(d, s.model, a, b); link(d, s.model, b, c); link(d, s.model, r, b); for (const [k, v] of Object.entries(attrs)) d.set(defOf(d.repo, b), `attrs.${k}`, v); d.set(defOf(d.repo, r), 'attrs.headcount', headcount); d.set(defOf(d.repo, r), 'attrs.costRate', 60); return b })
    return { ...s, f }
  }
  it('matches queueing theory for one person (M/D/1)', () => {
    // 24-hour operation, 10-minute work, load 0.5: mean wait is rho/(2(1-rho)) · service = 5 minutes.
    const s = line({ timeAvg: 10, timeMin: 10, timeMax: 10 })
    const r = simulate(s.repo, s.model, { casesPerDay: 48, days: 1500, hoursPerDay: 16, seed: 3 })
    expect(r.resources[0]!.utilisation).toBeGreaterThan(0.48); expect(r.resources[0]!.utilisation).toBeLessThan(0.52)
    expect(r.steps[0]!.queue).toBeGreaterThan(4.5); expect(r.steps[0]!.queue).toBeLessThan(5.5)
    expect(r.steps[0]!.work).toBeCloseTo(10); expect(r.costPerCase).toBeCloseTo(10)
  })
  it('gives the same result for the same seed and conserves cases', () => {
    const repo = new Repo(sample), m = model(repo, 'Handle customer order')
    const o = { casesPerDay: 30, days: 30, hoursPerDay: 8, seed: 7 }
    const a = simulate(repo, m.id, o), b = simulate(repo, m.id, o)
    expect(a).toEqual(b)
    expect(a.started).toBe(a.completed + a.inProgress + a.stuck); expect(a.stuck).toBe(0)
    expect(a.histogram.reduce((t, x) => t + x.count, 0)).toBe(a.completed)
    expect(simulate(repo, m.id, { ...o, seed: 8 }).cycle.avg).not.toBe(a.cycle.avg)
  })
  it('shortens queues when people are added', () => {
    const s = line({ timeAvg: 30 })
    const role = s.repo.objsOfType('role')[0]!.id
    const run1 = (n: number) => simulate(s.repo, s.model, { casesPerDay: 15, days: 100, hoursPerDay: 8, seed: 1, staff: { [role]: n } })
    expect(run1(1).steps[0]!.queue).toBeGreaterThan(run1(2).steps[0]!.queue * 3)
  })
  it('detects deadlocks from mismatched joins', () => {
    const s = setup()
    run(s.repo, d => { const e = place(d, s.model, 'event', 'S', 300, 0), f = place(d, s.model, 'function', 'F', 300, 100), x = place(d, s.model, 'ruleXor', '', 300, 200), a = place(d, s.model, 'event', 'A', 100, 300), b = place(d, s.model, 'event', 'B', 500, 300), j = place(d, s.model, 'ruleAnd', '', 300, 400), g = place(d, s.model, 'function', 'G', 300, 500); for (const [p, q] of [[e, f], [f, x], [x, a], [x, b], [a, j], [b, j], [j, g]] as const) link(d, s.model, p, q) })
    const r = simulate(s.repo, s.model, { casesPerDay: 10, days: 10, hoursPerDay: 8, seed: 1 })
    expect(r.completed).toBe(0); expect(r.stuck).toBe(r.started); expect(r.notes.join()).toMatch(/AND join/)
  })
  it('reads ISO durations', () => { expect([isoMinutes('PT4H'), isoMinutes('P2DT30M'), isoMinutes('P1W'), isoMinutes('soon')]).toEqual([240, 2910, 10080, undefined]) })
  it('runs every process of the example', () => {
    const repo = new Repo(sample)
    for (const m of repo.ofKind('model')) if (['epc', 'bpmn'].includes(modelType(m.type).family) && repo.occsIn(m.id).length > 4) { const r = simulate(repo, m.id, { casesPerDay: 10, days: 20, hoursPerDay: 8, seed: 5 }); expect(r.stuck, nameOf(m)).toBe(0); expect(r.completed, nameOf(m)).toBeGreaterThan(0) }
  })
})

it('finds similar names in large databases quickly, and none that differ only in a number', () => {
  const { repo, root } = setup(), verbs = ['Check', 'Create', 'Approve', 'Send', 'Archive', 'Review', 'Plan', 'Confirm', 'Release', 'Close'], nouns = ['order', 'invoice', 'contract', 'payment', 'delivery', 'request', 'complaint', 'budget', 'forecast', 'report', 'audit', 'offer', 'ticket', 'shipment', 'schedule', 'policy', 'claim', 'permit', 'account', 'warranty'], kinds = ['customer', 'supplier', 'employee', 'internal', 'annual', 'urgent', 'foreign', 'domestic', 'temporary', 'standard']
  repo.apply(verbs.flatMap(v => nouns.flatMap(n => kinds.map(k => ({ t: 'add' as const, e: { kind: 'obj', id: `${v}-${n}-${k}`, type: 'function', groupId: root, attrs: { name: { en: `${v} ${k} ${n}` } } } as Entity })))))
  for (const [id, name] of [['r1', 'Room 1'], ['r2', 'Room 2'], ['r3', 'room  1']]) repo.apply([{ t: 'add', e: { kind: 'obj', id: id!, type: 'location', groupId: root, attrs: { name: { en: name! } } } as Entity }])
  const t = performance.now(), g = findDuplicates(repo, { threshold: 0.95 }); findDuplicates(repo)
  expect(performance.now() - t).toBeLessThan(2500)
  expect(g.map(x => x.ids.sort())).toEqual([['r1', 'r3']])
  // The shortcut misses nothing that comparing every pair would find.
  const some = repo.objsOfType('function').slice(0, 250), small = new Repo([repo.need('group', root), ...some]), joined = new Map(findDuplicates(small, { threshold: 0.8 }).flatMap((x, i) => x.ids.map(id => [id, i] as const)))
  for (const [i, a] of some.entries()) for (const b of some.slice(i + 1)) if (similarity(nameOf(a), nameOf(b)) >= 0.8) expect(joined.get(a.id), `${nameOf(a)} / ${nameOf(b)}`).toBe(joined.get(b.id) ?? -1)
})

it('keeps the editor responsive on large models', async () => {
  const { repo, model: m } = setup()
  run(repo, d => { let prev = place(d, m, 'event', 'E0', 0, 0); for (let i = 1; i < 400; i++) { const n = place(d, m, i % 2 ? 'function' : 'event', `N${i}`, 0, i * 120); link(d, m, prev, n); prev = n } })
  const time = async (f: () => unknown) => { const t = performance.now(); await f(); return performance.now() - t }
  const id = repo.occsIn(m)[200]!.id
  expect(await time(() => compose(repo, d => moveOccurrences(d, { ids: [id], dx: 10, dy: 0 })))).toBeLessThan(100)
  expect(await time(() => renderSvg(repo, m))).toBeLessThan(1500)
  expect(await time(() => checkModel(repo, m))).toBeLessThan(500)
  expect(await time(() => computeLayout(repo, m))).toBeLessThan(8000)
})
