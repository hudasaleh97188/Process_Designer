import { Access, inspectDraft, Repo, type AclEntry, type Difference, type Entity, type Op } from '@pd/core'
import { api, ApiError, type Me } from './api.ts'
import type { Workspace, Pending } from './workspace.ts'

declare global {
  interface Window {
    desktop?: {
      assistant(id:string,action:string,params?:unknown): Promise<unknown>
      store(action:string,id?:string,value?:unknown): {error?:string; data:unknown}
      request(method:string,path:string,body?:unknown): Promise<{status:number;data:any}>
    }
  }
}
export interface Project { id:string; name:string; pending?:number; archived?:boolean; updated?:number; models?:number }
export interface Overview { practice?:boolean; paused?:boolean; local:Project[]; secure:boolean; user?:Me; origin?:string; until?:number; cached?:Project[] }
export interface Snapshot { entities:Entity[]; seq:number; acl:AclEntry[]; revision?:string; offline?:boolean; who?:Me }
type Refresh = Omit<Snapshot, 'entities'> & { delta: { since: number; changed: Entity[]; removed: string[] } }
type Unchanged = { revision: string; offline: boolean; entities?: undefined }

function mergeRefresh(base: Snapshot | undefined, response: Snapshot | Refresh | Unchanged): Snapshot | Unchanged {
  if (!('delta' in response)) return response
  const { delta, ...metadata } = response
  if (!base || base.seq !== delta.since) throw Error('Reopen this project to renew its snapshot.')
  // The base contains only server-confirmed state. install() overlays pending work afterwards.
  const items = new Map(base.entities.map(e => [e.id, e]))
  for (const id of delta.removed) items.delete(id)
  for (const item of delta.changed) items.set(item.id, item)
  return { ...metadata, entities: [...items.values()] }
}

export interface Saved { snapshot?:Snapshot; pending:Pending[] }
export const localUser:Me = {id:'private',name:'On this computer',login:'local',role:'admin',teams:[]}
export function store<T>(action:string,id?:string,value?:unknown):T {
  const result = window.desktop!.store(action,id,value)
  if (result.error) throw Error(result.error)
  return result.data as T
}
export function overview() { return store<Overview>('overview') }
export function projects(o:Overview) { return [...o.local,...(o.cached ?? [])] }
interface Conflict { reason:string; edit:Pending; fields:Difference[]; replacement?:Op[] }

/** Desktop keeps the last confirmed server view separate from the durable list of local edits.
 * A request can succeed even if its response was lost, so retry its original id before
 * offering conflict resolution. Only a successful acknowledgement can remove an edit. */
