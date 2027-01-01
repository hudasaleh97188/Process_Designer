import { completeTransaction, newId, parseDump, Repo, toDump, validateEntity, type Entity } from '@pd/core'
import { overview, store, type Project, type Saved, type Snapshot } from './desktop.ts'
import { download } from './hooks.ts'

export function createPrivate(name: string, content?: Entity[]): string {
  const id = 'local-' + newId()
  const entities: Entity[] = content ?? [{kind:'group',id:newId(),parentId:null,attrs:{name:{en:name.trim()}},order:0}]
  const snapshot: Snapshot = {entities,seq:0,acl:[]}
  store('save',id,{snapshot,name:name.trim(),pending:[]})
  return id
}

export function downloadPrivate(project: Project) {
  const { snapshot } = store<Saved>('read',project.id)
  if (!project.id.startsWith('local-') || !snapshot) throw Error('This private project could not be read.')
  download(project.name+'.pdb.json',JSON.stringify(toDump(project.name,snapshot.entities)),'application/json')
}

/** Validate every reference before the first write. Restoring never replaces an existing project. */
export async function restorePrivate(file:File) {
  if (file.size > 64 * 1024 * 1024) throw Error('Choose a project backup up to 64 MB.')
  let dump
  try { dump = parseDump(await file.text()) }
  catch { throw Error('Choose a Process Designer project backup (.pdb.json).') }
  const ids = new Set<string>()
  for (const e of dump.entities) {
    validateEntity(e)
    if (ids.has(e.id)) throw Error('This backup contains duplicate identifiers.')
    ids.add(e.id)
    if (e.kind === 'model' || e.kind === 'obj') delete e.lock
    if (e.kind === 'model') e.status = 'draft'
  }
  if (dump.entities.filter(e=>e.kind==='group' && e.parentId===null).length !== 1)
    throw Error('The project needs one top-level folder.')
  completeTransaction(new Repo(),dump.entities.map(e=>({t:'add',e})))
  const name = (typeof dump.name === 'string' && dump.name.trim().slice(0,170)) || 'Project'
  const taken = new Set(overview().local.map(p=>p.name))
  let title = name+' (restored)'
  for (let i=2; taken.has(title); i++) title = name+' (restored '+i+')'
  return createPrivate(title,dump.entities)
}
