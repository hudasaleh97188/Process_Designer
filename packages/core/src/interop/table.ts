import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Draft } from '../commands/draft.ts'
import { createGroup, createObject, setAttribute, type Ctx } from '../commands/edit.ts'
import { attributeTypes, objectTypes, parseDuration } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { AttrValue, Id } from '../types.ts'
import { nameOf, normalize, textOf } from '../util.ts'
import { displayValue } from '../render/display.ts'
import { childOf, childrenOf, el, parseXml } from './xml.ts'
import { escapeXml } from '../render/svg.ts'

export type Cell = string | number | boolean | null | undefined
export interface Sheet { name: string; rows: Cell[][]; /** Column widths in characters. */ widths?: number[] }

// ---- CSV ---------------------------------------------------------------------------------------------------------

/** Text that a spreadsheet would run as a formula is written as plain text. */
const guard = (s: string) => (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s)
export const toCsv = (rows: Cell[][]): string =>
  '\ufeff' + rows.map(r => r.map(c => { const s = guard(c === null || c === undefined ? '' : String(c)); return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(',')).join('\r\n')

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\ufeff/, '')
  const head = src.slice(0, src.search(/[\r\n]|$/))
  const sep = [',', ';', '\t'].map(s => [s, head.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0]
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!
    if (quoted) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"' && cell === '') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(c => c.trim() !== ''))
}

// ---- XLSX --------------------------------------------------------------------------------------------------------

const column = (i: number): string => (i < 26 ? '' : column(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26))
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

export function toXlsx(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const names = new Set<string>()
  const named = sheets.map(s => {
    const base = s.name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 28) || 'Sheet'
    let name = base
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base} ${n}`
    names.add(name.toLowerCase())
    return { ...s, name }
  })
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(HEAD + el('Types', { xmlns: `${PKG}/content-types` }, [el('Default', { Extension: 'rels', ContentType: 'application/vnd.openxmlformats-package.relationships+xml' }), el('Default', { Extension: 'xml', ContentType: 'application/xml' }), el('Override', { PartName: '/xl/workbook.xml', ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml' }), el('Override', { PartName: '/xl/styles.xml', ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml' }), ...named.map((_, i) => el('Override', { PartName: `/xl/worksheets/sheet${i + 1}.xml`, ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml' }))])),
    '_rels/.rels': strToU8(HEAD + el('Relationships', { xmlns: `${PKG}/relationships` }, [el('Relationship', { Id: 'rId1', Type: `${REL}/officeDocument`, Target: 'xl/workbook.xml' })])),
    'xl/workbook.xml': strToU8(HEAD + el('workbook', { xmlns: NS, 'xmlns:r': REL }, [el('sheets', {}, named.map((s, i) => el('sheet', { name: s.name, sheetId: i + 1, 'r:id': `rId${i + 1}` })))])),
    'xl/_rels/workbook.xml.rels': strToU8(HEAD + el('Relationships', { xmlns: `${PKG}/relationships` }, [...named.map((_, i) => el('Relationship', { Id: `rId${i + 1}`, Type: `${REL}/worksheet`, Target: `worksheets/sheet${i + 1}.xml` })), el('Relationship', { Id: `rId${named.length + 1}`, Type: `${REL}/styles`, Target: 'styles.xml' })])),
    'xl/styles.xml': strToU8(`${HEAD}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EDF2"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`),
  }
  named.forEach((s, i) => {
    const width = Math.max(1, ...s.rows.map(r => r.length))
    const rows = s.rows.map((r, y) => el('row', { r: y + 1 }, r.map((c, x) => {
      if (c === null || c === undefined || c === '') return ''
      const at = { r: `${column(x)}${y + 1}`, s: y === 0 ? 1 : 2 }
      if (typeof c === 'number' && Number.isFinite(c)) return el('c', at, el('v', {}, String(c)))
      if (typeof c === 'boolean') return el('c', { ...at, t: 'b' }, el('v', {}, c ? '1' : '0'))
      return el('c', { ...at, t: 'inlineStr' }, el('is', {}, `<t xml:space="preserve">${escapeXml(String(c).slice(0, 32000))}</t>`))
    }).join('')))
    const cols = Array.from({ length: width }, (_, x) => { const w = s.widths?.[x] ?? Math.min(48, Math.max(10, ...s.rows.slice(0, 200).map(r => String(r[x] ?? '').length + 2))); return el('col', { min: x + 1, max: x + 1, width: w, customWidth: 1 }) })
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(HEAD + el('worksheet', { xmlns: NS }, [
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>', el('cols', {}, cols), el('sheetData', {}, rows), s.rows.length > 1 ? el('autoFilter', { ref: `A1:${column(width - 1)}${s.rows.length}` }) : '',
    ]))
  })
  return zipSync(files) as Uint8Array<ArrayBuffer>
}

