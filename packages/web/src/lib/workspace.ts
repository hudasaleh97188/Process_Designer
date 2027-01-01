import { DesktopSync } from './desktop.ts'
import { Access, compose, newId, Repo, whyLocked, type AclEntry, type Ctx, type Draft, type Entity, type Id, type Op } from '@pd/core'
import type { Me } from './api.ts'
import { prefs } from './prefs.ts'
import { toast } from '../ui/toast.tsx'

export interface Pending { id: string; label: string; ops: Op[]; inverse: Op[] }
export interface Peer { id: string; userId: string; name: string; modelId?: string; selection?: string[]; x?: number; y?: number }
interface Step { id: string; label: string; ops: Op[] }
export type Connection = 'connecting' | 'online' | 'offline' | 'closed'

/**
 * One open database in the browser. Changes appear at once and are sent to the server;
 * when somebody else's change arrives first, ours are taken back, theirs applied, and ours put on top again.
 */
export class Workspace {
  desktop?: DesktopSync
  readonly id: string
  readonly me: Me
  readonly repo = new Repo()
  access: Access
  acl: AclEntry[] = []
  connection: Connection = 'connecting'
  loaded = false
  closedReason = ''
  peers: Peer[] = []
  seq = 0
  pending: Pending[] = []
  private undoStack: Step[] = []
  private redoStack: Step[] = []
  private socket: WebSocket | undefined
  private retry = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private stopped = false
  private versions = new Map<string, number>()
  private epoch = 0
  private listeners = new Map<string, Set<() => void>>()

  constructor(id: string, me: Me) {
    this.id = id; this.me = me
    if (window.desktop) this.desktop=new DesktopSync(this)
    this.access = new Access(this.repo, [], me)
    this.repo.subscribe(topics => {
      if (topics.has('*')) { this.epoch++; for (const s of [...this.listeners.values()]) for (const l of [...s]) l(); return }
      const hit = new Set<() => void>()
      for (const t of topics) { this.versions.set(t, (this.versions.get(t) ?? 0) + 1); for (const l of this.listeners.get(t) ?? []) hit.add(l) }
      for (const l of hit) l()
    })
  }

  // ---- observation -----------------------------------------------------------------------------------------------
  /** Topics are entity ids, `model:<id>` for diagram content, `kind:<kind>`, `~status`, `~peers`, `~undo`, and `~<list>` for server lists. */
  on(topics: readonly string[], l: () => void): () => void {
    for (const t of topics) { let s = this.listeners.get(t); if (!s) { s = new Set(); this.listeners.set(t, s) } s.add(l) }
    return () => { for (const t of topics) { const s = this.listeners.get(t); s?.delete(l); if (s && !s.size) this.listeners.delete(t) } }
  }
  version(topics: readonly string[]): number { let v = this.epoch; for (const t of topics) v += this.versions.get(t) ?? 0; return v }
  touch(topic: string): void { this.versions.set(topic, (this.versions.get(topic) ?? 0) + 1); for (const l of [...(this.listeners.get(topic) ?? [])]) l() }

  ctx(): Ctx { return { locale: prefs.get().locale, user: this.me.name, userId: this.me.id, now: Date.now() } }
  /** Why the item cannot be edited, or undefined. */
  lockedBecause(id: Id | undefined): string | undefined { return whyLocked(this.access, this.repo.get(id)) }

  // ---- editing ---------------------------------------------------------------------------------------------------
  /** Runs an edit, shows it at once, and sends it. Problems are shown to the user and leave everything unchanged. */
  run<T>(label: string, fn: (d: Draft) => T): T | undefined {
    try {
      const { ops, result } = compose(this.repo, fn)
      if (ops.length) this.commit(label, ops)
      return result
    } catch (e) { toast((e as Error).message, 'error'); return undefined }
  }
  commit(label: string, ops: Op[]): void {
    const step = this.send(label, ops)
    if (step) { this.undoStack.push(step); if (this.undoStack.length > 300) this.undoStack.shift(); this.redoStack = []; this.touch('~undo') }
  }
  private send(label: string, ops: Op[]): Step | undefined {
    const id = newId(), done: Op[] = [], inverse: Op[] = []
    this.repo.batch(() => { for (const op of ops) { const i = this.repo.apply([op]); if (i.length) { done.push(op); inverse.unshift(...i) } } })
    if (!done.length) return undefined
    if (this.desktop) {
      try { this.desktop.enqueue({id,label,ops:done,inverse}) }
      catch(e) { this.repo.apply(inverse); throw e }
    } else this.pending.push({ id, label, ops: done, inverse })
    this.transmit({ t: 'tx', tx: { id, label, ops: done } })
    this.touch('~status')
    return { id, label, ops: inverse }
  }
  clearUndo() { this.undoStack=[]; this.redoStack=[]; this.touch('~undo') }
  get undoLabel(): string | undefined { return this.undoStack.at(-1)?.label }
  get redoLabel(): string | undefined { return this.redoStack.at(-1)?.label }
  undo(): void { this.reverse(this.undoStack, this.redoStack, 'Undo') }
  redo(): void { this.reverse(this.redoStack, this.undoStack, 'Redo') }
  private reverse(from: Step[], to: Step[], verb: string): void {
    const s = from.pop()
    if (!s) return
    const step = this.send(`${verb}: ${s.label}`, s.ops)
    if (step) to.push({ ...step, label: s.label }); else toast('This was already changed by somebody else')
    this.touch('~undo')
  }

