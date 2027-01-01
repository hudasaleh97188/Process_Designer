import { createHash, randomUUID } from 'node:crypto'
import {
  Access, attrChanges, atLeast, authorize, completeTransaction, compose, mergeEntities, modelType, nameOf, project, Repo, subsetOf, validateEntity, validateOps, viewChanges,
  type AclEntry, type AssignEntity, type AttrChange, type Attrs, type Entity, type Id, type Level, type ModelStatus, type ObjEntity, type Op, type Who,
} from '@pd/core'
import { Refused } from './accounts.ts'
import { pack, unpack, type Row, type Store } from './store.ts'

export interface Outgoing { t: string; [k: string]: unknown }
export interface Connection {
  id: string; who: Who; send(m: Outgoing): void; close(reason: string): void
  /** Set when parts of the database are hidden from this person. */
  view?: { entities: Map<Id, Entity>; placeholders: Map<Id, ObjEntity> }
  presence: { modelId?: string; selection?: string[]; x?: number; y?: number }
}
export interface VersionInfo { id: string; number: number; modelId: string | null; name: string; note: string; seq: number; at: number; user: string }
export interface HistoryEntry { seq: number; at: number; user: string; label: string; changes: AttrChange[]; counts: { added: number; removed: number; changed: number } }
export interface Review { id: string; modelId: string; versionId: string | null; requestedBy: string; requestedName: string; requestedAt: number; note: string; reviewerId: string | null; state: string; decidedName: string | null; decidedAt: number | null; answer: string | null }

const requestHash = (ops: Op[]) => createHash('sha256').update(JSON.stringify(ops)).digest('hex')
const version = (r: Row): VersionInfo => ({ id: r.id as string, number: r.number as number, modelId: r.model_id as string | null, name: r.name as string, note: r.note as string, seq: r.seq as number, at: r.at as number, user: r.user_name as string })
const review = (r: Row): Review => ({ id: r.id as string, modelId: r.model_id as string, versionId: r.version_id as string | null, requestedBy: r.requested_by as string, requestedName: r.requested_name as string, requestedAt: r.requested_at as number, note: r.note as string, reviewerId: r.reviewer_id as string | null, state: r.state as string, decidedName: r.decided_name as string | null, decidedAt: r.decided_at as number | null, answer: r.answer as string | null })

/** One open database: the authoritative repository, its log and everybody connected to it. */
export class LiveDatabase {
  readonly id: string
  // A restored database can have the same sequence number but different contents.
  readonly incarnation = randomUUID()
  readonly repo: Repo
  seq: number
  private store: Store
  private acl: AclEntry[]
  readonly connections = new Set<Connection>()
  // Keep only identifiers, never historical entity values. A miss simply needs a snapshot.
  private readonly recent = new Map<number, Set<Id>>()
  private static readonly window = 128
  private static readonly maxIds = 512

  constructor(store: Store, id: string) {
    const row = store.get('SELECT * FROM databases WHERE id = ?', id)
    if (!row) throw new Refused(404, 'This database does not exist')
    this.store = store; this.id = id; this.seq = row.seq as number
    this.repo = new Repo(store.all('SELECT data FROM entities WHERE db_id = ?', id).map(r => JSON.parse(r.data as string) as Entity))
    this.acl = this.readAcl()
  }

