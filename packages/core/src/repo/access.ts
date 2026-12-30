import { modelType } from '../method/index.ts'
import type { Entity, GroupEntity, Id, LockInfo, ObjEntity, Op } from '../types.ts'
import { nameOf } from '../util.ts'
import type { Repo } from './repo.ts'

export const LEVELS = ['none', 'read', 'comment', 'write', 'manage'] as const
/** Each level includes the ones before it. `manage` covers approving, publishing, settings and access rights. */
export type Level = (typeof LEVELS)[number]
export const atLeast = (have: Level, want: Level): boolean => LEVELS.indexOf(have) >= LEVELS.indexOf(want)
const lower = (a: Level, b: Level): Level => (atLeast(a, b) ? b : a)

export type Role = 'admin' | 'designer' | 'viewer'
/** `principal` is `all`, `user:<id>` or `team:<id>`. */
export interface AclEntry { groupId: Id; principal: string; level: Level }
export interface Who { id: Id; name: string; role: Role; teams: Id[] }

export class AccessDenied extends Error {}

/** Answers what one person may do. The nearest folder with an entry for them decides; subfolders inherit. */
export class Access {
  readonly repo: Repo
  readonly who: Who
  private byGroup = new Map<Id, Level>()
  constructor(repo: Repo, entries: readonly AclEntry[], who: Who) {
    this.repo = repo; this.who = who
    const rank = (p: string) => (p === `user:${who.id}` ? 2 : p.startsWith('team:') && who.teams.includes(p.slice(5)) ? 1 : p === 'all' ? 0 : -1)
    const best = new Map<Id, number>()
    for (const e of entries) {
      const r = rank(e.principal), b = best.get(e.groupId) ?? -1
      if (r < 0 || r < b) continue
      // A personal entry beats one for a team, which beats one for everybody. Among teams the highest right counts.
      if (r > b || atLeast(e.level, this.byGroup.get(e.groupId)!)) { best.set(e.groupId, r); this.byGroup.set(e.groupId, e.level) }
    }
  }
  private cap(l: Level): Level { return this.who.role === 'admin' ? 'manage' : this.who.role === 'viewer' ? lower(l, 'comment') : l }
  folder(id: Id | undefined | null): Level {
    if (this.who.role === 'admin') return 'manage'
    for (const g of this.repo.groupPath(id ?? undefined)) { const l = this.byGroup.get(g.id); if (l) return this.cap(l) }
    return 'none'
  }
  /** Rights on the whole database: those on its top folder. */
  root(): Level { const r = this.repo.childGroups(null)[0]; return this.who.role === 'admin' ? 'manage' : r ? this.folder(r.id) : 'none' }
  of(e: Entity | undefined): Level {
    if (!e) return 'none'
    if (e.kind === 'config') return this.root()
    if (e.kind === 'cxn') { const a = this.folder(this.repo.as('obj', e.src)?.groupId), b = this.folder(this.repo.as('obj', e.dst)?.groupId); return a === 'none' || b === 'none' ? 'none' : atLeast(a, b) ? a : b }
    if (e.kind === 'assign') return this.of(this.repo.get(e.ownerId))
    if (e.kind === 'comment') return this.of(this.repo.get(e.targetId))
    return this.folder(this.repo.groupOf(e))
  }
  can(e: Entity | undefined, level: Level): boolean { return atLeast(this.of(e), level) }
  /** True when nothing in the database is hidden from this person. */
  readsAll(): boolean { return this.who.role === 'admin' || this.repo.ofKind('group').every(g => atLeast(this.folder(g.id), 'read')) }
}

/** Why someone cannot edit a model right now, or undefined if they can. The interface shows this text as is. */
export function whyLocked(access: Access, e: Entity | undefined): string | undefined {
  if (e?.kind !== 'model' && e?.kind !== 'obj' && e?.kind !== 'group') return undefined
  if (e.kind === 'obj' && e.restricted) return 'You have no access to this object'
  if (!access.can(e, 'write')) return access.who.role === 'viewer' ? 'Your account is for reading and commenting' : 'You may read this folder but not change it'
  if (e.lock && e.lock.userId !== access.who.id) return `Locked by ${e.lock.name}`
  if (e.kind === 'model' && e.status !== 'draft') return e.status === 'review' ? 'This model is being reviewed' : `This model is ${e.status}. Start a new draft to change it`
  return undefined
}