export class DesktopSync {
  ws: Workspace
  local: boolean
  cached = false
  practice = false
  paused = false
  name = ''
  conflict?: Conflict
  private base?: Snapshot
  private running = false
  private stopped = false
  private timer?: ReturnType<typeof setTimeout>
  private expires?: ReturnType<typeof setTimeout>
  private path: string
  private refresh = false
  private acknowledging?: Pending
  constructor(ws:Workspace) {
    this.ws=ws
    this.local=ws.id.startsWith('local-')
    this.path='/databases/'+ws.id+'/sync'
  }
  get durable() { return this.local || this.cached }
  get workflowBlocked(): string | false {
    if (this.local) return 'Use a company or practice workspace for this action'
    if (this.ws.connection!=='online') return 'Reconnect first'
    return this.ws.pending.length ? 'Wait for synchronization' : false
  }
  get status() {
    if (this.conflict) return 'Needs attention'
    if (this.local) return 'Saved locally'
    if (this.ws.connection==='offline') return this.cached ? 'Offline · Saved locally' : this.ws.pending.length ? 'Offline · Keep open' : 'Offline · Read only'
    return this.ws.pending.length ? 'Synchronizing' : 'Up to date'
  }
  start() {
    const ws=this.ws
    try {
      const info=overview()
      this.practice=!this.local && !!info.practice
      this.paused=this.practice && !!info.paused
      this.name=projects(info).find(x=>x.id===ws.id)?.name ?? ''
      if (!this.local) this.expires=setTimeout(()=>this.close('Sign in again to unlock this workspace.'),Math.max(0,(info.until??0)-Date.now()))
      if (this.name) {
        const {snapshot,pending}=store<Saved>('read',ws.id)
        if (!snapshot) throw Error('The project is unavailable')
        this.cached=!this.local
        ws.pending=pending
        this.install(snapshot)
        this.state(this.local?'online':'offline')
      }
      if (!this.local) void this.sync()
    } catch(e) { this.close((e as Error).message) }
  }
  stop() { this.stopped=true; clearTimeout(this.timer); clearTimeout(this.expires) }
  private close(message:string) {
    this.stop()
    this.ws.closedReason=message
    this.ws.repo.load([])
    this.ws.clearUndo()
    this.ws.connection='closed'
    this.ws.touch('~status')
  }
  private state(s:'online'|'offline') { this.ws.connection=s; this.ws.touch('~status') }
  private install(s:Snapshot) {
    const ws=this.ws
    this.base=s
    ws.seq=s.seq
    ws.acl=s.acl
    ws.access=new Access(ws.repo,s.acl,s.who ?? ws.me)
    ws.repo.batch(()=>{
      ws.repo.load(s.entities)
      for (const p of ws.pending) ws.repo.apply(p.ops)
    })
    ws.loaded=true
  }
  private persist(snapshot?:Snapshot) {
    if (this.durable) store('save',this.ws.id,{snapshot,name:this.name,pending:this.ws.pending})
  }
  enqueue(edit:Pending) {
    const ws=this.ws
    if (edit.ops.some(o=>o.t==='set' && (o.p[0]==='lock' || (o.p[0]==='status' && ws.repo.as('model',o.id)))))
      throw Error('Use the online browser to change model status and locks.')
    if (this.stopped || (!this.durable && ws.connection!=='online')) throw Error('Reconnect to edit this database')
    if (this.local) {
      this.persist({entities:[...ws.repo.all()],acl:[],seq:++ws.seq})
      return
    }
    if (edit.ops.some(o=>ws.repo.as('config',o.t==='add'?o.e.id:o.id)?.type==='settings')) throw Error('Change database settings in the browser.')
    ws.pending.push(edit)
    try { this.persist() } catch (e) {ws.pending.pop(); throw e}
    this.schedule(50)
  }
  togglePractice() {
    if (!this.practice || this.stopped) return
    this.paused=store<boolean>('pausePractice',this.ws.id,!this.paused)
    if (this.paused) this.state('offline')
    else {
      this.ws.touch('~status')
      if (this.running) this.refresh=true
      else this.schedule(0)
    }
  }
  private schedule(ms:number) {
    clearTimeout(this.timer)
    if (!this.stopped) this.timer=setTimeout(()=>void this.sync(),ms)
  }
  private async pull() {
    const ws=this.ws
    const base = this.base
    const query = base?.revision ? '?revision='+encodeURIComponent(base.revision)+'&since='+base.seq : ''
    const response = await api<Snapshot | Refresh | Unchanged>('GET',this.path+query)
    if (this.stopped) return
    const result = mergeRefresh(base, response)
    if (this.cached && !result.offline) { this.close('Offline access has been disabled. Contact your administrator about pending work.'); return }
    if (this.acknowledging && !result.entities && !this.base) throw Error('A new snapshot is required')
    if (this.acknowledging) {
      ws.pending=ws.pending.filter(edit=>edit.id!==this.acknowledging?.id)
      this.acknowledging=undefined
      if (!result.entities && this.base) { this.install(this.base); this.persist() }
    }
    if (result.entities) {
      if (result.who?.id!==ws.me.id) { this.close('Sign in with the original account'); return }
      this.install(result)
      this.persist(result)
      for (const t of ['~history','~reviews','~portal','~versions']) ws.touch(t)
    }
    this.state(this.paused?'offline':'online')
  }
  async sync() {
    if (this.stopped || this.local) return
    if (this.running) { this.refresh=true; return }
    const ws=this.ws
    this.running=true
    try {
      await this.pull()
      if (this.stopped || this.conflict || this.paused) return
      while (ws.pending.length && !this.stopped) {
        const edit=ws.pending[0]!
        try {
          await api('POST',this.path,{id:edit.id,label:edit.label,ops:edit.ops,before:edit.inverse,userId:ws.me.id,cached:this.cached})
        } catch (e) {
          if (!(e instanceof ApiError) || ![400,403,409,413].includes(e.status)) throw e
          await this.pull()
          if (this.stopped) return
          const c:Conflict={reason:e.message,edit,fields:[]}
          if (e.status===409 && this.base) {
            try {
              const review=inspectDraft(new Repo(this.base.entities),{...edit,before:edit.inverse})
              c.fields=review.conflicts
              if (c.fields.length) c.replacement=review.inverse
            } catch { /* Deleted items require a fresh edit. Keep the original until explicitly dismissed. */ }
          }
          this.conflict=c
          ws.touch('~status')
          return
        }
        if (this.stopped) return
        // Leave the edit on disk until the authoritative snapshot includes the acknowledgement.
        this.acknowledging=edit
        await this.pull()
      }
    } catch (e) {
      if (this.stopped) return
      if (e instanceof ApiError && (e.status===0 || e.status>=500)) {
        if (!ws.loaded) { this.close('This project is unavailable offline. Download it first.'); return }
        this.state('offline')
      } else this.close((e as Error).message)
    } finally {
      this.running=false
      this.schedule(this.refresh?0:2500)
      this.refresh=false
    }
  }
  resolve(choice:'server'|'mine'|'retry') {
    const c=this.conflict
    if (!c || !this.base || this.stopped) return
    if (choice==='mine' && c.replacement) c.edit.inverse=c.replacement
    if (choice==='server') { this.ws.pending.shift(); this.ws.clearUndo() }
    this.conflict=undefined
    this.install(this.base)
    this.persist()
    this.ws.touch('~status')
    if (this.running) this.refresh=true
    else this.schedule(0)
  }
}
