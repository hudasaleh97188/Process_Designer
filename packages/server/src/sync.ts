import { createHash } from 'node:crypto'
import { inspectDraft, validateOps, type DraftChange, type Entity, type Who } from '@pd/core'
import type { LiveDatabase } from './live.ts'
import { Refused } from './accounts.ts'

export function pull(db: LiveDatabase, who: Who, offline: boolean, revision?: string, since?: number) {
  const acl = db.entries().filter(e => e.principal === 'all' || e.principal === 'user:'+who.id || who.teams.some(t => e.principal === 'team:'+t))
  // Only clients whose previous and current views both cover the entire database
  // can use the change list. A different account, permission, policy or server
  // instance forces a new projection, even if the sequence happens to match.
  const full = db.access(who).readsAll()
  const token = (seq: number) => createHash('sha256')
    .update(JSON.stringify([db.incarnation, seq, who, acl, offline, full])).digest('hex')
  const next = token(db.seq)
  if (next === revision) return { revision, offline }
  if (full && since !== undefined && token(since) === revision) {
    const delta = db.changesSince(since)
    if (delta) return { revision: next, offline, acl, who, seq: db.seq, delta: { since, ...delta } }
  }
  return { revision: next, offline, acl, who, ...db.snapshot(who) }
}

export function push(db: LiveDatabase, who: Who, change: DraftChange) {
  if (!/^[\w-]{8,80}$/.test(change.id ?? '') || typeof change.label !== 'string') throw new Refused(400, 'Invalid change')
  validateOps(change.ops)
  const prior = db.replay(who, change)
  if (prior) return { seq: prior.seq }
  const repo = db.repo, added=new Map<string,Entity>()
  for (const op of change.ops) {
    if (op.t==='add') added.set(op.e.id,op.e)
    const e = op.t === 'add' ? op.e : repo.get(op.id) ?? added.get(op.id)
    if (!e) continue // inspectDraft checks references, including items added earlier in this transaction
    if ((op.t === 'set' && (op.p[0] === 'lock' || (op.p[0] === 'status' && e.kind === 'model'))) ||
        (op.t === 'add' && ('lock' in e && e.lock || e.kind === 'model' && e.status !== 'draft')) ||
        (e.kind === 'config' && e.type === 'settings')) throw new Refused(403, 'Use the online workflow for locks, settings and approvals')
    if (e.kind==='obj' || e.kind==='cxn') {
      const drawings=e.kind==='obj'?repo.occsOfDef(e.id):repo.cxosOfCxn(e.id)
      for (const drawing of drawings) {
        const source=repo.as('model',drawing.modelId)
        if (source && (source.status==='review' || (source.lock && source.lock.userId!==who.id)))
          throw new Refused(409,'A related model is locked or under review')
      }
    }
    const model = e.kind === 'model' ? e : 'modelId' in e && e.kind !== 'comment' ? repo.as('model',e.modelId) : undefined
    if (model && model.status !== 'draft') throw new Refused(409, 'This model is no longer a draft')
    for (const item of [e,model]) if (item && 'lock' in item && item.lock && item.lock.userId !== who.id)
      throw new Refused(409, 'This item is locked by another author')
  }
  // Both checks and commit run synchronously on the same live database.
  try {
    if (inspectDraft(repo,change).conflicts.length) throw Error('A field changed')
  } catch { throw new Refused(409, 'The draft changed on the server. Review the saved edit.') }
  return { seq: db.commit(who,change).seq }
}