const label = (e: Entity | undefined): string => (e && 'attrs' in e && nameOf(e) ? `“${nameOf(e)}”` : e?.kind === 'model' ? `a ${modelType(e.type).name}` : 'an unnamed item')

/**
 * Checks a completed transaction against the rights of one person. Throws with an explanation.
 * The repository is unchanged afterwards.
 */
export function authorize(repo: Repo, access: Access, ops: readonly Op[]): void {
  if (access.who.role === 'admin') return
  const deny = (m: string): never => { throw new AccessDenied(m) }
  const need = (e: Entity | undefined, level: Level, what: string) => { if (!access.can(e, level)) deny(what) }
  const lockOf = (e: Entity): LockInfo | undefined => ('lock' in e ? e.lock : undefined)
  const checkLock = (e: Entity) => { const l = lockOf(e); if (l && l.userId !== access.who.id && !access.can(e, 'manage')) deny(`${label(e)} is locked by ${l.name}`) }
  const undo: Op[][] = []
  // Items deleted on purpose, as opposed to those that go with them.
  const targets = new Set(ops.filter(o => o.t === 'del').map(o => (o as { id: Id }).id))
  const content = (e: Entity & { modelId: Id }) => {
    const m = repo.as('model', e.modelId)
    if (!m) return
    if (!access.can(m, 'write')) { const def = e.kind === 'occ' ? repo.as('obj', e.defId) : undefined; deny(def && targets.has(def.id) ? `${label(def)} is used in ${label(m)}, which you may not change` : `You may not change ${label(m)}`) }
    checkLock(m)
    if (m.status !== 'draft' && !access.can(m, 'manage')) deny(`${label(m)} is ${m.status === 'review' ? 'being reviewed' : m.status}. Start a new draft to change it`)
  }
  const touch = (e: Entity, op: Op) => {
    switch (e.kind) {
      case 'occ': case 'cxo': case 'shape': return content(e)
      case 'cxn': {
        const a = repo.as('obj', e.src), b = repo.as('obj', e.dst)
        if (!access.can(a, 'read') || !access.can(b, 'read')) deny('This relationship involves an object you have no access to')
        if (!access.can(a, 'write') && !access.can(b, 'write')) deny(`You may read ${label(a)} and ${label(b)} but not relate them`)
        return
      }
      case 'assign': { need(repo.get(e.ownerId), 'write', 'You may not change what is assigned to this object'); need(repo.get(e.modelId), 'read', 'You have no access to this model'); return }
      case 'comment': {
        need(repo.get(e.targetId), 'comment', 'You may not comment here')
        if (e.authorId !== access.who.id && !access.can(repo.get(e.targetId), 'manage')) { if (op.t === 'set' && (op.p[0] === 'status' || op.p[0] === 'assignee')) need(repo.get(e.targetId), 'write', 'Only authors and editors can do this'); else if (!(op.t === 'del' && targets.has(e.targetId))) deny('You can only change your own comments') }
        return
      }
      case 'config': {
        const personal = e.type === 'query' || e.type === 'fragment'
        if (personal && access.who.role !== 'viewer' && (!e.ownerId || e.ownerId === access.who.id) && atLeast(access.root(), 'read')) return
        return need(e, 'manage', 'Only people who manage this database can change its settings')
      }
      case 'group': need(e, 'write', `You may not change the folder ${label(e)}`); if (e.parentId === null) need(e, 'manage', 'Only people who manage this database can change its top folder'); return
      case 'model': case 'obj': {
        if (e.kind === 'obj' && !access.can(e, 'read')) deny('You have no access to this object')
        need(e, 'write', `You may not change ${label(e)}`)
        if (!(op.t === 'set' && op.p[0] === 'lock')) checkLock(e)
      }
    }
  }
  try {
    for (const op of ops) {
      const before = op.t === 'add' ? undefined : repo.get(op.id)
      if (before) touch(before, op)
      if (before && op.t === 'set' && op.p[0] === 'lock' && 'lock' in before) checkLock(before)
      if (before?.kind === 'model' && op.t === 'set' && op.p[0] === 'status') {
        const to = op.v as string
        if (to !== 'draft' && to !== 'review') { need(before, 'manage', 'Only people who manage this folder can approve, publish or retire a model') }
      } else if (before?.kind === 'model' && before.status !== 'draft' && op.t === 'set' && op.p[0] !== 'lock' && op.p[0] !== 'groupId') need(before, 'manage', `${label(before)} is ${before.status === 'review' ? 'being reviewed' : before.status}. Start a new draft to change it`)
      undo.push(repo.apply([op], { silent: true }))
      const after = op.t === 'add' ? op.e : op.t === 'set' ? repo.get(op.id) : undefined
      if (after && (op.t === 'add' || after !== before)) {
        // Moves need rights at the destination as well.
        const moved = op.t === 'add' || ['groupId', 'parentId', 'src', 'dst', 'ownerId', 'modelId', 'defId', 'cxnId'].includes((op as { p: string[] }).p[0]!)
        if (moved) touch(after, op)
        if (after.kind === 'occ' && moved) need(repo.get(after.defId), 'read', 'You have no access to this object')
        if (op.t === 'add' && after.kind === 'model' && after.status !== 'draft' && after.status !== 'review') need(after, 'manage', 'Only people who manage this folder can add approved models')
      }
    }
  } finally { for (const u of undo.reverse()) repo.apply(u, { silent: true }) }
}