  // ---- synchronisation -------------------------------------------------------------------------------------------
  connect(): void {
    if (this.stopped) return
    if (this.desktop) return this.desktop.start()
    clearTimeout(this.timer)
    const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/databases/${this.id}/live${this.loaded ? `?since=${this.seq}` : ''}`)
    this.socket = s
    s.onmessage = e => { if (this.socket === s) this.receive(JSON.parse(e.data as string)) }
    s.onclose = e => {
      if (this.socket !== s || this.stopped) return
      this.peers = []
      if (e.code === 4000 || (!this.loaded && this.retry > 2)) { this.closedReason = e.reason || 'This database cannot be opened'; this.setStatus('closed'); return }
      this.setStatus('offline')
      this.timer = setTimeout(() => this.connect(), Math.min(15000, 500 * 2 ** this.retry++))
    }
  }
  stop(): void { this.desktop?.stop(); this.stopped = true; clearTimeout(this.timer); this.socket?.close() }
  private setStatus(c: Connection): void { this.connection = c; this.touch('~status'); this.touch('~peers') }
  private transmit(m: unknown): void { if (this.socket?.readyState === WebSocket.OPEN && this.connection === 'online') this.socket.send(JSON.stringify(m)) }
  presence(p: { modelId?: string; selection?: string[]; x?: number; y?: number }): void { this.transmit({ t: 'presence', ...p }) }

  private receive(m: { t: string; id?: string; seq?: number; ops?: Op[]; entities?: Entity[]; acl?: AclEntry[]; error?: string; peers?: Peer[]; what?: string }): void {
    switch (m.t) {
      case 'snapshot':
        this.seq = m.seq!; this.setAcl(m.acl!)
        this.repo.batch(() => { this.repo.load(m.entities!); for (const p of this.pending) p.inverse = this.repo.apply(p.ops) })
        this.ready(); return
      case 'resumed': this.setAcl(m.acl!); this.ready(); return
      case 'tx': {
        this.seq = m.seq!
        const first = this.pending[0]
        if (first?.id === m.id && JSON.stringify(first.ops) === JSON.stringify(m.ops)) this.pending.shift()
        else this.rebase(m.id!, m.ops!)
        this.touch('~status'); this.touch('~history'); return
      }
      case 'ack': this.rebase(m.id!, []); this.touch('~status'); return
      case 'reject':
        this.rebase(m.id!, [])
        this.undoStack = this.undoStack.filter(s => s.id !== m.id); this.redoStack = this.redoStack.filter(s => s.id !== m.id)
        toast(m.error ?? 'The change was refused', 'error'); this.touch('~status'); this.touch('~undo'); return
      case 'peers': this.peers = m.peers!; this.touch('~peers'); return
      case 'changed': this.touch(`~${m.what}`)
    }
  }
  private setAcl(acl: AclEntry[]): void { this.acl = acl; this.access = new Access(this.repo, acl, this.me); this.epoch++ }
  private ready(): void {
    this.loaded = true; this.retry = 0; this.setStatus('online')
    for (const p of this.pending) this.transmit({ t: 'tx', tx: { id: p.id, label: p.label, ops: p.ops } })
  }
  private rebase(id: string, ops: Op[]): void {
    this.repo.batch(() => {
      for (const p of [...this.pending].reverse()) this.repo.apply(p.inverse)
      this.pending = this.pending.filter(p => p.id !== id)
      this.repo.apply(ops)
      for (const p of this.pending) p.inverse = this.repo.apply(p.ops)
    })
  }
}
