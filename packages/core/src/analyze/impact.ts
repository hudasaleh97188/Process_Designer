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
export function findDuplicates(repo: Repo, opts: DuplicateOptions = {}): DuplicateGroup[] {
  const search = searchDuplicates(repo, opts)
  for (;;) { const r = search.next(); if (r.done) return r.value }
}
export interface DuplicateOptions { threshold?: number; type?: string; locale?: string }
/** The same search in small steps, so that a page can stay responsive. */
export function* searchDuplicates(repo: Repo, opts: DuplicateOptions = {}): Generator<void, DuplicateGroup[]> {
  const min = opts.threshold ?? 0.72, locale = opts.locale ?? 'en'
  const out: DuplicateGroup[] = []
  const types = opts.type ? [opts.type] : [...new Set(repo.ofKind('obj').map(o => o.type))].filter(t => t !== 'rule' && t !== 'annotation')
  for (const type of types) {
    const items = repo.objsOfType(type).filter(o => !o.restricted).map(o => ({ o, n: canonical(nameOf(o, locale)) })).filter(x => x.n).map(x => ({ ...x, g: [...grams(x.n)], digits: x.n.match(/\d+/g)?.join(' ') ?? '' }))
    const parent = items.map((_, i) => i)
    const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]! } return i }
    const best = new Map<number, number>()
    // Names that are alike enough must share one of their rarest letter groups. Comparing only those keeps large databases fast.
    const often = new Map<string, number>()
    for (const x of items) for (const g of x.g) often.set(g, (often.get(g) ?? 0) + 1)
    for (const x of items) x.g.sort((p, q) => often.get(p)! - often.get(q)! || (p < q ? -1 : 1))
    const sets = items.map(x => new Set(x.g)), index = new Map<string, number[]>(), checked = new Int32Array(items.length).fill(-1), share = min / (2 - min)
    for (const [i, x] of items.entries()) {
      if (i % 50 === 49) yield
      const prefix = x.g.length - Math.ceil(share * x.g.length - 1e-9) + 1
      for (let k = 0; k < prefix && k < x.g.length; k++) {
        // “Room 1” and “Room 2” are different things, however similar they look.
        const key = `${x.digits}|${x.g[k]!}`, list = index.get(key)
        if (!list) { index.set(key, [i]); continue }
        for (const j of list) {
          if (checked[j] === i || j === i) continue
          checked[j] = i
          const y = items[j]!, need = (min * (x.g.length + y.g.length)) / 2 - 1e-9
          if (Math.min(x.g.length, y.g.length) < need) continue
          let n = 0
          const other = sets[j]!
          for (let q = 0; q < x.g.length && n + x.g.length - q >= need; q++) if (other.has(x.g[q]!)) n++
          if (n < need) continue
          const a = x.o, b = y.o
          // Variants are meant to resemble their master.
          if (a.masterId === b.id || b.masterId === a.id || (a.masterId && a.masterId === b.masterId)) continue
          const p = find(i), q = find(j), score = Math.min((2 * n) / (x.g.length + y.g.length), best.get(p) ?? 1, best.get(q) ?? 1)
          parent[p] = q; best.set(q, score)
        }
        list.push(i)
      }
    }
    const groups = new Map<number, Id[]>()
    items.forEach((x, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), x.o.id]) })
    for (const [r, ids] of groups) if (ids.length > 1) out.push({ type, ids: ids.sort((a, b) => repo.occsOfDef(b).length - repo.occsOfDef(a).length), score: best.get(r) ?? 1 })
  }
  return out.sort((a, b) => b.score - a.score)
}
