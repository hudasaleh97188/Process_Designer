import { connectionType } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Id } from '../types.ts'
import { nameOf, normalize } from '../util.ts'

export interface ImpactItem { id: Id; distance: number; via: Id | undefined; /** Reads as a sentence from the previous object. */ relation: string }

/** Everything connected with an object, nearest first. Hubs such as rules are passed through, not reported. */
export function impactOf(repo: Repo, id: Id, depth = 2): ImpactItem[] {
  const seen = new Map<Id, ImpactItem>([[id, { id, distance: 0, via: undefined, relation: '' }]])
  let edge = [id]
  for (let i = 1; i <= depth && edge.length; i++) {
    const next: Id[] = []
    for (const at of edge) for (const c of [...repo.cxnsFrom(at), ...repo.cxnsTo(at)]) {
      const other = c.src === at ? c.dst : c.src, o = repo.as('obj', other)
      if (seen.has(other) || !o || o.restricted || o.type === 'rule' || o.type === 'lane') continue
      const t = connectionType(c.type)
      seen.set(other, { id: other, distance: i, via: at, relation: c.src === at ? t.name : t.inverse }); next.push(other)
    }
    edge = next
  }
  seen.delete(id)
  return [...seen.values()]
}
/** Models in which an object, or something directly connected with it, appears. */
export function modelsWith(repo: Repo, id: Id): Id[] { return [...new Set(repo.occsOfDef(id).map(o => o.modelId))] }

// ---- similar names -----------------------------------------------------------------------------------------------

const grams = (s: string): Set<string> => { const t = `  ${s} `; const out = new Set<string>(); for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3)); return out }
/** Word order and separators do not matter: “Credit-check” equals “check credit”. */
const canonical = (s: string) => normalize(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').sort().join(' ')
export function similarity(a: string, b: string): number {
  const x = grams(canonical(a)), y = grams(canonical(b))
  let n = 0
  for (const g of x) if (y.has(g)) n++
  return (2 * n) / (x.size + y.size || 1)
}

export interface DuplicateGroup { type: string; ids: Id[]; score: number }

/** Definitions of the same type whose names are equal or nearly equal. */
export function findDuplicates(repo: Repo, opts: { threshold?: number; type?: string; locale?: string } = {}): DuplicateGroup[] {
  const min = opts.threshold ?? 0.72, locale = opts.locale ?? 'en'
  const out: DuplicateGroup[] = []
  const types = opts.type ? [opts.type] : [...new Set(repo.ofKind('obj').map(o => o.type))].filter(t => t !== 'rule' && t !== 'annotation')
  for (const type of types) {
    const items = repo.objsOfType(type).filter(o => !o.restricted).map(o => ({ o, g: grams(canonical(nameOf(o, locale))), n: canonical(nameOf(o, locale)) })).filter(x => x.n)
    const index = new Map<string, number[]>()
    const parent = items.map((_, i) => i)
    const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]! } return i }
    const best = new Map<number, number>()
    items.forEach((x, i) => {
      const hits = new Map<number, number>()
      for (const g of x.g) { const l = index.get(g); if (l) for (const j of l) hits.set(j, (hits.get(j) ?? 0) + 1); if (l) l.push(i); else index.set(g, [i]) }
      for (const [j, n] of hits) {
        const score = (2 * n) / (x.g.size + items[j]!.g.size)
        if (score < min) continue
        const a = x.o, b = items[j]!.o
        // Variants are meant to resemble their master.
        if (a.masterId === b.id || b.masterId === a.id || (a.masterId && a.masterId === b.masterId)) continue
        const p = find(i), q = find(j), s = Math.min(score, best.get(p) ?? 1, best.get(q) ?? 1)
        parent[p] = q; best.set(q, s)
      }
    })
    const groups = new Map<number, Id[]>()
    items.forEach((x, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), x.o.id]) })
    for (const [r, ids] of groups) if (ids.length > 1) out.push({ type, ids: ids.sort((a, b) => repo.occsOfDef(b).length - repo.occsOfDef(a).length), score: best.get(r) ?? 1 })
  }
  return out.sort((a, b) => b.score - a.score)
}