  // ---- rights ----------------------------------------------------------------------------------------------------
  private readAcl(): AclEntry[] { return this.store.all('SELECT * FROM acl WHERE db_id = ?', this.id).map(r => ({ groupId: r.group_id as string, principal: r.principal as string, level: r.level as Level })) }
  entries(): AclEntry[] { return this.acl.filter(e => this.repo.has(e.groupId)) }
  access(who: Who, repo = this.repo): Access { return new Access(repo, this.acl, who) }
  setAcl(entries: AclEntry[]): void {
    const root = this.repo.childGroups(null)[0]!.id
    if (!entries.some(e => e.groupId === root)) throw new Refused(400, 'The top folder needs at least one entry')
    this.store.transaction(() => {
      this.store.run('DELETE FROM acl WHERE db_id = ?', this.id)
      for (const e of entries) if (this.repo.as('group', e.groupId)) this.store.run('INSERT OR REPLACE INTO acl (db_id, group_id, principal, level) VALUES (?, ?, ?, ?)', this.id, e.groupId, e.principal, e.level)
    })
    this.acl = this.readAcl()
    this.refresh()
  }
  /** Rights changed: everybody gets a fresh view. */
  refresh(): void { for (const c of this.connections) this.sendSnapshot(c); this.peers() }
  private sendSnapshot(c: Connection): void {
    const a = this.access(c.who)
    if (a.readsAll()) { delete c.view; c.send({ t: 'snapshot', seq: this.seq, acl: this.entries(), entities: [...this.repo.all()] }); return }
    const placeholders = new Map<Id, ObjEntity>()
    c.view = { entities: project(this.repo, a, placeholders), placeholders }
    c.send({ t: 'snapshot', seq: this.seq, acl: this.entries().filter(e => e.principal === 'all' || e.principal === `user:${c.who.id}` || (e.principal.startsWith('team:') && c.who.teams.includes(e.principal.slice(5)))), entities: [...c.view.entities.values()] })
  }

  /** The repository as one person sees it. */
  viewFor(who: Who): { repo: Repo; partial: boolean } {
    const a = this.access(who)
    return a.readsAll() ? { repo: this.repo, partial: false } : { repo: new Repo(project(this.repo, a).values()), partial: true }
  }
  snapshot(who: Who): { seq: number; entities: Entity[] } { return { seq: this.seq, entities: [...this.viewFor(who).repo.all()] } }

  // ---- changes ---------------------------------------------------------------------------------------------------
  /** Only an exact replay by the same author may acknowledge an earlier write. */
  replay(who: Who, tx: { id: string; ops: Op[] }) {
    const row = this.store.get('SELECT seq, user_id, request_hash, ops FROM tx WHERE db_id = ? AND id = ?', this.id, tx.id)
    if (!row) return
    if (row.user_id !== who.id) throw new Refused(409, 'This change ID belongs to another author')
    const ops = unpack<Op[]>(row.ops as Uint8Array)
    // Older logs only retain the normalized operations. Fail closed if equality cannot be shown.
    if ((row.request_hash ?? requestHash(ops)) !== requestHash(tx.ops))
      throw new Refused(409, 'This change ID was already used for a different edit')
    return { seq: row.seq as number, ops, fresh: false }
  }

