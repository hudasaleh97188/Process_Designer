import { AlignCenterHorizontal, AppWindow, ArrowLeftRight, BringToFront, ClipboardPaste, Copy, CopyPlus, Eye, EyeOff, FilePlus2, Image, Link2, ListChecks, Maximize, MessageSquare, Pencil, Puzzle, RotateCw, Route, Scissors, Search, SendToBack, Shapes, Spline, StickyNote, Trash2, Type, Waypoints, Wand2 } from 'lucide-react'
import {
  allowedConnections, assignableModelTypes, changeConnectionType, changeSymbol, connectionType, impactOf, modelType, removeFromModel, reverseConnection, symbolOf, symbols, isSymbolAllowed, type Id, type ModelEntity, type Point, type Side,
} from '@pd/core'
import { label, openModel, targetFolder } from '../lib/actions.ts'
import { go } from '../lib/route.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { prefs } from '../lib/prefs.ts'
import { ui } from '../lib/ui.ts'
import type { Workspace } from '../lib/workspace.ts'
import type { MenuEntry } from '../ui/ui.tsx'
import { align, arrange, copy, copyFormat, duplicateSelection, hasBrush, hasClip, nextSymbols, order, pasteFormat, pasteInto, placeFromClipboardImage, removeSelection, selectAll, selectedOccs } from './ops.ts'
import { SymbolThumb } from './Thumb.tsx'

export const modelChooser = (ws: Workspace, ownerId: Id): MenuEntry[] => ws.repo.assignmentsOf(ownerId).map(a => ws.repo.as('model', a.modelId)).filter(m => m !== undefined).map(m => ({ label: label(m), icon: <ModelIcon type={m.type} />, run: () => openModel(ws, m.id) }))

