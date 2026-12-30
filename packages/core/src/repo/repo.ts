import type {
  AssignEntity, CommentEntity, ConfigEntity, ConfigType, CxnEntity, CxoEntity, Entity, EntityOf, GroupEntity, Id, Kind,
  ModelEntity, ObjEntity, OccEntity, Op, ShapeEntity,
} from '../types.ts'

export class RepoError extends Error {}

/** Secondary indexes: which other entity (or bucket) each entity points at. */
type IndexName =
  | 'kind' | 'group.parent' | 'model.group' | 'model.master' | 'obj.group' | 'obj.master' | 'obj.type' | 'cxn.src' | 'cxn.dst'
  | 'occ.model' | 'occ.def' | 'occ.parent' | 'cxo.model' | 'cxo.cxn' | 'cxo.src' | 'cxo.dst' | 'shape.model'
  | 'assign.owner' | 'assign.model' | 'comment.target' | 'comment.reply' | 'config.type'

const ROOT = '~root'

function keysOf(e: Entity): [IndexName, string][] {
  switch (e.kind) {
    case 'group': return [['kind', 'group'], ['group.parent', e.parentId ?? ROOT]]
    case 'model': return [['kind', 'model'], ['model.group', e.groupId], ...(e.masterId ? [['model.master', e.masterId] as [IndexName, string]] : [])]
    case 'obj': return [['kind', 'obj'], ['obj.group', e.groupId], ['obj.type', e.type], ...(e.masterId ? [['obj.master', e.masterId] as [IndexName, string]] : [])]
    case 'cxn': return [['kind', 'cxn'], ['cxn.src', e.src], ['cxn.dst', e.dst]]
    case 'occ': return [['kind', 'occ'], ['occ.model', e.modelId], ['occ.def', e.defId], ...(e.parentId ? [['occ.parent', e.parentId] as [IndexName, string]] : [])]
    case 'cxo': return [['kind', 'cxo'], ['cxo.model', e.modelId], ['cxo.cxn', e.cxnId], ['cxo.src', e.srcOcc], ['cxo.dst', e.dstOcc]]
    case 'shape': return [['kind', 'shape'], ['shape.model', e.modelId]]
    case 'assign': return [['kind', 'assign'], ['assign.owner', e.ownerId], ['assign.model', e.modelId]]
    case 'comment': return [['kind', 'comment'], ['comment.target', e.targetId], ...(e.replyTo ? [['comment.reply', e.replyTo] as [IndexName, string]] : [])]
    case 'config': return [['kind', 'config'], ['config.type', e.type]]
  }
}

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])

/** Containers every item of its kind has, even when they are empty. */
const REQUIRED = new Set(['attrs', 'data', 'matrix'])
function setPath(target: unknown, path: string[], value: unknown, top = true): unknown {
  const [head, ...rest] = path
  if (head === undefined) return value
  const copy: Record<string, unknown> = { ...(target as Record<string, unknown> | undefined) }
  if (rest.length === 0) {
    if (value === undefined) delete copy[head]
    else copy[head] = value
  } else {
    copy[head] = setPath(copy[head], rest, value, false)
    // Do not leave empty containers behind, so that undo restores the exact original.
    if (value === undefined && !(top && REQUIRED.has(head)) && Object.keys(copy[head] as object).length === 0) delete copy[head]
  }
  return copy
}

const getPath = (target: unknown, path: string[]): unknown =>
  path.reduce<unknown>((o, k) => (o === undefined || o === null ? undefined : (o as Record<string, unknown>)[k]), target)

export type Listener = (topics: Set<string>) => void

/**
 * In-memory graph of one database. Used unchanged by browser and server.
 *
 * Reads are index lookups; writes go through `apply`, which returns the inverse operations.
 * Listeners receive the set of topics touched: entity ids, `model:<id>` for diagram content, and `kind:<kind>`.
 */
export class Repo {
  private entities = new Map<Id, Entity>()
  private indexes = new Map<IndexName, Map<string, Set<Id>>>()
  private listeners = new Set<Listener>()
  /** Increments with every applied batch. */
  revision = 0

  constructor(entities: Iterable<Entity> = []) { this.load(entities) }

  load(entities: Iterable<Entity>): void {
    this.entities.clear(); this.indexes.clear()
    for (const e of entities) this.insert(e)
    this.revision++
    this.emit(new Set(['*']))
  }

