import {
  allowedConnections, alignOccurrences, connectableSymbols, copySelection, filterOf, insertFragment, isClip, modelType, moveOccurrences, nameOf, paste, placeObject, removeFromModel, reorder, setStyle, symbolOf, type Clip, type CopyMode, type Id, type MethodFilter, type ModelEntity, type Point, type Rect, type Style, type SymbolDef,
} from '@pd/core'
import { label } from '../lib/actions.ts'
import { plural } from '../lib/hooks.ts'
import { ui } from '../lib/ui.ts'
import type { Workspace } from '../lib/workspace.ts'
import { toast } from '../ui/toast.tsx'

/** What the open canvas offers to toolbars, menus and lists. */
export interface CanvasApi {
  modelId: Id
  fit(): void; zoom(to: number | 'in' | 'out'): void
  center(): Point
  /** Glides from the positions before a change to those after it. */
  glide(change: () => void): void
  element: HTMLElement
}
export const canvas: { current: CanvasApi | undefined } = { current: undefined }

let clip: Clip | undefined, brush: Style | undefined
export const hasClip = () => !!clip
export const hasBrush = () => !!brush

/** The filter chosen for this database, if any. */
export const activeFilter = (ws: Workspace): MethodFilter => { const s = ws.repo.configs('settings')[0]?.data as { filterId?: string } | undefined; return filterOf(ws.repo.as('config', s?.filterId)) }

export const selectedOccs = (ws: Workspace, ids = ui.get().selection) => ids.map(id => ws.repo.as('occ', id)).filter(o => o !== undefined)

export function removeSelection(ws: Workspace, ids = ui.get().selection): void {
  const live = ids.filter(id => ws.repo.has(id))
  if (!live.length) return
  const unused = ws.run(live.length === 1 ? 'Removed from model' : `Removed ${plural(live.length, 'item')}`, d => removeFromModel(d, { ids: live }))
  if (!unused) return
  ui.select([])
  // Rules have no life of their own; everything else stays available unless the user says otherwise.
  const quiet = unused.filter(id => { const o = ws.repo.as('obj', id); return o && (o.type === 'rule' || !nameOf(o)) }), named = unused.filter(id => !quiet.includes(id) && ws.repo.has(id))
  if (quiet.length) ws.run('Removed unused symbols', d => { for (const id of quiet) d.del(id); return true })
  if (named.length) toast(named.length === 1 ? `“${label(ws.repo.get(named[0]!))}” stays in the repository, used in no model` : `${named.length} objects stay in the repository, used in no model`, 'info', { label: named.length === 1 ? 'Delete it too' : 'Delete them too', run: () => ws.run('Deleted unused objects', d => { for (const id of named) if (d.repo.has(id) && !d.repo.occsOfDef(id).length) d.del(id); return true }) })
}

export function copy(ws: Workspace, data?: DataTransfer | null): boolean {
  const c = copySelection(ws.repo, ui.get().selection)
  if (!c.occs.length && !c.shapes.length) return false
  clip = c
  const text = JSON.stringify(c)
  if (data) data.setData('text/plain', text); else void navigator.clipboard?.writeText(text).catch(() => {})
  return true
}
export function pasteInto(ws: Workspace, modelId: Id, mode: CopyMode, text?: string, at?: Point): boolean {
  let c = clip
  if (text) { try { const v: unknown = JSON.parse(text); if (isClip(v)) c = v; else return false } catch { return false } }
  if (!c) return false
  const r = ws.run('Pasted', d => paste(d, { modelId, clip: c, mode, ...(at ? { at } : {}) }))
  if (r) { ui.select(r.ids); if (r.skipped) toast(`${plural(r.skipped, 'item')} left out because this model type does not allow them`) }
  return !!r
}
export function duplicateSelection(ws: Workspace, modelId: Id): void {
  const c = copySelection(ws.repo, ui.get().selection)
  const r = ws.run('Duplicated', d => paste(d, { modelId, clip: c, mode: 'occurrence' }))
  if (r) ui.select(r.ids)
}
export function selectAll(ws: Workspace, modelId: Id): void { ui.select([...ws.repo.occsIn(modelId), ...ws.repo.shapesIn(modelId)].map(e => e.id)) }
export function align(ws: Workspace, mode: Parameters<typeof alignOccurrences>[1]['mode']): void { ws.run('Aligned', d => { alignOccurrences(d, { ids: ui.get().selection, mode }); return true }) }
export function nudge(ws: Workspace, dx: number, dy: number): void { ws.run('Moved', d => { moveOccurrences(d, { ids: ui.get().selection, dx, dy }); return true }) }
export function order(ws: Workspace, to: 'front' | 'back'): void { ws.run(to === 'front' ? 'Brought to front' : 'Sent to back', d => { reorder(d, { ids: ui.get().selection, to }); return true }) }
export function style(ws: Workspace, ids: Id[], s: Partial<Record<keyof Style, unknown>>): void { ws.run('Changed format', d => { setStyle(d, { ids, style: s }); return true }) }
export function copyFormat(ws: Workspace): void { const e = ws.repo.get(ui.get().selection[0]); if (e && 'style' in e) brush = e.style ?? {}; else brush = {}; toast('Format copied') }
export function pasteFormat(ws: Workspace): void { if (brush) style(ws, ui.get().selection, { fill: undefined, stroke: undefined, strokeWidth: undefined, dash: undefined, color: undefined, fontSize: undefined, bold: undefined, align: undefined, ...brush }) }