export const alignItems = (ws: Workspace): MenuEntry[] => [
  { label: 'Left edges', run: () => align(ws, 'left') }, { label: 'Centres, one above the other', run: () => align(ws, 'center') }, { label: 'Right edges', run: () => align(ws, 'right') }, 'line',
  { label: 'Top edges', run: () => align(ws, 'top') }, { label: 'Middles, side by side', run: () => align(ws, 'middle') }, { label: 'Bottom edges', run: () => align(ws, 'bottom') }, 'line',
  { label: 'Equal gaps across', run: () => align(ws, 'spread-h') }, { label: 'Equal gaps down', run: () => align(ws, 'spread-v') }, 'line', { label: 'Same size as the first', run: () => align(ws, 'same-size') },
]
/** Relationship types that could replace the one shown, in either direction. */
export function typeItems(ws: Workspace, cxoId: Id): MenuEntry[] {
  const c = ws.repo.as('cxo', cxoId), x = ws.repo.as('cxn', c?.cxnId), m = ws.repo.as('model', c?.modelId)
  if (!c || !x || !m) return []
  const s = ws.repo.need('obj', x.src), t = ws.repo.need('obj', x.dst)
  return allowedConnections(m.type, s.type, t.type).map(k => ({ label: k.name, checked: k.id === x.type, run: () => ws.run(`Changed connection to “${k.name}”`, d => { changeConnectionType(d, { cxoId, type: k.id }); return true }) }))
}
export const symbolChoices = (ws: Workspace, occId: Id): string[] => { const o = ws.repo.as('occ', occId), m = ws.repo.as('model', o?.modelId), def = ws.repo.as('obj', o?.defId); return o && m && def ? [...symbols.values()].filter(s => s.type === def.type && isSymbolAllowed(m.type, s.id) && !!s.container === !!symbolOf(o.symbol).container).map(s => s.id) : [] }
export function toFlowSource(ws: Workspace, id: Id): void { const seen = new Set<Id>([id]), def = ws.repo.need('occ', id); for (const c of [...ws.repo.cxosFrom(id), ...ws.repo.cxosTo(id)]) { seen.add(c.srcOcc); seen.add(c.dstOcc) } for (let p = def.parentId; p; p = ws.repo.as('occ', p)?.parentId) seen.add(p); ui.set({ spotlight: seen }) }
export function pickImage(ws: Workspace, modelId: Id, at: Point): void { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/jpeg,image/gif,image/svg+xml,image/webp'; i.onchange = () => { const f = i.files?.[0]; if (f) placeFromClipboardImage(ws, modelId, f, at) }; i.click() }

export function contextMenu(ws: Workspace, model: ModelEntity, at: Point, on: { append: (from: Id, symbol: string, side?: Side) => void; rename: (id: Id) => void; fit: () => void; locked: string | undefined }): MenuEntry[] {
  const sel = ui.get().selection, no = on.locked ?? false, one = sel.length === 1 ? ws.repo.get(sel[0]) : undefined
  const paste: MenuEntry = { label: 'Paste', icon: <ClipboardPaste size={14} />, disabled: no || !hasClip(), items: [
    { label: 'The same objects', keys: 'Ctrl+V', run: () => pasteInto(ws, model.id, 'occurrence', undefined, at) }, { label: 'As new objects', keys: 'Ctrl+Shift+V', run: () => pasteInto(ws, model.id, 'definition', undefined, at) }, { label: 'As variants', run: () => pasteInto(ws, model.id, 'variant', undefined, at) }] }
  if (!sel.length) return [
    paste, { label: 'Add', icon: <Shapes size={14} />, disabled: no, items: [
      { label: 'Text', icon: <Type size={14} />, run: () => ui.set({ placing: { symbol: '', shape: 'text' } }) }, { label: 'Note', icon: <StickyNote size={14} />, run: () => ui.set({ placing: { symbol: '', shape: 'note' } }) },
      { label: 'Rectangle', run: () => ui.set({ placing: { symbol: '', shape: 'rect' } }) }, { label: 'Ellipse', run: () => ui.set({ placing: { symbol: '', shape: 'ellipse' } }) }, { label: 'Picture…', icon: <Image size={14} />, run: () => pickImage(ws, model.id, at) }] },
    'line', { label: 'Select all', keys: 'Ctrl+A', run: () => selectAll(ws, model.id) }, { label: 'Arrange model', icon: <Wand2 size={14} />, keys: 'Ctrl+Shift+L', disabled: no, run: () => { void arrange(ws, model.id) } },
    { label: 'Add or remove space', disabled: no, run: () => ui.set({ placing: { symbol: '', room: true } }) }, { label: 'Fit to window', icon: <Maximize size={14} />, keys: 'Ctrl+0', run: on.fit },
    !!ui.get().spotlight && { label: 'Show everything again', icon: <Eye size={14} />, run: () => ui.set({ spotlight: undefined }) },
    'line', { label: 'Comment on this model', icon: <MessageSquare size={14} />, run: () => { prefs.set({ showInspector: true }); ui.set({ focus: model.id }); ui.dialog('inspector-tab', { tab: 'comments' }) } },
  ]
  if (one?.kind === 'cxo') return edgeMenu(ws, model, one.id, no)
  const occs = selectedOccs(ws), o = one?.kind === 'occ' ? one : undefined, def = o && ws.repo.need('obj', o.defId)
  const choices = o ? symbolChoices(ws, o.id) : []
  return [
    !!one && { label: one.kind === 'shape' ? 'Edit text' : 'Rename', icon: <Pencil size={14} />, keys: 'F2', disabled: no, run: () => on.rename(one.id) },
    !!o && { label: 'Add and connect', icon: <Link2 size={14} />, disabled: no, items: nextSymbols(ws, model, def!.type).all.slice(0, 18).map(s => ({ label: s.name, icon: <SymbolThumb symbol={s.id} w={26} h={16} />, run: () => on.append(o.id, s.id) })) },
    choices.length > 1 && { label: 'Change symbol', icon: <Shapes size={14} />, disabled: no, items: choices.map(s => ({ label: symbolOf(s).name, icon: <SymbolThumb symbol={s} w={26} h={16} />, checked: s === o!.symbol, run: () => ws.run('Changed symbol', d => { changeSymbol(d, { occId: o!.id, symbol: s }); return true }) })) },
    !!def && def.type !== 'rule' && { label: 'Detail models', icon: <FilePlus2 size={14} />, items: [
      ...modelChooser(ws, def.id), ws.repo.assignmentsOf(def.id).length > 0 && 'line',
      { label: 'New', disabled: ws.lockedBecause(def.id) ?? false, items: assignableModelTypes(def.type).map(t => ({ label: modelType(t).name, icon: <ModelIcon type={t} />, run: () => ui.dialog('new-model', { groupId: targetFolder(ws), type: t, ownerId: def.id, name: label(def) }) })) },
      { label: 'Choose an existing model…', disabled: ws.lockedBecause(def.id) ?? false, run: () => ui.dialog('assign', { ownerId: def.id }) },
      { label: o!.hideAssignment ? 'Show the icon' : 'Hide the icon', icon: <EyeOff size={14} />, disabled: no || !ws.repo.assignmentsOf(def.id).length, run: () => ws.run('Changed icon', d => { d.set(o!.id, 'hideAssignment', o!.hideAssignment ? undefined : true); return true }) }] },
    'line',
    { label: 'Cut', icon: <Scissors size={14} />, keys: 'Ctrl+X', disabled: no, run: () => { copy(ws); removeSelection(ws) } }, { label: 'Copy', icon: <Copy size={14} />, keys: 'Ctrl+C', run: () => copy(ws) }, paste,
    { label: 'Duplicate', icon: <CopyPlus size={14} />, keys: 'Ctrl+D', disabled: no, run: () => duplicateSelection(ws, model.id) },
    'line',
    { label: 'Format', disabled: no, items: [
      { label: 'Copy format', keys: 'Ctrl+Alt+C', run: () => copyFormat(ws) }, { label: 'Paste format', keys: 'Ctrl+Alt+V', disabled: !hasBrush(), run: () => pasteFormat(ws) }, 'line',
      { label: 'Bring to front', icon: <BringToFront size={14} />, run: () => order(ws, 'front') }, { label: 'Send to back', icon: <SendToBack size={14} />, run: () => order(ws, 'back') }, occs.length > 0 && 'line',
      occs.length > 0 && { label: 'Turn text', icon: <RotateCw size={14} />, items: [0, 270, 90].map(a => ({ label: a === 0 ? 'Across' : a === 270 ? 'Upwards' : 'Downwards', checked: (o?.textAngle ?? 0) === a, run: () => ws.run('Turned text', d => { for (const q of selectedOccs(ws)) d.set(q.id, 'textAngle', a || undefined); return true }) })) }] },
    sel.length > 1 && { label: 'Align', icon: <AlignCenterHorizontal size={14} />, disabled: no, items: alignItems(ws) },
    occs.length > 1 && { label: 'Arrange these', icon: <Wand2 size={14} />, disabled: no, run: () => { void arrange(ws, model.id) } },
    occs.length > 0 && { label: 'Save as fragment…', icon: <Puzzle size={14} />, run: () => ui.dialog('fragment', { ids: sel, modelType: model.type }) },
    'line',
    !!o && { label: 'Highlight what it is connected with', icon: <Eye size={14} />, run: () => toFlowSource(ws, o.id) },
    !!def && def.type !== 'rule' && { label: 'Where it is used…', icon: <Search size={14} />, run: () => ui.dialog('usage', { id: def.id }) },
    !!def && def.type !== 'rule' && impactOf(ws.repo, def.id, 1).length > 0 && { label: 'What depends on it…', icon: <Waypoints size={14} />, run: () => go(`/d/${ws.id}/analysis/impact?id=${def.id}`) },
    !!def && ['objective', 'kpi', 'application', 'function', 'orgUnit', 'risk'].includes(def.type) && { label: 'Generate a model from it…', icon: <AppWindow size={14} />, run: () => ui.dialog('generate', { ids: [def.id] }) },
    'line',
    { label: 'Remove from model', icon: <Trash2 size={14} />, keys: 'Del', disabled: no, run: () => removeSelection(ws) },
    !!def && def.type !== 'rule' && { label: 'Delete everywhere…', danger: true, disabled: ws.lockedBecause(def.id) ?? no, run: () => ui.dialog('delete', { ids: [def.id] }) },
  ]
}

export function edgeMenu(ws: Workspace, model: ModelEntity, id: Id, no: string | false): MenuEntry[] {
  const c = ws.repo.need('cxo', id), x = ws.repo.need('cxn', c.cxnId), flow = connectionType(x.type).tag === 'flow'
  const set = (l: string, k: 'showType' | 'flow', v: unknown) => ws.run(l, d => { d.set(id, k, v); return true })
  return [
    { label: 'Connection type', icon: <ListChecks size={14} />, disabled: no, items: typeItems(ws, id) },
    { label: 'Turn around', icon: <ArrowLeftRight size={14} />, disabled: no || !reversible(ws, id), run: () => { const n = ws.run('Turned connection around', d => reverseConnection(d, { cxoId: id })); if (n) ui.select([n]) } },
    { label: c.showType ? 'Hide the type name' : 'Show the type name', disabled: no, run: () => set('Changed label', 'showType', c.showType ? undefined : true) },
    model.type === 'bpmn' && flow && { label: 'Kind of flow', disabled: no, items: ([['Normal', undefined], ['Default', 'default'], ['Conditional', 'conditional']] as const).map(([l, v]) => ({ label: l, checked: c.flow === v, run: () => set('Changed flow', 'flow', v) })) },
    { label: 'Route automatically', icon: <Route size={14} />, disabled: no || !c.points?.length, run: () => straighten(ws, [id]) },
    'line', { label: 'Show properties', icon: <Spline size={14} />, run: () => prefs.set({ showInspector: true }) },
    'line', { label: 'Remove connection', icon: <Trash2 size={14} />, keys: 'Del', disabled: no, run: () => { ws.run('Removed connection', d => removeFromModel(d, { ids: [id] })); ui.select([]) } },
  ]
}
export function reversible(ws: Workspace, id: Id): boolean { const c = ws.repo.as('cxo', id), x = ws.repo.as('cxn', c?.cxnId), m = ws.repo.as('model', c?.modelId); return !!x && !!m && allowedConnections(m.type, ws.repo.need('obj', x.dst).type, ws.repo.need('obj', x.src).type).length > 0 }
export function straighten(ws: Workspace, ids: Id[]): void { ws.run('Routed connection', d => { for (const id of ids) d.patch(id, { points: undefined, srcSide: undefined, dstSide: undefined }); return true }) }
