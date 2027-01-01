import { remember } from './library.ts'
import { lower } from '@pd/core'
import {
  assignModel, createGroup, createModel, createObject, createObjectVariant, deleteItems, duplicateModel, modelType, symbolOf, nameOf, objectTypes, setAttribute, textOf, type CopyMode, type Entity, type Id, type ModelStatus,
} from '@pd/core'
import { api } from './api.ts'
import { go } from './route.ts'
import { prefs } from './prefs.ts'
import { ui } from './ui.ts'
import type { Workspace } from './workspace.ts'
import { toast } from '../ui/toast.tsx'
import { plural } from './hooks.ts'

export const label = (e: Entity | undefined): string => {
  if (!e) return ''
  const l = prefs.get().locale
  if (e.kind === 'obj' && e.restricted) return 'No access'
  if ('attrs' in e) { const n = nameOf(e, l); if (n) return n }
  return e.kind === 'model' ? `Untitled ${modelType(e.type).name}` : e.kind === 'obj' ? e.type === 'rule' ? (e.symbol ? symbolOf(e.symbol).name : 'Rule') : `Unnamed ${lower(objectTypes.get(e.type)?.name ?? 'object')}` : e.kind === 'group' ? 'Unnamed folder' : e.kind === 'config' ? e.name : ''
}
export const modelPath = (ws: Workspace, id: Id) => `/d/${ws.id}/m/${id}`

export function openModel(ws: Workspace, id: Id, select: Id[] = []): void {
  const s = ui.get()
  ui.set({ tabs: s.tabs.includes(id) ? s.tabs : [...s.tabs, id], active: id, selection: select, focus: undefined, placing: undefined, editing: undefined, spotlight: undefined, ...(s.diff && s.diff.modelId !== id ? { diff: undefined } : {}) })
  remember(ws,id,'recent')
  go(modelPath(ws, id))
  if (select.length) ui.reveal(select)
}
export function closeTab(ws: Workspace, id: Id): void {
  const s = ui.get(), i = s.tabs.indexOf(id), tabs = s.tabs.filter(t => t !== id)
  ui.set({ tabs })
  if (s.active === id) { const next = tabs[Math.min(i, tabs.length - 1)]; if (next) openModel(ws, next); else { ui.set({ active: undefined, selection: [] }); go(`/d/${ws.id}`) } }
}
/** Folder that new items go to: the selected one, or the one of the selected or open item. */
export function targetFolder(ws: Workspace): Id {
  const s = ui.get(), e = ws.repo.get(s.focus) ?? ws.repo.get(s.active)
  return ws.repo.groupOf(e) ?? ws.repo.childGroups(null)[0]!.id
}
export function newModel(ws: Workspace, type: string, name: string, groupId: Id): void { const id = ws.run(`Created “${name}”`, d => createModel(d, { type, name, groupId }, ws.ctx())); if (id) openModel(ws, id) }
export function newFolder(ws: Workspace, parentId: Id): Id | undefined { return ws.run('Created folder', d => createGroup(d, { parentId, name: 'New folder' }, ws.ctx())) }
export function newObject(ws: Workspace, type: string, name: string, groupId: Id): Id | undefined { return ws.run(`Created “${name}”`, d => createObject(d, { type, name, groupId }, ws.ctx())) }
export function rename(ws: Workspace, id: Id, name: string): void {
  const e = ws.repo.get(id)
  if (!e || !('attrs' in e) || !name.trim() || textOf(e.attrs.name, prefs.get().locale) === name.trim()) return
  ws.run(`Renamed “${label(e)}”`, d => setAttribute(d, { id, attr: 'name', value: name.trim() }, ws.ctx()))
}
export function duplicate(ws: Workspace, modelId: Id, mode: CopyMode): void {
  const m = ws.repo.need('model', modelId), name = `${label(m)} (${mode === 'variant' ? 'variant' : 'copy'})`
  const id = ws.run(`Copied “${label(m)}”`, d => duplicateModel(d, { modelId, name, mode }, ws.ctx()))
  if (id) openModel(ws, id)
}
export function objectVariant(ws: Workspace, objId: Id): void { const id = ws.run('Created variant', d => createObjectVariant(d, { objId, name: `${label(ws.repo.get(objId))} (variant)` }, ws.ctx())); if (id) ui.set({ focus: id, selection: [] }) }
export function assign(ws: Workspace, ownerId: Id, modelId: Id): void { ws.run('Assigned model', d => assignModel(d, { ownerId, modelId })) }

/** Deletes at once when nothing else is affected; asks otherwise. Everything can be undone. */
export function remove(ws: Workspace, ids: Id[]): void {
  const items = ids.map(id => ws.repo.get(id)).filter(e => e !== undefined)
  if (!items.length) return
  if (items.some(e => e.kind === 'group' || e.kind === 'model') || items.some(e => ws.repo.occsOfDef(e.id).length)) ui.dialog('delete', { ids: items.map(e => e.id) })
  else reallyRemove(ws, ids, false)
}
export function reallyRemove(ws: Workspace, ids: Id[], withObjects: boolean): void {
  const what = ids.length === 1 ? `“${label(ws.repo.get(ids[0]!))}”` : plural(ids.length, 'item')
  ws.run(`Deleted ${what}`, d => { deleteItems(d, { ids, withObjects }); return true })
  const s = ui.get(), tabs = s.tabs.filter(t => ws.repo.has(t))
  ui.set({ tabs, ...(s.focus && !ws.repo.has(s.focus) ? { focus: undefined } : {}) })
  if (s.active && !ws.repo.has(s.active)) { const next = tabs.at(-1); if (next) openModel(ws, next); else { ui.set({ active: undefined }); go(`/d/${ws.id}`) } }
  toast(`Deleted ${what}`, 'info', { label: 'Undo', run: () => ws.undo() })
}
export function setStatus(ws: Workspace, id: Id, status: ModelStatus): void { ws.run(`Changed status to ${status}`, d => { d.patch(id, { status }); return true }) }
export async function startDraft(ws: Workspace, modelId: Id) {
  const expected = ws.repo.as('model', modelId)?.status
  if (!expected || expected === 'draft') return
  await server(ws,'POST','/draft',{modelId,expected},'New draft started. Published content stays unchanged.')
}
export async function server(ws: Workspace, method: 'POST' | 'DELETE' | 'PUT' | 'PATCH', path: string, body: unknown, done?: string): Promise<boolean> {
  try {
    await api(method, `/databases/${ws.id}${path}`, body)
    if (done) toast(done, 'success')
    void ws.desktop?.sync()
    return true
  } catch (e) { toast((e as Error).message, 'error'); return false }
}
