import { cascadeDelete } from '../repo/cascade.ts'
import type { Repo } from '../repo/repo.ts'
import type { Entity, Id, Op } from '../types.ts'

/**
 * Collects operations while making them visible to later reads, then rolls everything back.
 * Commands are written as if they edited the repository directly, yet return a plain transaction.
 */
export class Draft {
  readonly repo: Repo
  private ops: Op[] = []
  private undo: Op[][] = []
  constructor(repo: Repo) { this.repo = repo }

  private push(op: Op): void {
    const inverse = this.repo.apply([op], { strict: true, silent: true })
    this.undo.push(inverse); this.ops.push(op)
  }
  add<E extends Entity>(e: E): E {
    // `undefined` members would not survive JSON and would make client and server differ.
    const clean = Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)) as E
    this.push({ t: 'add', e: clean })
    return clean
  }
  set(id: Id, path: string | string[], v: unknown): void {
    const p = typeof path === 'string' ? path.split('.') : path
    this.push(v === undefined ? { t: 'set', id, p } : { t: 'set', id, p, v })
  }
  /** Writes only the members that differ. */
  patch(id: Id, values: Record<string, unknown>): void {
    const e = this.repo.get(id) as unknown as Record<string, unknown>
    for (const [k, v] of Object.entries(values)) if (JSON.stringify(e[k]) !== JSON.stringify(v)) this.set(id, [k], v)
  }
  del(...ids: Id[]): void { for (const op of cascadeDelete(this.repo, ids)) this.push(op) }
  rollback(): Op[] {
    for (const u of this.undo.reverse()) this.repo.apply(u, { silent: true })
    this.undo = []
    return this.ops
  }
}

export interface Change<T> { ops: Op[]; result: T }

/** Runs `fn` against a draft of `repo`. The repository itself is unchanged afterwards. */
export function compose<T>(repo: Repo, fn: (d: Draft) => T): Change<T> {
  const d = new Draft(repo)
  try {
    const result = fn(d)
    return { ops: d.rollback(), result }
  } catch (e) { d.rollback(); throw e }
}
