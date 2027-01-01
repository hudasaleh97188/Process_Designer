import type { Op } from '../types.ts'
import type { Repo } from './repo.ts'
import { completeTransaction } from './cascade.ts'
import { validateOps } from './validate.ts'

/** before is the original inverse, in undo order. Never replace it during optimistic rebase. */
export interface DraftChange { id: string; label: string; ops: Op[]; before: Op[] }
export interface Difference { item: string; field: string; original: unknown; local: unknown; server: unknown }

/** Compare just the paths that would be written. Also catch new references a cascaded delete would remove. */
export function inspectDraft(repo: Repo, change: DraftChange): { inverse: Op[]; conflicts: Difference[] } {
  const { ops, before } = change
  validateOps(ops)
  if (!ops.length || !Array.isArray(before) || before.length !== ops.length) throw Error('Missing original values')
  const inverse = repo.apply(ops, { strict: true, silent: true })
  repo.apply(inverse, { silent: true })
  const completed = completeTransaction(repo, ops)
  if (completed.length !== ops.length || completed.some((op,i) => JSON.stringify(op) !== JSON.stringify(ops[i])))
    throw Error('Related items have changed. Review the deletion again.')
  const conflicts: Difference[] = []
  inverse.forEach((current,i) => {
    const original = before[i], next = ops[ops.length - 1 - i]!
    if (JSON.stringify(current) === JSON.stringify(original)) return
    if (current.t === 'set' && original?.t === 'set' && next.t === 'set' && current.id === original.id && JSON.stringify(current.p) === JSON.stringify(original.p)) {
      if (JSON.stringify(next.v) !== JSON.stringify(current.v))
        conflicts.push({ item: current.id, field: current.p.join('.'), original: original.v, local: next.v, server: current.v })
    } else throw Error('An item has changed since this edit was made. Review it again.')
  })
  return { inverse, conflicts }
}
