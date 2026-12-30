import {
  exportAml, exportBpmn, importAml, importBpmn, importObjectTable, mergeEntities, modelType, objectTable, parseCsv, parseDump, parseXlsx, processManual, renderSvg, reports, subsetOf, toDump, toXlsx, type Cell, type Entity, type Id, type MergeResult,
} from '@pd/core'
import { label } from './actions.ts'
import { download } from './hooks.ts'
import { prefs } from './prefs.ts'
import type { Workspace } from './workspace.ts'
import latin400 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2?url'
import latin600 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2?url'
import ext400 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-ext-400-normal.woff2?url'
import arabic400 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2?url'
import arabic600 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-600-normal.woff2?url'

export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const loaded = new Map<string, Promise<string>>()
const data = (url: string) => { let p = loaded.get(url); if (!p) { p = fetch(url).then(r => r.arrayBuffer()).then(b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }); loaded.set(url, p) } return p }
/** Puts the fonts into the drawing, so that it looks the same on every computer. */
async function withFonts(svg: string): Promise<string> {
  const faces: [string, string, number][] = [['IBM Plex Sans', latin400, 400], ['IBM Plex Sans', latin600, 600]]
  if (/[\u0100-\u024f]/.test(svg)) faces.push(['IBM Plex Sans', ext400, 400])
  if (/[\u0600-\u06ff]/.test(svg)) faces.push(['IBM Plex Sans Arabic', arabic400, 400], ['IBM Plex Sans Arabic', arabic600, 600])
  const css = (await Promise.all(faces.map(async ([f, u, w]) => `@font-face{font-family:'${f}';font-weight:${w};src:url(data:font/woff2;base64,${await data(u)}) format('woff2')}`))).join('')
  return svg.replace(/(<svg[^>]*>)/, `$1<style>${css}</style>`)
}
export const svgOf = (ws: Workspace, id: Id) => renderSvg(ws.repo, id, { locale: prefs.get().locale, title: label(ws.repo.get(id)) })
async function png(svg: string, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image(); img.src = url; await img.decode()
    const k = Math.min(scale, 16000 / Math.max(img.width, img.height)), c = document.createElement('canvas')
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('The picture is too large'))), 'image/png'))
  } finally { URL.revokeObjectURL(url) }
}

export type Format = 'svg' | 'png' | 'bpmn' | 'aml' | 'json' | 'steps' | 'objects' | 'manual'
export async function exportModels(ws: Workspace, ids: Id[], format: Format): Promise<void> {
  const locale = prefs.get().locale, name = ids.length === 1 ? label(ws.repo.get(ids[0]!)) : `${ids.length} models`
  if (format === 'svg' || format === 'png') for (const id of ids) { const n = label(ws.repo.get(id)), svg = await withFonts(svgOf(ws, id)); if (format === 'svg') download(`${n}.svg`, svg, 'image/svg+xml'); else download(`${n}.png`, await png(svg), 'image/png') }
  else if (format === 'bpmn') for (const id of ids) download(`${label(ws.repo.get(id))}.bpmn`, exportBpmn(ws.repo, id, locale), 'application/xml')
  else if (format === 'aml') download(`${name}.xml`, exportAml(ws.repo, { modelIds: ids }), 'application/xml')
  else if (format === 'json') download(`${name}.pdb.json`, JSON.stringify(toDump(name, subsetOf(ws.repo, ids))), 'application/json')
  else if (format === 'steps') download(`${name} steps.xlsx`, toXlsx(reports.find(r => r.id === 'steps')!.build({ repo: ws.repo, locale, modelIds: ids })), XLSX)
  else if (format === 'objects') download(`${name} objects.xlsx`, toXlsx([{ name: 'Objects', rows: objectTable(ws.repo, new Set(ids.flatMap(id => ws.repo.occsIn(id).map(o => o.defId)).filter(id => ws.repo.as('obj', id)?.type !== 'rule')), locale) }]), XLSX)
  else download(`${name} manual.html`, manualOf(ws, ids, name), 'text/html')
}
export const manualOf = (ws: Workspace, ids: Id[], title: string) => processManual({ repo: ws.repo, locale: prefs.get().locale, modelIds: ids, title, date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) })