/** Arranges the model, or the selected symbols only. */
export async function arrange(ws: Workspace, modelId: Id, dir?: 'DOWN' | 'RIGHT'): Promise<void> {
  const sel = selectedOccs(ws).filter(o => !symbolOf(o.symbol).container)
  const ids = sel.length > 1 ? sel.map(o => o.id) : undefined
  const { computeLayout, applyLayout } = await import('@pd/core/layout')
  try {
    const r = await computeLayout(ws.repo, modelId, { ...(ids ? { ids } : {}), ...(dir ? { dir } : {}) })
    const go = () => { ws.run(ids ? 'Arranged selection' : 'Arranged model', d => { applyLayout(d, r); return true }) }
    if (canvas.current?.modelId === modelId) canvas.current.glide(go); else go()
  } catch (e) { toast(`The model could not be arranged: ${(e as Error).message}`, 'error') }
}

/** Symbols worth offering next to an object: what carries the model on first, then one per kind of detail. */
export function nextSymbols(ws: Workspace, model: ModelEntity, objType: string, occId?: Id): { main: SymbolDef[]; all: SymbolDef[] } {
  const mt = modelType(model.type), all = connectableSymbols(model.type, objType, activeFilter(ws)), main: SymbolDef[] = [], seen = new Set<string>()
  const forward = (s: SymbolDef) => allowedConnections(model.type, objType, s.type).some(c => c.tag === 'flow' || !mt.structural.includes('function'))
  for (const s of all) if (mt.structural.includes(s.type) && forward(s) && !seen.has(s.type) && !/Start/.test(s.id)) { seen.add(s.type); main.push(s) }
  if (mt.family === 'epc') {
    // Events and functions take turns; after a rule it depends on what comes before it.
    let before = objType, at = occId
    for (let i = 0; before === 'rule' && at && i < 20; i++) { at = ws.repo.cxosTo(at)[0]?.srcOcc; before = ws.repo.as('obj', ws.repo.as('occ', at)?.defId)?.type ?? '' }
    const order = before === 'event' ? ['function', 'rule', 'event'] : ['event', 'rule', 'function'], rank = (s: SymbolDef) => { const i = order.indexOf(s.type); return i < 0 ? 9 : i }
    main.sort((a, b) => rank(a) - rank(b))
  }
  if (mt.structural.includes(objType)) for (const t of ['role', 'orgUnit', 'infoCarrier', 'application', 'risk', 'kpi', 'control']) { const s = all.find(q => q.type === t); if (s && !seen.has(s.type) && main.length < 6) { seen.add(s.type); main.push(s) } }
  return { main: main.length ? main.slice(0, 6) : all.slice(0, 5), all }
}

export function placeFromClipboardImage(ws: Workspace, modelId: Id, file: File, at: Point): void {
  if (file.size > 700_000) { toast('Pictures can be up to 700 KB', 'error'); return }
  const r = new FileReader()
  r.onload = () => { const src = r.result as string, img = new Image(); img.onload = () => { const k = Math.min(1, 480 / img.width); import('@pd/core').then(({ addShape }) => { const id = ws.run('Added picture', d => addShape(d, { modelId, shape: 'image', src, x: at.x, y: at.y, w: Math.round(img.width * k), h: Math.round(img.height * k) })); if (id) ui.select([id]) }) }; img.src = src }
  r.readAsDataURL(file)
}
export { insertFragment, placeObject }
export type { Rect }