  /** Checks, completes, stores and distributes one transaction. */
  commit(who: Who, tx: { id: string; label: string; ops: Op[] }, trusted = false): { seq: number; ops: Op[]; /** False when nothing was announced: repeated or without effect. */ fresh: boolean } {
    if (!trusted) validateOps(tx.ops)
    const known = this.replay(who, tx)
    if (known) return known
    const access = this.access(who)
    const ops = completeTransaction(this.repo, tx.ops.map(o => this.stamp(o, who, access)))
    if (!trusted) authorize(this.repo, access, ops)
    if (!ops.length) return { seq: this.seq, ops, fresh: false }
    const topics = new Set<string>()
    const stop = this.repo.subscribe(t => { for (const x of t) topics.add(x) })
    let inverse: Op[]
    try { inverse = this.repo.apply(ops, { strict: true }) } finally { stop() }
    const at = Date.now(), seq = this.seq + 1
    try {
      const touched = new Set(ops.map(o => (o.t === 'add' ? o.e.id : o.id)))
      const now = [...touched].map(id => [id, this.repo.get(id)] as const)
      for (const o of ops) if (o.t === 'set') { const e = this.repo.get(o.id); if (e) validateEntity(e) }
      if (this.repo.childGroups(null).length !== 1) throw new Refused(400, 'A database has exactly one top folder')
      const items = new Set<Id>()
      for (const t of topics) if (t.startsWith('model:')) items.add(t.slice(6))
      const direct = (e: Entity | undefined) => { if (e && ['group', 'model', 'obj', 'cxn'].includes(e.kind)) items.add(e.id) }
      // Diagrams are only listed when their own content changed, not when an object in them was renamed.
      const diagrams = new Set<Id>()
      const content = (e: Entity | undefined) => { if (e && 'modelId' in e && e.modelId && e.kind !== 'assign' && e.kind !== 'comment') diagrams.add(e.modelId) }
      for (const o of ops) content(o.t === 'add' ? o.e : this.repo.get(o.id))
      for (const o of inverse) if (o.t === 'add') { content(o.e); direct(o.e) }
      for (const i of [...items]) if (!diagrams.has(i)) items.delete(i)
      for (const [, e] of now) direct(e)
      for (const o of inverse) if (o.t === 'add') direct(o.e)
      this.store.transaction(() => {
        this.store.run('INSERT INTO tx (db_id, seq, id, at, user_id, user_name, label, ops, inverse, request_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', this.id, seq, tx.id, at, who.id, who.name, tx.label.slice(0, 200), pack(ops), pack(inverse), requestHash(tx.ops))
        for (const i of items) this.store.run('INSERT OR IGNORE INTO tx_items (db_id, item, seq) VALUES (?, ?, ?)', this.id, i, seq)
        for (const [id, e] of now) if (e) this.store.run('INSERT INTO entities (db_id, id, kind, data) VALUES (?, ?, ?, ?) ON CONFLICT (db_id, id) DO UPDATE SET kind = excluded.kind, data = excluded.data', this.id, id, e.kind, JSON.stringify(e)); else this.store.run('DELETE FROM entities WHERE db_id = ? AND id = ?', this.id, id)
        this.store.run('UPDATE databases SET seq = ?, updated_at = ? WHERE id = ?', seq, at, this.id)
      })
    } catch (e) { this.repo.apply(inverse); throw e }
    this.seq = seq
    this.store.onRollback(() => { this.repo.apply(inverse); this.seq = seq - 1 })
    this.store.afterCommit(() => this.broadcast(who, tx, seq, at, ops))
    return { seq, ops, fresh: true }
  }

  changesSince(since: number): { changed: Entity[]; removed: Id[] } | undefined {
    if (!Number.isSafeInteger(since) || since < 0 || since >= this.seq || this.seq - since > LiveDatabase.window) return
    const ids = new Set<Id>()
    for (let seq = since + 1; seq <= this.seq; seq++) {
      const touched = this.recent.get(seq)
      if (!touched) return
      for (const id of touched) ids.add(id)
      if (ids.size > LiveDatabase.maxIds) return
    }
    const changed: Entity[] = [], removed: Id[] = []
    for (const id of ids) {
      const current = this.repo.get(id)
      if (current) changed.push(current)
      else removed.push(id)
    }
    return { changed, removed }
  }