  subscribe(l: Listener): () => void { this.listeners.add(l); return () => { this.listeners.delete(l) } }
  private held: Set<string> | undefined
  private emit(topics: Set<string>): void {
    if (this.held) { for (const t of topics) this.held.add(t); return }
    for (const l of [...this.listeners]) l(topics)
  }
  /** Announces everything that happens inside `fn` once, at the end. */
  batch(fn: () => void): void {
    if (this.held) return fn()
    const held = (this.held = new Set<string>())
    try { fn() } finally { this.held = undefined; if (held.size) this.emit(held) }
  }

  private bucket(ix: IndexName, key: string, create: boolean): Set<Id> | undefined {
    let m = this.indexes.get(ix)
    if (!m) { if (!create) return undefined; m = new Map(); this.indexes.set(ix, m) }
    let s = m.get(key)
    if (!s && create) { s = new Set(); m.set(key, s) }
    return s
  }
  private insert(e: Entity): void {
    this.entities.set(e.id, e)
    for (const [ix, key] of keysOf(e)) this.bucket(ix, key, true)!.add(e.id)
  }
  private remove(e: Entity): void {
    this.entities.delete(e.id)
    for (const [ix, key] of keysOf(e)) this.bucket(ix, key, false)?.delete(e.id)
  }
  private topicsOf(e: Entity, out: Set<string>): void {
    out.add(e.id); out.add(`kind:${e.kind}`)
    if (e.kind === 'occ' || e.kind === 'cxo' || e.kind === 'shape') out.add(`model:${e.modelId}`)
    if (e.kind === 'occ') out.add(e.defId)
    if (e.kind === 'model') out.add(`model:${e.id}`)
    if (e.kind === 'assign') out.add(e.ownerId)
    if (e.kind === 'comment') out.add(e.targetId)
    if (e.kind === 'cxn') { out.add(e.src); out.add(e.dst) }
    // A definition change must repaint every model it occurs in.
    if (e.kind === 'obj') for (const o of this.occsOfDef(e.id)) out.add(`model:${o.modelId}`)
    if (e.kind === 'cxn') for (const o of this.cxosOfCxn(e.id)) out.add(`model:${o.modelId}`)
    if (e.kind === 'assign' ) for (const o of this.occsOfDef(e.ownerId)) out.add(`model:${o.modelId}`)
    if (e.kind === 'comment') for (const o of this.occsOfDef(e.targetId)) out.add(`model:${o.modelId}`)
  }

  /**
   * Applies operations and returns the inverse.
   * Strict mode throws on impossible operations (and leaves the repository unchanged); lenient mode skips them,
   * which is what rebasing onto concurrent changes needs.
   */
  apply(ops: readonly Op[], opts: { strict?: boolean; silent?: boolean } = {}): Op[] {
    const inverse: Op[] = []
    const topics = new Set<string>()
    try {
      for (const op of ops) {
        if (op.t === 'add') {
          if (this.entities.has(op.e.id)) { if (opts.strict) throw new RepoError(`Item ${op.e.id} already exists`); continue }
          this.insert(op.e); this.topicsOf(op.e, topics)
          inverse.push({ t: 'del', id: op.e.id })
        } else if (op.t === 'del') {
          const e = this.entities.get(op.id)
          if (!e) { if (opts.strict) throw new RepoError(`Item ${op.id} does not exist`); continue }
          this.topicsOf(e, topics); this.remove(e)
          inverse.push({ t: 'add', e })
        } else {
          const e = this.entities.get(op.id)
          if (!e) { if (opts.strict) throw new RepoError(`Item ${op.id} does not exist`); continue }
          if (op.p.length === 0 || op.p.some(k => FORBIDDEN.has(k)) || op.p[0] === 'id' || op.p[0] === 'kind') throw new RepoError('Invalid path')
          const before = getPath(e, op.p)
          const next = setPath(e, op.p, op.v) as Entity
          this.remove(e); this.insert(next); this.topicsOf(e, topics); this.topicsOf(next, topics)
          inverse.push(before === undefined ? { t: 'set', id: op.id, p: op.p } : { t: 'set', id: op.id, p: op.p, v: before })
        }
      }
    } catch (err) {
      this.apply(inverse.reverse(), { silent: true })
      throw err
    }
    inverse.reverse()
    if (topics.size && !opts.silent) { this.revision++; this.emit(topics) }
    return inverse
  }

  // ---- reads ---------------------------------------------------------------------------------------------------

