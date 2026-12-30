import { describe, expect, it } from 'vitest'
import { compose } from '../src/commands/draft.ts'
import { moveOccurrences, setAttribute, showDefinition } from '../src/commands/edit.ts'
import { templateFrom } from '../src/method/templates.ts'
import { buildScene } from '../src/render/scene.ts'
import { validateEntity } from '../src/repo/validate.ts'
import type { ConfigEntity } from '../src/types.ts'
import { append, ctx, defOf, place, run, sampleEpc, setup, snapshot } from './helpers.ts'

describe('repository', () => {
  it('keeps the attributes of an item when its last value is cleared', () => {
    const { repo, model } = setup(), occ = place(repo, model, 'event', '')
    run(repo, d => setAttribute(d, { id: defOf(repo, occ), attr: 'name', value: 'A' }, ctx))
    run(repo, d => setAttribute(d, { id: defOf(repo, occ), attr: 'name', value: '' }, ctx))
    const def = repo.need('obj', defOf(repo, occ))
    expect(def.attrs).toEqual({}); expect(() => validateEntity(def)).not.toThrow()
    expect(buildScene(repo, model).nodes[0]!.name).toBe('')
  })
  it('removes optional containers when they become empty', () => {
    const { repo, model } = setup(), occ = place(repo, model, 'event', 'A'), before = snapshot(repo)
    repo.apply([{ t: 'set', id: occ, p: ['style', 'fill'], v: '#ff0000' }]); repo.apply([{ t: 'set', id: occ, p: ['style', 'fill'] }])
    expect(snapshot(repo)).toBe(before)
  })
  it('announces several changes together', () => {
    const { repo, model } = setup(), a = place(repo, model, 'event', 'A'), b = place(repo, model, 'function', 'B'), heard: Set<string>[] = []
    repo.subscribe(t => heard.push(new Set(t)))
    repo.batch(() => { repo.batch(() => repo.apply([{ t: 'set', id: a, p: ['x'], v: 5 }])); repo.apply([{ t: 'set', id: b, p: ['x'], v: 6 }]) })
    expect(heard).toHaveLength(1); expect([a, b, `model:${model}`].every(t => heard[0]!.has(t))).toBe(true)
  })
  it('announces what happened before an error inside a batch', () => {
    const { repo, model } = setup(), a = place(repo, model, 'event', 'A'); let heard = 0
    repo.subscribe(() => heard++)
    expect(() => repo.batch(() => { repo.apply([{ t: 'set', id: a, p: ['x'], v: 5 }]); throw new Error('stop') })).toThrow('stop')
    expect(heard).toBe(1)
  })
})

describe('drawing again after a change', () => {
  it('gives the same picture as drawing from scratch, and reuses what did not change', () => {
    const { repo, model } = sampleEpc(); let last = buildScene(repo, model)
    const occs = repo.occsIn(model)
    const steps: (() => void)[] = [
      () => run(repo, d => moveOccurrences(d, { ids: [occs[1]!.id], dx: 40, dy: 10 })),
      () => run(repo, d => setAttribute(d, { id: occs[2]!.defId, attr: 'name', value: 'Another name' }, ctx)),
      () => { append(repo, occs[1]!.id, 'role', 'Someone') },
      () => run(repo, d => d.patch(model, { template: 'vivid' })),
      () => run(repo, d => d.del(occs[3]!.id)),
    ]
    for (const [i, step] of steps.entries()) {
      step()
      const next = buildScene(repo, model, { previous: last }), fresh = buildScene(repo, model), plain = (s: typeof fresh) => JSON.stringify([s.nodes.map(n => [n.id, n.rect, n.name, n.swatch, n.label]), s.edges.map(e => [e.id, e.points, e.label])])
      expect(plain(next), `step ${i}`).toBe(plain(fresh))
      if (i === 0) expect(next.nodes.filter(n => last.nodes.includes(n)).length).toBe(next.nodes.length - 1)
      last = next
    }
  })
})

describe('using an existing object for a symbol', () => {
  it('keeps connections and leaves no unnamed object behind', () => {
    const { repo, model } = setup(), e = place(repo, model, 'event', 'Start'), known = place(repo, model, 'function', 'Check', 400), f = append(repo, e, 'function'), before = repo.countKind('obj')
    run(repo, d => showDefinition(d, { occId: f, defId: defOf(repo, known) }))
    expect(defOf(repo, f)).toBe(defOf(repo, known)); expect(repo.countKind('obj')).toBe(before - 1)
    const c = repo.cxosFrom(e)
    expect(c).toHaveLength(1); expect(repo.need('cxn', c[0]!.cxnId)).toMatchObject({ type: 'activates', dst: defOf(repo, known) })
  })
  it('refuses another type', () => {
    const { repo, model } = setup(), e = place(repo, model, 'event', 'Start'), f = place(repo, model, 'function', 'Check', 0, 200)
    expect(() => compose(repo, d => showDefinition(d, { occId: f, defId: defOf(repo, e) }))).toThrow(/same type/)
  })
})

describe('own templates', () => {
  const config = (data: object): ConfigEntity => ({ kind: 'config', id: 't1', type: 'template', name: 'Company', data } as unknown as ConfigEntity)
  it('takes over valid values and ignores everything else', () => {
    const t = templateFrom('t1', config({ base: 'standard', colors: { event: { fill: '#112233', stroke: 'url(evil)', text: '#ffffff' } }, line: 'red;}', radius: 500, fontSize: 14 }))
    expect(t.name).toBe('Company'); expect(t.colors.event.fill).toBe('#112233'); expect(t.colors.event.stroke).toMatch(/^#[0-9a-f]{6}$/); expect(t.line).toMatch(/^#[0-9a-f]{6}$/)
    expect(t.radius).toBeLessThan(100); expect(t.fontSize).toBe(14)
  })
  it('falls back to the standard', () => { expect(templateFrom('gone').id).toBe('standard'); expect(templateFrom('vivid').id).toBe('vivid') })
})
