import type { Entity, Id, Op } from '../types.ts'
import type { Repo } from './repo.ts'

/** Entities that cannot exist without `e`. */
function dependents(repo: Repo, e: Entity): Entity[] {
  switch (e.kind) {
    case 'group': return [...repo.childGroups(e.id), ...repo.modelsIn(e.id), ...repo.objsIn(e.id)]
    case 'model': return [...repo.occsIn(e.id), ...repo.cxosIn(e.id), ...repo.shapesIn(e.id), ...repo.assignmentsTo(e.id), ...repo.commentsOn(e.id)]
    case 'obj': return [...repo.occsOfDef(e.id), ...repo.cxnsFrom(e.id), ...repo.cxnsTo(e.id), ...repo.assignmentsOf(e.id), ...repo.commentsOn(e.id)]
    case 'cxn': return [...repo.cxosOfCxn(e.id), ...repo.assignmentsOf(e.id), ...repo.commentsOn(e.id)]
    case 'occ': return [...repo.cxosFrom(e.id), ...repo.cxosTo(e.id)]
    case 'comment': return repo.repliesTo(e.id)
    default: return []
  }
}

/**
 * Deletion of `ids` plus everything that would dangle, dependents first.
 * Contents of a deleted container occurrence stay in the model and move up to the container's parent.
 */
export function cascadeDelete(repo: Repo, ids: Iterable<Id>): Op[] {
  const doomed = new Map<Id, Entity>()
  const order: Entity[] = []
  const visit = (e: Entity) => {
    if (doomed.has(e.id)) return
    doomed.set(e.id, e)
    for (const d of dependents(repo, e)) visit(d)
    order.push(e)
  }
  for (const id of ids) { const e = repo.get(id); if (e) visit(e) }

  const ops: Op[] = []
  const matrices = repo.ofKind('model').filter(m => m.matrix && !doomed.has(m.id))
  for (const m of matrices) {
    const { rows, cols } = m.matrix!
    if (rows.some(x => doomed.has(x)) || cols.some(x => doomed.has(x))) {
      ops.push({ t: 'set', id: m.id, p: ['matrix'], v: { ...m.matrix!, rows: rows.filter(x => !doomed.has(x)), cols: cols.filter(x => !doomed.has(x)) } })
    }
  }
  for (const e of order) {
    if (e.kind === 'occ') {
      let up = e.parentId
      while (up && doomed.has(up)) up = repo.as('occ', up)?.parentId
      for (const c of repo.childOccs(e.id)) if (!doomed.has(c.id)) ops.push(up ? { t: 'set', id: c.id, p: ['parentId'], v: up } : { t: 'set', id: c.id, p: ['parentId'] })
    }
    if (e.kind === 'obj' || e.kind === 'model') {
      for (const v of repo.variantsOf(e.id)) if (!doomed.has(v.id)) ops.push({ t: 'set', id: v.id, p: ['masterId'] })
    }
  }
  return [...ops, ...order.map<Op>(e => ({ t: 'del', id: e.id }))]
}

/** References that must resolve for `e` to be valid. */
function missingRefs(repo: Repo, e: Entity): boolean {
  switch (e.kind) {
    case 'group': return e.parentId !== null && !repo.as('group', e.parentId)
    case 'model': case 'obj': return !repo.as('group', e.groupId)
    case 'cxn': return !repo.as('obj', e.src) || !repo.as('obj', e.dst)
    case 'occ': return !repo.as('model', e.modelId) || !repo.as('obj', e.defId)
    case 'cxo': return !repo.as('model', e.modelId) || !repo.as('cxn', e.cxnId) || !repo.as('occ', e.srcOcc) || !repo.as('occ', e.dstOcc)
    case 'shape': return !repo.as('model', e.modelId)
    case 'assign': return !repo.as('model', e.modelId) || !repo.get(e.ownerId)
    case 'comment': return !repo.get(e.targetId)
    case 'config': return false
  }
}

/**
 * Makes a client transaction safe to store after concurrent changes: drops operations whose target is gone,
 * expands deletions to everything that now depends on the deleted items, and rejects dangling additions.
 * Must be called before the transaction is applied.
 */
export function completeTransaction(repo: Repo, ops: readonly Op[]): Op[] {
  const out: Op[] = []
  const undo: Op[][] = []
  const push = (op: Op) => { undo.push(repo.apply([op], { silent: true })); out.push(op) }
  try {
    for (const op of ops) {
      if (op.t === 'del') { if (repo.has(op.id)) for (const c of cascadeDelete(repo, [op.id])) push(c) }
      else if (op.t === 'set') { if (repo.has(op.id)) push(op) }
      else push(op)
    }
    for (const op of out) {
      const e = op.t === 'add' ? repo.get(op.e.id) : op.t === 'set' ? repo.get(op.id) : undefined
      if (e && missingRefs(repo, e)) throw new DanglingReference(e)
      if (e?.kind === 'group' && isCyclic(repo, e.id)) throw new Error('A folder cannot be moved into itself')
    }
    return out
  } finally {
    for (const u of undo.reverse()) repo.apply(u, { silent: true })
  }
}

function isCyclic(repo: Repo, id: Id): boolean {
  const seen = new Set<Id>()
  for (let g = repo.as('group', id); g; g = repo.as('group', g.parentId)) { if (seen.has(g.id)) return true; seen.add(g.id) }
  return false
}

export class DanglingReference extends Error {
  readonly entity: Entity
  constructor(entity: Entity) { super(`An item this change refers to was deleted by someone else (${entity.kind})`); this.entity = entity }
}