  private broadcast(who: Who, tx: { id: string; label: string }, seq: number, at: number, ops: Op[]): void {
    this.recent.delete(seq - LiveDatabase.window)
    const touched = new Set(ops.map(op => op.t === 'add' ? op.e.id : op.id))
    if (touched.size <= LiveDatabase.maxIds) this.recent.set(seq, touched)
    const base = { t: 'tx', id: tx.id, seq, user: who.name, userId: who.id, label: tx.label, at }
    const folders = ops.some(o => (o.t === 'add' ? o.e.kind === 'group' : o.t === 'set' && o.p[0] === 'parentId' && this.repo.get(o.id)?.kind === 'group'))
    for (const c of this.connections) {
      if (!c.view) {
        // New or moved folders may be hidden from somebody who so far saw everything.
        if (folders && !this.access(c.who).readsAll()) { this.sendSnapshot(c); c.send({ t: 'tx', id: tx.id, seq, ops: [] }); continue }
        c.send({ ...base, ops }); continue
      }
      const next = project(this.repo, this.access(c.who), c.view.placeholders)
      const diff = viewChanges(c.view.entities, next)
      c.view.entities = next
      c.send(diff.length ? { ...base, ops: diff } : { t: 'tx', id: tx.id, seq, ops: [] })
    }
  }
  /** Values the server decides, whatever the client sent. */
  private stamp(o: Op, who: Who, access: Access): Op {
    if (o.t === 'set' && o.p[0] === 'lock' && o.v) return { ...o, p: ['lock'], v: { userId: who.id, name: who.name, at: Date.now() } }
    if (o.t !== 'add') return o
    const e = o.e
    if (e.kind === 'comment' && e.authorId !== who.id && !access.can(this.repo.get(e.targetId), 'manage')) return { t: 'add', e: { ...e, authorId: who.id, author: who.name } }
    if (e.kind === 'config' && !e.ownerId && (e.type === 'query' || e.type === 'fragment')) return { t: 'add', e: { ...e, ownerId: who.id } }
    if (e.kind === 'comment' && e.authorId === who.id) return { t: 'add', e: { ...e, author: who.name } }
    if ((e.kind === 'obj' || e.kind === 'model') && (('restricted' in e && e.restricted !== undefined) || e.lock)) { const c = { ...e }; delete c.lock; if (c.kind === 'obj') delete c.restricted; return { t: 'add', e: c } }
    if (e.kind === 'model' && !['draft', 'review'].includes(e.status) && !atLeast(access.folder(e.groupId), 'manage')) return { t: 'add', e: { ...e, status: 'draft' } }
    return o
  }
  /** Transactions after `seq`, for a client that was offline. Undefined when a full reload is cheaper. */
  since(seq: number): Outgoing[] | undefined {
    if (seq > this.seq || this.seq - seq > 300) return undefined
    return this.store.all('SELECT * FROM tx WHERE db_id = ? AND seq > ? ORDER BY seq', this.id, seq).map(r => ({ t: 'tx', id: r.id, seq: r.seq, user: r.user_name, userId: r.user_id, label: r.label, at: r.at, ops: unpack<Op[]>(r.ops as Uint8Array) }))
  }

  // ---- connections -----------------------------------------------------------------------------------------------
  join(c: Connection, seen?: number): void {
    const missed = seen !== undefined && this.access(c.who).readsAll() ? this.since(seen) : undefined
    if (missed) { c.send({ t: 'resumed', acl: this.entries() }); for (const m of missed) c.send(m) } else this.sendSnapshot(c)
    this.connections.add(c)
    this.peers()
  }
  leave(c: Connection): void { if (this.connections.delete(c)) this.peers() }
  peers(): void {
    for (const c of this.connections) {
      const a = this.access(c.who)
      c.send({ t: 'peers', peers: [...this.connections].filter(p => p !== c).map(p => { const m = p.presence.modelId ? this.repo.as('model', p.presence.modelId) : undefined; const visible = m && a.can(m, 'read'); return { id: p.id, userId: p.who.id, name: p.who.name, ...(visible ? { modelId: m.id, selection: p.presence.selection, x: p.presence.x, y: p.presence.y } : {}) } }) })
    }
  }

  // ---- history ---------------------------------------------------------------------------------------------------
  history(who: Who, q: { item?: string; before?: number; limit?: number }): HistoryEntry[] {
    const limit = Math.min(200, Math.max(1, q.limit ?? 50)), before = q.before ?? Number.MAX_SAFE_INTEGER
    const access = this.access(who)
    if (q.item) {
      const e = this.repo.get(q.item)
      if (e ? !access.can(e, 'read') : !atLeast(access.root(), 'manage')) throw new Refused(403, 'You have no access to this item')
    } else if (!atLeast(access.root(), 'manage')) throw new Refused(403, 'Only people who manage this database can see its complete history')
    const rows = q.item
      ? this.store.all('SELECT tx.* FROM tx_items JOIN tx ON tx.db_id = tx_items.db_id AND tx.seq = tx_items.seq WHERE tx_items.db_id = ? AND tx_items.item = ? AND tx_items.seq < ? ORDER BY tx_items.seq DESC LIMIT ?', this.id, q.item, before, limit)
      : this.store.all('SELECT * FROM tx WHERE db_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?', this.id, before, limit)
    return rows.map(r => ({ seq: r.seq as number, at: r.at as number, user: r.user_name as string, label: r.label as string, ...describe(unpack<Op[]>(r.ops as Uint8Array), unpack<Op[]>(r.inverse as Uint8Array), q.item) }))
  }
  /** Takes back one earlier change, as far as nothing else depends on it by now. */
  revert(who: Who, seq: number): { seq: number } {
    const r = this.store.get('SELECT * FROM tx WHERE db_id = ? AND seq = ?', this.id, seq)
    if (!r) throw new Refused(404, 'This change does not exist')
    const ops = unpack<Op[]>(r.inverse as Uint8Array).filter(o => o.t !== 'add' || !this.repo.has(o.e.id))
    return this.commit(who, { id: randomUUID(), label: `Reverted: ${String(r.label)}`, ops })
  }