  has(id: Id): boolean { return this.entities.has(id) }
  get(id: Id | undefined | null): Entity | undefined { return id ? this.entities.get(id) : undefined }
  as<K extends Kind>(kind: K, id: Id | undefined | null): EntityOf<K> | undefined {
    const e = this.get(id)
    return e?.kind === kind ? (e as EntityOf<K>) : undefined
  }
  /** Like `as`, but a missing entity is an error. */
  need<K extends Kind>(kind: K, id: Id | undefined | null): EntityOf<K> {
    const e = this.as(kind, id)
    if (!e) throw new RepoError(`Unknown ${kind}: ${id}`)
    return e
  }
  get size(): number { return this.entities.size }
  all(): IterableIterator<Entity> { return this.entities.values() }

  private lookup<T extends Entity>(ix: IndexName, key: string): T[] {
    const s = this.bucket(ix, key, false)
    if (!s) return []
    const out: T[] = []
    for (const id of s) out.push(this.entities.get(id) as T)
    return out
  }

  ofKind<K extends Kind>(kind: K): EntityOf<K>[] { return this.lookup('kind', kind) }
  countKind(kind: Kind): number { return this.bucket('kind', kind, false)?.size ?? 0 }
  childGroups(id: Id | null): GroupEntity[] { return this.lookup('group.parent', id ?? ROOT) }
  modelsIn(groupId: Id): ModelEntity[] { return this.lookup('model.group', groupId) }
  objsIn(groupId: Id): ObjEntity[] { return this.lookup('obj.group', groupId) }
  objsOfType(type: string): ObjEntity[] { return this.lookup('obj.type', type) }
  occsIn(modelId: Id): OccEntity[] { return this.lookup('occ.model', modelId) }
  occsOfDef(defId: Id): OccEntity[] { return this.lookup('occ.def', defId) }
  childOccs(occId: Id): OccEntity[] { return this.lookup('occ.parent', occId) }
  cxosIn(modelId: Id): CxoEntity[] { return this.lookup('cxo.model', modelId) }
  cxosOfCxn(cxnId: Id): CxoEntity[] { return this.lookup('cxo.cxn', cxnId) }
  cxosFrom(occId: Id): CxoEntity[] { return this.lookup('cxo.src', occId) }
  cxosTo(occId: Id): CxoEntity[] { return this.lookup('cxo.dst', occId) }
  shapesIn(modelId: Id): ShapeEntity[] { return this.lookup('shape.model', modelId) }
  cxnsFrom(objId: Id): CxnEntity[] { return this.lookup('cxn.src', objId) }
  cxnsTo(objId: Id): CxnEntity[] { return this.lookup('cxn.dst', objId) }
  assignmentsOf(ownerId: Id): AssignEntity[] { return this.lookup('assign.owner', ownerId) }
  assignmentsTo(modelId: Id): AssignEntity[] { return this.lookup('assign.model', modelId) }
  commentsOn(targetId: Id): CommentEntity[] { return this.lookup('comment.target', targetId) }
  repliesTo(id: Id): CommentEntity[] { return this.lookup('comment.reply', id) }
  configs(type: ConfigType): ConfigEntity[] { return this.lookup('config.type', type) }
  variantsOf(masterId: Id): (ObjEntity | ModelEntity)[] { return [...this.lookup<ObjEntity>('obj.master', masterId), ...this.lookup<ModelEntity>('model.master', masterId)] }

  /** Existing connection definition of this type between two definitions. */
  findCxn(src: Id, dst: Id, type: string): CxnEntity | undefined { return this.cxnsFrom(src).find(c => c.dst === dst && c.type === type) }

  /** Folder that governs an entity's access rights. */
  groupOf(e: Entity | undefined): Id | undefined {
    switch (e?.kind) {
      case 'group': return e.id
      case 'model': case 'obj': return e.groupId
      case 'cxn': return this.as('obj', e.src)?.groupId
      case 'occ': case 'cxo': case 'shape': return this.as('model', e.modelId)?.groupId
      case 'assign': return this.groupOf(this.get(e.ownerId))
      case 'comment': return this.groupOf(this.get(e.targetId))
      default: return undefined
    }
  }
  /** Folder and its ancestors, nearest first. */
  groupPath(id: Id | undefined): GroupEntity[] {
    const out: GroupEntity[] = []
    const seen = new Set<Id>()
    for (let g = this.as('group', id); g && !seen.has(g.id); g = this.as('group', g.parentId)) { out.push(g); seen.add(g.id) }
    return out
  }
  /** Folder ids of the subtree rooted at `id`, including itself. */
  groupSubtree(id: Id): Id[] {
    const out = [id]
    for (let i = 0; i < out.length; i++) for (const c of this.childGroups(out[i]!)) out.push(c.id)
    return out
  }
}