export function parseXlsx(data: Uint8Array): Sheet[] {
  let total = 0
  const files = unzipSync(data, { filter: f => { total += f.originalSize; if (total > 300_000_000) throw new Error('The workbook is too large'); return /\.(xml|rels)$/.test(f.name) } })
  const read = (name: string) => (files[name] ? parseXml(strFromU8(files[name]!)) : undefined)
  const text = (n: Parameters<typeof childOf>[0]): string => (n ? [...childrenOf(n, 't').map(t => t.text), ...childrenOf(n, 'r').map(r => childOf(r, 't')?.text ?? '')].join('') : '')
  const shared = childrenOf(read('xl/sharedStrings.xml'), 'si').map(text)
  const book = read('xl/workbook.xml')
  if (!book) throw new Error('This is not an Excel workbook')
  const rels = new Map(childrenOf(read('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.attrs.Id, r.attrs.Target ?? '']))
  return childrenOf(childOf(book, 'sheets'), 'sheet').flatMap(s => {
    const target = rels.get(Object.entries(s.attrs).find(([k]) => k.endsWith(':id'))?.[1] ?? '')
    const sheet = target && read(target.startsWith('/') ? target.slice(1) : `xl/${target}`)
    if (!sheet) return []
    const rows: Cell[][] = []
    for (const r of childrenOf(childOf(sheet, 'sheetData'), 'row')) {
      const cells: Cell[] = []
      let next = 0
      for (const c of childrenOf(r, 'c')) {
        const ref = /^([A-Z]+)/.exec(c.attrs.r ?? '')?.[1]
        const x = ref ? [...ref].reduce((t, ch) => t * 26 + ch.charCodeAt(0) - 64, 0) - 1 : next
        next = x + 1
        const v = childOf(c, 'v')?.text
        cells[x] = c.attrs.t === 's' ? shared[Number(v)] ?? '' : c.attrs.t === 'inlineStr' ? text(childOf(c, 'is')) : c.attrs.t === 'b' ? v === '1' : c.attrs.t === 'str' || c.attrs.t === 'e' ? v ?? '' : v === undefined || v === '' ? null : Number(v)
      }
      rows[(Number(r.attrs.r) || rows.length + 1) - 1] = Array.from(cells, x => x ?? null)
    }
    return [{ name: s.attrs.name ?? 'Sheet', rows: Array.from(rows, r => r ?? []) }]
  })
}

// ---- object lists ------------------------------------------------------------------------------------------------

/** Object definitions as a table: one column per attribute in use. The result can be edited and read back. */
export function objectTable(repo: Repo, objIds: Iterable<Id>, locale = 'en'): Cell[][] {
  const objs = [...objIds].map(id => repo.need('obj', id)).filter(o => !o.restricted)
  const attrs = [...attributeTypes.keys()].filter(a => a !== 'name' && (a === 'description' || objs.some(o => o.attrs[a] !== undefined)))
  return [['ID', 'Type', 'Name', 'Folder', ...attrs.map(a => attributeTypes.get(a)!.name)],
    ...objs.map(o => [o.id, objectTypes.get(o.type)?.name, nameOf(o, locale), repo.groupPath(o.groupId).reverse().map(g => nameOf(g, locale)).join(' / '), ...attrs.map(a => { const v = o.attrs[a], t = attributeTypes.get(a)!; return typeof v === 'number' && t.type !== 'duration' ? v : displayValue(a, v, locale) })] as Cell[])]
}

/** Interprets text typed by people for an attribute. Returns undefined when it does not fit. */
export function readValue(attr: string, c: Cell): AttrValue | undefined {
  const t = attributeTypes.get(attr)
  const s = String(c ?? '').trim()
  if (!t || !s) return undefined
  switch (t.type) {
    case 'number': case 'money': case 'percent': { const n = typeof c === 'number' ? c : Number(s.replace(/[%\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(n) ? n : undefined }
    case 'duration': return parseDuration(s)
    case 'bool': return /^(yes|true|1|x|ja|نعم)$/i.test(s)
    case 'enum': return t.values!.find(v => v.id === s || normalize(v.name) === normalize(s))?.id
    case 'date': { if (typeof c === 'number') return new Date(Math.round((c - 25569) * 86400000)).toISOString().slice(0, 10); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : undefined }
    default: return s
  }
}

export interface TableImport { created: number; updated: number; problems: string[] }

/** Creates or updates objects from a table. Rows match by ID, then by type and name. */
export function importObjectTable(d: Draft, rows: Cell[][], opts: { groupId: Id; defaultType?: string }, ctx: Ctx): TableImport {
  const r: TableImport = { created: 0, updated: 0, problems: [] }
  const head = (rows[0] ?? []).map(c => normalize(String(c ?? '')))
  const find = (...names: string[]) => head.findIndex(h => names.includes(h))
  const idCol = find('id'), typeCol = find('type', 'object type'), nameCol = find('name'), folderCol = find('folder', 'group')
  if (nameCol < 0) throw new Error('The first row needs a “Name” column')
  const attrCols = head.flatMap((h, i) => { const a = [...attributeTypes.values()].find(x => x.id !== 'name' && (normalize(x.name) === h || x.id.toLowerCase() === h)); return a ? [[i, a.id] as const] : [] })
  const typeByName = new Map([...objectTypes.values()].flatMap(t => [[normalize(t.name), t.id], [t.id.toLowerCase(), t.id], [t.api.toLowerCase(), t.id]] as [string, string][]))
  const folder = (path: string): Id => {
    let at = opts.groupId
    const parts = path.split(' / ').map(p => p.trim()).filter(Boolean)
    if (parts.length && normalize(parts[0]!) === normalize(nameOf(d.repo.as('group', at), ctx.locale))) parts.shift()
    for (const p of parts) at = d.repo.childGroups(at).find(g => normalize(nameOf(g, ctx.locale)) === normalize(p))?.id ?? createGroup(d, { parentId: at, name: p }, ctx)
    return at
  }
  rows.slice(1).forEach((row, n) => {
    const where = `Row ${n + 2}`
    const name = String(row[nameCol] ?? '').trim()
    if (!name) { if (row.some(c => c !== null && c !== undefined && c !== '')) r.problems.push(`${where}: no name`); return }
    const typed = typeCol >= 0 ? String(row[typeCol] ?? '').trim() : ''
    const type = typed ? typeByName.get(normalize(typed)) ?? typeByName.get(typed.toLowerCase()) : opts.defaultType
    const byId = idCol >= 0 ? d.repo.as('obj', String(row[idCol] ?? '').trim()) : undefined
    if (!type && !byId) { r.problems.push(typed ? `${where}: unknown object type “${typed}”` : `${where}: no object type`); return }
    let o = byId ?? d.repo.objsOfType(type!).find(x => normalize(nameOf(x, ctx.locale)) === normalize(name))
    const known = !!o
    o ??= d.repo.need('obj', createObject(d, { type: type!, name, groupId: folderCol >= 0 && row[folderCol] ? folder(String(row[folderCol])) : opts.groupId }, ctx))
    let changed = false
    if (byId && nameOf(o, ctx.locale) !== name) { setAttribute(d, { id: o.id, attr: 'name', value: name }, ctx); changed = true }
    for (const [i, attr] of attrCols) {
      const c = row[i]
      if (c === null || c === undefined || String(c).trim() === '') continue
      const v = readValue(attr, c)
      if (v === undefined) { r.problems.push(`${where}: “${String(c)}” does not fit ${attributeTypes.get(attr)!.name}`); continue }
      const cur = d.repo.need('obj', o.id).attrs[attr]
      if (attributeTypes.get(attr)!.localized ? textOf(cur, ctx.locale) === v : cur === v) continue
      setAttribute(d, { id: o.id, attr, value: v }, ctx); changed = true
    }
    if (!known) r.created++; else if (changed) r.updated++
  })
  return r
}
