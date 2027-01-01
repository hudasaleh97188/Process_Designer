import { ArrowRightLeft, Boxes, Copy, Download, Eye, FilePlus2, FolderPlus, GitCompare, KeyRound, Lock, Pencil, Search, Share2, Trash2, Unlock, Waypoints } from 'lucide-react'
import { assignableModelTypes, atLeast, modelType, type Id } from '@pd/core'
import { duplicate, modelPath, objectVariant, label, openModel, remove, targetFolder } from '../lib/actions.ts'
import { go } from '../lib/route.ts'
import { ui } from '../lib/ui.ts'
import type { Workspace } from '../lib/workspace.ts'
import { toast } from '../ui/toast.tsx'
import type { MenuEntry } from '../ui/ui.tsx'

/** Everything one can do with items of the repository, wherever they are listed. */
export function itemMenu(ws: Workspace, ids: Id[], on: { rename?: (id: Id) => void; newFolder?: (parent: Id) => void } = {}): MenuEntry[] {
  const e = ws.repo.get(ids[0]), one = ids.length === 1
  if (!e) return []
  const why = ids.map(id => ws.access.can(ws.repo.get(id), 'write') ? undefined : 'You may read this but not change it').find(Boolean)
  const lock = 'lock' in e && e.lock
  const root = e.kind === 'group' && e.parentId === null
  if (!one) return [
    { label: `Compare the two models`, icon: <GitCompare size={14} />, disabled: ids.length !== 2 || ids.some(i => ws.repo.get(i)?.kind !== 'model'), run: () => ui.dialog('compare', { a: ids[0], b: ids[1] }) },
    { label: 'Consolidate into one object…', icon: <ArrowRightLeft size={14} />, disabled: !!why || ids.some(i => ws.repo.get(i)?.kind !== 'obj' || (ws.repo.get(i) as { type: string }).type !== (e as { type: string }).type), run: () => ui.dialog('consolidate', { ids }) },
    { label: 'Export…', icon: <Download size={14} />, disabled: !ids.some(i => ws.repo.get(i)?.kind === 'model'), run: () => ui.dialog('export', { modelIds: ids.filter(i => ws.repo.get(i)?.kind === 'model') }) },
    'line', { label: `Delete ${ids.length} items…`, icon: <Trash2 size={14} />, danger: true, disabled: why ?? false, run: () => remove(ws, ids) },
  ]
  return [
    e.kind === 'model' && { label: 'Open', icon: <Eye size={14} />, keys: 'Enter', run: () => openModel(ws, e.id) },
    e.kind === 'group' && { label: 'New model…', icon: <FilePlus2 size={14} />, disabled: why ?? false, run: () => ui.dialog('new-model', { groupId: e.id }) },
    e.kind === 'group' && !!on.newFolder && { label: 'New folder', icon: <FolderPlus size={14} />, disabled: why ?? false, run: () => on.newFolder!(e.id) },
    e.kind === 'group' && { label: 'New object…', icon: <Boxes size={14} />, disabled: why ?? false, run: () => ui.dialog('new-object', { groupId: e.id }) },
    e.kind === 'group' && { label: 'Import file…', icon: <Download size={14} />, disabled: why ?? false, run: () => ui.dialog('import', { groupId: e.id }) },
    e.kind === 'obj' && { label: 'Where it is used…', icon: <Search size={14} />, run: () => ui.dialog('usage', { id: e.id }) },
    e.kind === 'obj' && { label: 'What depends on it…', icon: <Waypoints size={14} />, run: () => { ui.set({ focus: e.id }); go(`/d/${ws.id}/analysis/impact?id=${e.id}`) } },
    e.kind === 'obj' && { label: 'New detail model', icon: <FilePlus2 size={14} />, disabled: why ?? false, items: assignableModelTypes(e.type).map(t => ({ label: modelType(t).name, run: () => ui.dialog('new-model', { groupId: targetFolder(ws), type: t, ownerId: e.id, name: label(e) }) })) },
    e.kind === 'obj' && { label: 'Generate a model from it…', icon: <Share2 size={14} />, run: () => ui.dialog('generate', { ids: [e.id] }) },
    e.kind === 'obj' && { label: 'Create variant', icon: <Copy size={14} />, disabled: why ?? false, run: () => objectVariant(ws, e.id) },
    e.kind === 'model' && { label: 'Copy model', icon: <Copy size={14} />, items: [
      { label: 'With the same objects', run: () => duplicate(ws, e.id, 'occurrence') }, { label: 'With new objects', run: () => duplicate(ws, e.id, 'definition') }, { label: 'As a variant', run: () => duplicate(ws, e.id, 'variant') }] },
    e.kind === 'model' && { label: 'Compare with…', icon: <GitCompare size={14} />, run: () => ui.dialog('compare', { a: e.id }) },
    e.kind === 'model' && { label: 'Export…', icon: <Download size={14} />, run: () => ui.dialog('export', { modelIds: [e.id] }) },
    !ws.desktop && e.kind === 'model' && { label: 'Copy link', icon: <Share2 size={14} />, run: () => { void navigator.clipboard.writeText(location.origin + modelPath(ws, e.id)); toast('Link copied') } },
    'line',
    !!on.rename && { label: 'Rename', icon: <Pencil size={14} />, keys: 'F2', disabled: why ?? false, run: () => on.rename!(e.id) },
    !ws.desktop && e.kind === 'model' && (lock ? { label: 'Unlock', icon: <Unlock size={14} />, disabled: lock.userId !== ws.me.id && !ws.access.can(e, 'manage') ? `Locked by ${lock.name}` : false, run: () => { ws.run('Unlocked', d => { d.set(e.id, 'lock', undefined); return true }) } }
      : { label: 'Lock for others', icon: <Lock size={14} />, disabled: why ?? false, run: () => { ws.run('Locked', d => { d.set(e.id, 'lock', { userId: ws.me.id, name: ws.me.name, at: Date.now() }); return true }) } }),
    !ws.desktop?.workflowBlocked && e.kind === 'group' && atLeast(ws.access.root(), 'manage') && { label: 'Access rights…', icon: <KeyRound size={14} />, run: () => go(`/d/${ws.id}/settings/rights?folder=${e.id}`) },
    !root && { label: 'Delete…', icon: <Trash2 size={14} />, keys: 'Del', danger: true, disabled: why ?? false, run: () => remove(ws, ids) },
  ]
}