  // ---- versions --------------------------------------------------------------------------------------------------
  versions(who: Who, modelId?: string): VersionInfo[] {
    const a = this.access(who)
    const rows = modelId ? this.store.all('SELECT id, number, model_id, name, note, seq, at, user_name FROM versions WHERE db_id = ? AND (model_id = ? OR model_id IS NULL) ORDER BY number DESC', this.id, modelId) : this.store.all('SELECT id, number, model_id, name, note, seq, at, user_name FROM versions WHERE db_id = ? ORDER BY number DESC', this.id)
    return rows.map(version).filter(v => !v.modelId || !this.repo.has(v.modelId) || a.can(this.repo.get(v.modelId), 'read'))
  }
  /** Store links separately so a model version never has to import another model's draft. */
  private detailLinks(entities: Entity[]): AssignEntity[] {
    return entities.flatMap(e => e.kind === 'obj' || e.kind === 'cxn' ? this.repo.assignmentsOf(e.id) : [])
      .sort((a, b) => a.id.localeCompare(b.id))
  }
  createVersion(who: Who, a: { name: string; note?: string; modelId?: string }): VersionInfo {
    const access = this.access(who), m = a.modelId ? this.repo.as('model', a.modelId) : undefined
    if (a.modelId && !m) throw new Refused(404, 'This model does not exist')
    if (m ? !access.can(m, 'write') : !atLeast(access.root(), 'write')) throw new Refused(403, m ? 'You may not create versions of this model' : 'You may not create versions of this database')
    const entities = m ? subsetOf(this.repo, [m.id]) : [...this.repo.all()]
    const id = randomUUID(), number = Number(this.store.get('SELECT max(number) AS n FROM versions WHERE db_id = ?', this.id)!.n ?? 0) + 1
    this.store.run('INSERT INTO versions (id, db_id, number, model_id, name, note, seq, at, user_id, user_name, data, links) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, this.id, number, m?.id ?? null, (a.name || `Version ${number}`).slice(0, 200), (a.note ?? '').slice(0, 5000), this.seq, Date.now(), who.id, who.name, pack(entities), m ? pack(this.detailLinks(entities)) : null)
    this.announce('versions')
    return version(this.store.get('SELECT * FROM versions WHERE id = ?', id)!)
  }
  versionEntities(who: Who, versionId: string): Entity[] {
    const r = this.store.get('SELECT data FROM versions WHERE id = ? AND db_id = ?', versionId, this.id)
    if (!r) throw new Refused(404, 'This version does not exist')
    const entities = unpack<Entity[]>(r.data as Uint8Array)
    if (who.role === 'admin') return entities
    const old = new Repo(entities), access = this.access(who, old)
    return [...project(old, access).values()]
  }
  deleteVersion(who: Who, id: string): void {
    const r = this.store.get('SELECT model_id FROM versions WHERE id = ? AND db_id = ?', id, this.id)
    if (!r) throw new Refused(404, 'This version does not exist')
    const a = this.access(who), m = r.model_id ? this.repo.get(r.model_id as string) : undefined
    if (m ? !a.can(m, 'manage') : !atLeast(a.root(), 'manage')) throw new Refused(403, 'Only people who manage this folder can delete versions')
    if (this.store.get('SELECT 1 FROM published WHERE version_id = ?', id)) throw new Refused(409, 'This version is published. Withdraw the model from the portal first')
    if (this.store.get("SELECT 1 FROM reviews WHERE version_id = ? AND state IN ('open','approved')", id))
      throw new Refused(409, 'Keep the version referenced by an open or approved review')
    this.store.run('DELETE FROM versions WHERE id = ?', id)
    this.announce('versions')
  }
  /** Brings a model back to an earlier version. Definitions used elsewhere stay as they are unless asked otherwise. */
  restore(who: Who, versionId: string, modelId: string, definitions: 'update' | 'keep'): { seq: number } {
    const old = new Repo(this.versionEntities(who, versionId))
    const m = old.as('model', modelId)
    if (!m) throw new Refused(404, 'The model is not part of this version')
    const v = this.store.get('SELECT number FROM versions WHERE id = ?', versionId)!
    const here = this.repo.as('model', modelId)
    const root = this.repo.childGroups(null)[0]!.id
    const { ops } = compose(this.repo, d => {
      mergeEntities(d, subsetOf(old, [modelId]).filter(e => e.kind !== 'model' || e.id === modelId), { groupId: root, mode: 'merge', exact: true, definitions })
      if (!here) d.patch(modelId, { status: 'draft' })
    })
    return this.commit(who, { id: randomUUID(), label: `Restored “${nameOf(m)}” from version ${String(v.number)}`, ops })
  }

  // ---- review and publication ------------------------------------------------------------------------------------
  private announce(what: string): void {
    this.store.afterCommit(() => { for (const c of this.connections) c.send({ t: 'changed', what }) })
  }
  private setStatus(who: Who, modelId: string, status: ModelStatus, label: string): void { this.commit(who, { id: randomUUID(), label, ops: [{ t: 'set', id: modelId, p: ['status'], v: status }] }) }
  private settings(): { fourEyes?: boolean } { return (this.repo.configs('settings')[0]?.data ?? {}) as { fourEyes?: boolean } }
  reviews(who: Who): Review[] {
    const a = this.access(who)
    return this.store.all("SELECT * FROM reviews WHERE db_id = ? ORDER BY state = 'open' DESC, requested_at DESC LIMIT 200", this.id).map(review).filter(r => a.can(this.repo.get(r.modelId), 'read'))
  }
  private openReview(modelId: string): boolean {
    return !!this.store.get("SELECT 1 FROM reviews WHERE db_id = ? AND model_id = ? AND state = 'open'", this.id, modelId)
  }
  requestReview(who: Who, a: { modelId: string; note?: string; reviewerId?: string }): void {
    const m = this.repo.as('model', a.modelId)
    if (!m || !this.access(who).can(m, 'write')) throw new Refused(403, 'You may not submit this model')
    if (this.openReview(m.id)) throw new Refused(409, 'Finish the open review before requesting another')
    if (m.status !== 'draft') throw new Refused(409, `This model is already ${m.status === 'review' ? 'being reviewed' : m.status}`)
    this.store.transaction(() => {
      const v = this.createVersion(who, { modelId: m.id, name: `${nameOf(m)} – for review`, note: a.note ?? '' })
      this.store.run("INSERT INTO reviews (id, db_id, model_id, version_id, requested_by, requested_name, requested_at, note, reviewer_id, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')", randomUUID(), this.id, m.id, v.id, who.id, who.name, Date.now(), (a.note ?? '').slice(0, 5000), a.reviewerId ?? null)
      this.setStatus(who, m.id, 'review', `Submitted “${nameOf(m)}” for review`)
    })
    this.announce('reviews')
  }
  private requireReviewedContent(modelId: string, versionId: unknown): void {
    const row = typeof versionId === 'string' && this.store.get('SELECT data, links FROM versions WHERE db_id=? AND id=? AND model_id=?',this.id,versionId,modelId)
    // Ignore workflow metadata on the entities themselves. Attributes named "status"
    // or "lock" are business content and must still match the submitted version.
    const content = (list: Entity[]) => JSON.stringify(list.filter(e => e.kind !== 'group')
      .sort((a,b) => a.id.localeCompare(b.id))
      .map(e => ({...e, lock: undefined, ...(e.kind === 'model' ? {status: undefined} : {})})))
    const current = subsetOf(this.repo, [modelId])
    const links = row && row.links ? unpack<AssignEntity[]>(row.links as Uint8Array) : []
    if (!row || content(unpack<Entity[]>(row.data as Uint8Array)) !== content(current)
      || content(links) !== content(this.detailLinks(current)))
      throw new Refused(409,'Content has changed since submission. Send it back and request a new review.')
  }
  decide(who: Who, reviewId: string, a: { decision: 'approve' | 'publish' | 'reject'; answer?: string }): void {
    const r = this.store.get("SELECT * FROM reviews WHERE id = ? AND db_id = ? AND state = 'open'", reviewId, this.id)
    if (!r) throw new Refused(404, 'This review is no longer open')
    const m = this.repo.as('model', r.model_id as string), access = this.access(who)
    if (!m) throw new Refused(404, 'The model was deleted')
    const own = r.requested_by === who.id
    if (a.decision === 'reject' ? !access.can(m, 'manage') && !own : !access.can(m, 'manage')) throw new Refused(403, 'Only people who manage this folder can decide on reviews')
    if (a.decision !== 'reject') this.requireReviewedContent(m.id,r.version_id)
    if (own && a.decision !== 'reject' && this.settings().fourEyes) throw new Refused(403, 'This database requires a second person to approve')
    this.store.transaction(() => {
      this.store.run('UPDATE reviews SET state = ?, decided_name = ?, decided_at = ?, answer = ? WHERE id = ?', a.decision === 'reject' ? 'rejected' : 'approved', who.name, Date.now(), (a.answer ?? '').slice(0, 5000), reviewId)
      if (a.decision === 'publish') this.putOnline(who, m.id)
      this.setStatus(who, m.id, a.decision === 'reject' ? 'draft' : a.decision === 'publish' ? 'published' : 'approved', `${a.decision === 'reject' ? 'Returned' : a.decision === 'publish' ? 'Published' : 'Approved'} “${nameOf(m)}”`)
    })
    this.announce('reviews')
  }
  /** Continue editing without withdrawing the version that readers use. */
  startDraft(who: Who, modelId: string, expected: string): void {
    const m = this.repo.as('model', modelId)
    if (!m || !this.access(who).can(m,'write')) throw new Refused(403,'You may not edit this model')
    if (m.status !== expected || m.status === 'draft' || m.status === 'review' || this.openReview(modelId))
      throw new Refused(409,'The status changed or there is an open review. Refresh the model and try again.')
    if (m.lock && m.lock.userId !== who.id) throw new Refused(409,'This model is locked by another author')
    this.setStatus(who,modelId,'draft','Started a new draft of “'+nameOf(m)+'”')
  }
  /** Publishes the current state without a review. */
  publish(who: Who, modelId: string): void {
    const m = this.repo.as('model', modelId)
    if (!m || !this.access(who).can(m, 'manage')) throw new Refused(403, 'Only people who manage this folder can publish')
    if (this.settings().fourEyes && m.status !== 'approved') throw new Refused(409, 'This database requires a review before publishing')
    if (m.status === 'review' || this.openReview(modelId)) throw new Refused(409,'Finish the open review before publishing')
    if (m.status === 'approved' || this.settings().fourEyes) {
      const approved = this.store.get("SELECT version_id FROM reviews WHERE db_id=? AND model_id=? AND state='approved' ORDER BY decided_at DESC LIMIT 1", this.id,modelId)
      if (approved || this.settings().fourEyes) this.requireReviewedContent(modelId,approved?.version_id)
    }
    this.store.transaction(() => {
      this.putOnline(who, modelId)
      if (m.status !== 'published') this.setStatus(who, modelId, 'published', `Published “${nameOf(m)}”`)
    })
    this.announce('reviews')
  }
  private putOnline(who: Who, modelId: string): void {
    const m = this.repo.need('model', modelId)
    const v = this.createVersion(who, { modelId, name: `${nameOf(m)} – published` })
    this.store.run('INSERT OR REPLACE INTO published (db_id, model_id, version_id, group_id, at, user_name) VALUES (?, ?, ?, ?, ?, ?)', this.id, modelId, v.id, m.groupId, Date.now(), who.name)
    this.announce('portal')
  }
  /** Takes a model off the portal. */
  withdraw(who: Who, modelId: string): void {
    const m = this.repo.as('model', modelId)
    if (m ? !this.access(who).can(m, 'manage') : !atLeast(this.access(who).root(), 'manage')) throw new Refused(403, 'Only people who manage this folder can do this')
    this.store.transaction(() => { this.store.run('DELETE FROM published WHERE db_id = ? AND model_id = ?', this.id, modelId); if (m?.status === 'published') this.setStatus(who, modelId, 'draft', `Withdrew “${nameOf(m)}” from the portal`) })
    this.announce('portal')
  }
  /** Everything published that this person may read, as it was when it was published. */
  portal(who: Who, focus?: string): { models: { id: string; at: number; user: string; number: number }[]; entities: Entity[] } {
    const access = this.access(who)
    const rows = this.store.all('SELECT p.*, v.number, v.data, v.links FROM published p JOIN versions v ON v.id = p.version_id WHERE p.db_id = ?', this.id).filter(r => { const m = this.repo.as('model', r.model_id as string); return atLeast(access.folder(m?.groupId ?? (r.group_id as string)), 'read') })
    const out = new Map<Id, Entity>()
    const models = new Set(rows.map(r => r.model_id as string))
    // The selected model wins when published diagrams share an object. Its absence
    // of links is meaningful too. Never fill a missing snapshot from the live draft.
    const links = new Map<Id, AssignEntity[]>()
    rows.sort((a, b) => Number(a.model_id === focus) - Number(b.model_id === focus)
      || (a.at as number) - (b.at as number) || (a.number as number) - (b.number as number))
    for (const row of rows) {
      const entities = unpack<Entity[]>(row.data as Uint8Array)
      for (const e of entities) {
        if (e.kind === 'assign') continue
        if (e.kind === 'obj' || e.kind === 'cxn') links.set(e.id, [])
        if (e.kind !== 'model' || models.has(e.id)) out.set(e.id, e)
      }
      const saved = row.links ? unpack<AssignEntity[]>(row.links as Uint8Array)
        : entities.filter(e => e.kind === 'assign')
      for (const a of saved) if (models.has(a.modelId)) links.get(a.ownerId)?.push(a)
    }
    for (const list of links.values()) for (const a of list) out.set(a.id, a)
    const repo = new Repo(out.values())
    return { models: rows.map(r => ({ id: r.model_id as string, at: r.at as number, user: r.user_name as string, number: r.number as number })), entities: [...project(repo, this.access(who, repo)).values()] }
  }
}

/** Readable summary of a stored transaction, optionally limited to one item. */
function describe(ops: Op[], inverse: Op[], item?: string): Pick<HistoryEntry, 'changes' | 'counts'> {
  const counts = { added: 0, removed: 0, changed: 0 }
  const changes: AttrChange[] = []
  const was = new Map<string, unknown>()
  for (const o of inverse) if (o.t === 'set') was.set(`${o.id}|${o.p.join('.')}`, o.v)
  const relevant = (e: Entity) => !item || e.id === item || ('modelId' in e && e.modelId === item)
  for (const o of ops) {
    if (o.t === 'add') { if (relevant(o.e)) counts.added++ }
    else if (o.t === 'set') {
      if (o.p[0] !== 'attrs') { if (item && o.id === item && typeof o.v === 'string') changes.push({ attr: o.p[0]!, label: { status: 'Status', type: 'Type' }[o.p[0]!] ?? o.p[0]!, before: String(was.get(`${o.id}|${o.p.join('.')}`) ?? ''), after: o.v }); else counts.changed++; continue }
      if (item && o.id !== item) { counts.changed++; continue }
      const wrap = (v: unknown): Attrs => { let x = v; for (const k of o.p.slice(1).reverse()) x = x === undefined ? {} : { [k]: x }; return (x ?? {}) as Attrs }
      changes.push(...attrChanges(wrap(was.get(`${o.id}|${o.p.join('.')}`)), wrap(o.v)))
    }
  }
  for (const o of inverse) if (o.t === 'add' && relevant(o.e)) counts.removed++
  return { changes: changes.slice(0, 40), counts }
}

export const modelTypeName = (t: string) => modelType(t).name