/** Prints through a hidden frame, so that only the document itself goes on paper. */
export function printHtml(html: string): void {
  const f = document.createElement('iframe'), url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'; f.src = url
  f.onload = () => { f.contentWindow!.focus(); f.contentWindow!.print(); setTimeout(() => { f.remove(); URL.revokeObjectURL(url) }, 60_000) }
  document.body.append(f)
}
export interface PrintOptions { paper: 'A4' | 'A3'; landscape: boolean; pages: number }
/** Splits a drawing over as many sheets side by side as asked for. */
export async function printModels(ws: Workspace, ids: Id[], o: PrintOptions): Promise<void> {
  const [short, long] = o.paper === 'A4' ? [210, 297] : [297, 420], [pw, ph] = o.landscape ? [long, short] : [short, long], w = pw - 20, h = ph - 28
  let body = ''
  for (const id of ids) {
    const svg = await withFonts(svgOf(ws, id)), vb = /viewBox="([^"]+)"/.exec(svg)![1]!.split(' ').map(Number) as [number, number, number, number]
    // One page wide also means one page high; more pages keep that width and continue downwards.
    const unit = o.pages === 1 ? Math.max(vb[2] / w, vb[3] / h) : vb[2] / (w * o.pages), rows = o.pages === 1 ? 1 : Math.max(1, Math.ceil(vb[3] / unit / h - 0.02))
    for (let r = 0; r < rows; r++) for (let c = 0; c < o.pages; c++) body += `<section><div>${svg.replace(/viewBox="[^"]+"/, `viewBox="${vb[0] + c * w * unit} ${vb[1] + r * h * unit} ${w * unit} ${h * unit}"`).replace(/ width="[^"]+" height="[^"]+"/, ` width="${w}mm" height="${h}mm"`)}</div><p>${label(ws.repo.get(id)).replace(/[<&]/g, x => (x === '<' ? '&lt;' : '&amp;'))}${rows * o.pages > 1 ? ` · ${r * o.pages + c + 1} of ${rows * o.pages}` : ''}</p></section>`
  }
  printHtml(`<!doctype html><meta charset="utf-8"><title>${label(ws.repo.get(ids[0]!)).replace(/[<&]/g, '')}</title><style>@page{size:${pw}mm ${ph}mm;margin:10mm}body{margin:0;font:9pt 'IBM Plex Sans',Arial,sans-serif;color:#444}section{break-after:page;height:${h + 7}mm;overflow:hidden}section:last-child{break-after:auto}p{margin:1mm 0 0}</style>${body}`)
}

// ---- import -------------------------------------------------------------------------------------------------------
export type Parsed =
  | { kind: 'content'; format: 'ARIS XML' | 'BPMN 2.0' | 'Process Designer file'; entities: Entity[]; warnings: string[]; needsLayout: boolean; reused: number }
  | { kind: 'table'; format: 'Table'; rows: Cell[][] }
export async function parseFile(ws: Workspace, file: File, groupId: Id): Promise<Parsed> {
  if (/\.xlsx$/i.test(file.name)) return { kind: 'table', format: 'Table', rows: parseXlsx(new Uint8Array(await file.arrayBuffer()))[0]?.rows ?? [] }
  if (/\.(csv|txt)$/i.test(file.name)) return { kind: 'table', format: 'Table', rows: parseCsv(await file.text()) }
  const bytes = new Uint8Array(await file.arrayBuffer()), enc = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : /encoding=["']([\w-]+)/i.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 200)))?.[1] ?? 'utf-8'
  let text: string; try { text = new TextDecoder(enc).decode(bytes) } catch { text = new TextDecoder().decode(bytes) }
  if (text.trimStart().startsWith('{')) return { kind: 'content', format: 'Process Designer file', entities: parseDump(text).entities, warnings: [], needsLayout: false, reused: 0 }
  if (/<([\w-]+:)?definitions[\s>]/.test(text.slice(0, 4000))) { const r = importBpmn(text, { name: file.name.replace(/\.[^.]+$/, ''), groupId, locale: prefs.get().locale, repo: ws.repo }); return { kind: 'content', format: 'BPMN 2.0', ...r } }
  return { kind: 'content', format: 'ARIS XML', reused: 0, ...importAml(text) }
}
export async function importParsed(ws: Workspace, p: Parsed, o: { groupId: Id; mode: 'merge' | 'copy'; keep: boolean; type: string }): Promise<{ models: Id[]; summary: string; problems: string[] } | undefined> {
  if (p.kind === 'table') { const r = ws.run('Imported table', d => importObjectTable(d, p.rows, { groupId: o.groupId, defaultType: o.type }, ws.ctx())); return r && { models: [], summary: `${r.created} created, ${r.updated} updated`, problems: r.problems } }
  const r: MergeResult | undefined = ws.run(`Imported ${p.format}`, d => mergeEntities(d, p.entities, { groupId: o.groupId, mode: o.mode, contain: p.format !== 'Process Designer file', definitions: o.keep ? 'keep' : 'update' }))
  if (!r) return undefined
  if (p.needsLayout) { const { computeLayout, applyLayout } = await import('@pd/core/layout'); for (const m of r.models) if (modelType(ws.repo.need('model', m).type).family !== 'matrix') { const l = await computeLayout(ws.repo, m); ws.run('Arranged imported model', d => { applyLayout(d, l); return true }) } }
  const n = (k: string) => (r.added[k] ?? 0), u = (r.updated.model ?? 0) + (r.updated.obj ?? 0)
  return { models: r.models, summary: `${n('model')} models and ${n('obj')} objects added${u ? `, ${u} updated` : ''}`, problems: [] }
}