/**
 * What one person gets to see. Objects they may not read but that appear in a readable model
 * are replaced by a placeholder without a name. Unchanged entities keep their identity, which makes comparing two views cheap.
 */
export function project(repo: Repo, access: Access, placeholders: Map<Id, ObjEntity> = new Map()): Map<Id, Entity> {
  const out = new Map<Id, Entity>()
  const level = new Map<Id, boolean>()
  const reads = (g: Id | undefined) => { if (!g) return false; let r = level.get(g); if (r === undefined) { r = atLeast(access.folder(g), 'read'); level.set(g, r) } return r }
  const roots = repo.childGroups(null)
  const folder = (g: GroupEntity) => { if (!out.has(g.id)) out.set(g.id, g) }
  for (const r of roots) folder(r)
  for (const g of repo.ofKind('group')) if (reads(g.id)) for (const p of repo.groupPath(g.id)) folder(p)

  for (const o of repo.ofKind('obj')) if (reads(o.groupId)) out.set(o.id, o)
  const veil = (id: Id) => {
    if (out.has(id)) return
    const o = repo.as('obj', id)
    if (!o) return
    let p = placeholders.get(id)
    if (!p) { p = { kind: 'obj', id, type: o.type, groupId: roots[0]?.id ?? o.groupId, attrs: {}, restricted: true }; placeholders.set(id, p) }
    out.set(id, p)
  }
  const drawn = new Set<Id>()
  for (const m of repo.ofKind('model')) {
    if (!reads(m.groupId)) continue
    out.set(m.id, m)
    for (const x of repo.occsIn(m.id)) { out.set(x.id, x); veil(x.defId) }
    for (const x of repo.cxosIn(m.id)) { out.set(x.id, x); drawn.add(x.cxnId) }
    for (const x of repo.shapesIn(m.id)) out.set(x.id, x)
    for (const x of [...(m.matrix?.rows ?? []), ...(m.matrix?.cols ?? [])]) veil(x)
  }
  const open = (id: Id) => { const o = out.get(id); return o?.kind === 'obj' && !o.restricted }
  for (const c of repo.ofKind('cxn')) {
    if (open(c.src) && open(c.dst)) out.set(c.id, c)
    else if (drawn.has(c.id)) out.set(c.id, Object.keys(c.attrs).length ? { ...c, attrs: {} } : c)
  }
  for (const a of repo.ofKind('assign')) if (out.has(a.modelId) && out.has(a.ownerId) && (out.get(a.ownerId) as ObjEntity).restricted !== true) out.set(a.id, a)
  for (const c of repo.ofKind('comment')) { const t = out.get(c.targetId); if (t && !(t.kind === 'obj' && t.restricted) && (t.kind !== 'group' || reads(t.id))) out.set(c.id, c) }
  for (const c of repo.ofKind('config')) out.set(c.id, c)
  return out
}

/** Operations that turn one view into the next. */
export function viewChanges(before: Map<Id, Entity>, after: Map<Id, Entity>): Op[] {
  const ops: Op[] = []
  for (const id of before.keys()) if (!after.has(id)) ops.push({ t: 'del', id })
  for (const [id, e] of after) {
    const old = before.get(id)
    if (!old) { ops.push({ t: 'add', e }); continue }
    if (old === e) continue
    const a = old as unknown as Record<string, unknown>, b = e as unknown as Record<string, unknown>
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k])) ops.push(b[k] === undefined ? { t: 'set', id, p: [k] } : { t: 'set', id, p: [k], v: b[k] })
  }
  return ops
}
