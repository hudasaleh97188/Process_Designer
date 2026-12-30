import type { Attrs, Id } from '../types.ts'
import type { Draft } from './draft.ts'
import { CommandError } from './edit.ts'

/**
 * Merges duplicate definitions into one master.
 * Occurrences, relationships, assignments, comments and variants move to the master. An attribute the master
 * lacks is taken over only if all duplicates that have it agree on its value.
 */
export function consolidate(d: Draft, a: { masterId: Id; ids: Id[] }): { merged: number; conflicts: string[] } {
  const master = d.repo.need('obj', a.masterId)
  const dups = [...new Set(a.ids)].filter(id => id !== master.id).map(id => d.repo.need('obj', id))
  if (dups.some(o => o.type !== master.type)) throw new CommandError('Only objects of the same type can be consolidated')
  if ([master, ...dups].some(o => o.restricted)) throw new CommandError('You do not have access to all of these objects')

  const seen = new Map<string, Set<string>>()
  for (const o of dups) for (const [k, v] of Object.entries(o.attrs)) {
    if (typeof v === 'object') for (const [l, t] of Object.entries(v)) add(seen, `${k}.${l}`, t)
    else add(seen, k, v)
  }
  const conflicts: string[] = []
  for (const [key, values] of seen) {
    const [attr, locale] = key.split('.') as [keyof Attrs & string, string?]
    const cur = d.repo.need('obj', master.id).attrs[attr]
    if (locale ? typeof cur === 'object' && cur[locale] : cur !== undefined) continue
    if (values.size > 1) { conflicts.push(attr); continue }
    if (locale && cur !== undefined && typeof cur !== 'object') continue
    d.set(master.id, locale ? ['attrs', attr, locale] : ['attrs', attr], JSON.parse([...values][0]!))
  }

  for (const o of dups) {
    for (const c of [...d.repo.cxnsFrom(o.id), ...d.repo.cxnsTo(o.id)]) {
      const cxn = d.repo.as('cxn', c.id)
      if (!cxn) continue
      const src = cxn.src === o.id ? master.id : cxn.src, dst = cxn.dst === o.id ? master.id : cxn.dst
      const known = d.repo.findCxn(src, dst, cxn.type)
      if (src === dst && !d.repo.cxosOfCxn(cxn.id).length) { d.del(cxn.id); continue }
      if (known) {
        for (const x of d.repo.cxosOfCxn(cxn.id)) d.set(x.id, 'cxnId', known.id)
        for (const x of d.repo.assignmentsOf(cxn.id)) d.set(x.id, 'ownerId', known.id)
        for (const [k, v] of Object.entries(cxn.attrs)) if (known.attrs[k] === undefined) d.set(known.id, ['attrs', k], v)
        if (known.origin && !cxn.origin) d.set(known.id, 'origin', known.origin === 'stated' ? 'stated' : undefined)
        d.del(cxn.id)
      } else d.patch(cxn.id, { src, dst })
    }
    for (const x of d.repo.occsOfDef(o.id)) d.set(x.id, 'defId', master.id)
    for (const x of d.repo.assignmentsOf(o.id)) {
      if (d.repo.assignmentsOf(master.id).some(y => y.modelId === x.modelId)) d.del(x.id); else d.set(x.id, 'ownerId', master.id)
    }
    for (const x of d.repo.commentsOn(o.id)) d.set(x.id, 'targetId', master.id)
    for (const x of d.repo.variantsOf(o.id)) d.set(x.id, 'masterId', x.id === master.id ? undefined : master.id)
    for (const m of d.repo.ofKind('model')) {
      if (!m.matrix) continue
      const swap = (list: Id[]) => [...new Set(list.map(id => (id === o.id ? master.id : id)))]
      if (m.matrix.rows.includes(o.id) || m.matrix.cols.includes(o.id)) d.set(m.id, 'matrix', { ...m.matrix, rows: swap(m.matrix.rows), cols: swap(m.matrix.cols) })
    }
    d.del(o.id)
  }
  return { merged: dups.length, conflicts: [...new Set(conflicts)] }
}

function add(m: Map<string, Set<string>>, k: string, v: unknown): void {
  const s = m.get(k) ?? new Set()
  s.add(JSON.stringify(v)); m.set(k, s)
}
