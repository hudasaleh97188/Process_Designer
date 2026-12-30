import { newId } from '../ids.ts'
import {
  attributeByApi, attributeTypes, connectionByApi, connectionType, defaultSymbol, isSymbolAllowed, modelByApi, modelType, objectByApi, objectTypes, relationsBetween, symbolByApi, symbolFor, symbolOf,
} from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Anchor, Attrs, AttrValue, CxnEntity, CxoEntity, Entity, GroupEntity, Id, ModelEntity, ObjEntity, OccEntity } from '../types.ts'
import { isLocalized, textOf } from '../util.ts'
import { escapeXml } from '../render/svg.ts'
import { childOf, childrenOf, el, parseXml, type XmlNode } from './xml.ts'

/** AML positions are tenths of a millimetre; two of them make one of our units. */
const SCALE = 2
const LOCALES: [string, number][] = [['en', 1033], ['de', 1031], ['ar', 1025], ['fr', 1036], ['es', 3082], ['it', 1040], ['pt', 1046], ['nl', 1043], ['pl', 1045], ['ru', 1049], ['zh', 2052], ['ja', 1041], ['tr', 1055]]
const localeOf = (id: string | undefined): string => {
  const n = Number(id)
  // The low ten bits hold the language; the rest is the region.
  return LOCALES.find(([, x]) => x === n)?.[0] ?? LOCALES.find(([, x]) => (x & 0x3ff) === (n & 0x3ff))?.[0] ?? 'en'
}

const toTime = (min: number): string => {
  const s = Math.round(min * 60), p = (v: number, n = 2) => String(v).padStart(n, '0')
  return `${p(Math.floor(s / 86400), 4)}:${p(Math.floor(s / 3600) % 24)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`
}
const fromTime = (t: string): number | undefined => {
  const m = /^(\d+):(\d+):(\d+):(\d+)$/.exec(t.trim())
  if (m) return Number(m[1]) * 1440 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 60
  const n = Number(t.replace(',', '.'))
  return t.trim() && Number.isFinite(n) ? n : undefined
}

const PORT: Record<Anchor, string> = { below: 'S', above: 'N', right: 'E', left: 'W', 'inside-top': 'UPPER_MIDDLE', 'inside-bottom': 'LOWER_MIDDLE' }
const ANCHOR: Record<string, Anchor> = { S: 'below', SE: 'below', SW: 'below', N: 'above', NE: 'above', NW: 'above', E: 'right', W: 'left', UPPER_MIDDLE: 'inside-top', LOWER_MIDDLE: 'inside-bottom' }

// ---- export ------------------------------------------------------------------------------------------------------

function attrDefs(attrs: Attrs): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(attrs)) {
    const t = attributeTypes.get(k)
    if (!t || k === 'sourceType') continue
    const plain = (x: AttrValue) => (t.type === 'duration' ? toTime(Number(x)) : String(x))
    const values = isLocalized(v) ? Object.entries(v) : [['en', plain(v)] as [string, string]]
    out.push(el('AttrDef', { 'AttrDef.Type': t.api }, values.map(([l, x]) => el('AttrValue', { LocaleId: LOCALES.find(q => q[0] === l)?.[1] ?? 1033 }, escapeXml(x))).join('')))
  }
  return out
}

/** Writes folders, definitions and models as AML, the XML interchange format of ARIS. */
export function exportAml(repo: Repo, opts: { modelIds?: Id[]; database?: string; now?: Date } = {}): string {
  const all = !opts.modelIds
  const models = all ? repo.ofKind('model') : opts.modelIds!.map(id => repo.need('model', id))
  const drawn = models.filter(m => m.type !== 'matrix')
  const objs = new Map<Id, ObjEntity>()
  if (all) for (const o of repo.ofKind('obj')) objs.set(o.id, o)
  else for (const m of models) for (const o of repo.occsIn(m.id)) { const d = repo.as('obj', o.defId); if (d) objs.set(d.id, d) }
  for (const [id, o] of objs) if (o.restricted) objs.delete(id)
  const inModels = new Set(models.map(m => m.id))
  const cxns = [...objs.keys()].flatMap(id => repo.cxnsFrom(id)).filter(c => objs.has(c.dst) && (all || repo.cxosOfCxn(c.id).some(x => inModels.has(x.modelId))))
  const cxnIds = new Set(cxns.map(c => c.id))
  const incoming = new Map<Id, Id[]>()
  for (const c of cxns) incoming.set(c.dst, [...(incoming.get(c.dst) ?? []), c.id])
  const linked = (id: Id) => repo.assignmentsOf(id).filter(a => drawn.some(m => m.id === a.modelId)).map(a => `Model.${a.modelId}`).join(' ') || undefined
  const nameOfType = (own: string, attrs: Attrs) => textOf(attrs.sourceType) || own

  const objDef = (o: ObjEntity) => el('ObjDef', {
    'ObjDef.ID': `ObjDef.${o.id}`, TypeNum: nameOfType(objectTypes.get(o.type)!.api, o.attrs), 'ToCxnDefs.IdRefs': incoming.get(o.id)?.map(id => `CxnDef.${id}`).join(' '), SymbolNum: symbolOf(o.symbol ?? defaultSymbol(o.type)).api, 'LinkedModels.IdRefs': linked(o.id),
  }, [el('GUID', {}, o.id), o.masterId && objs.has(o.masterId) ? el('MasterGUID', {}, o.masterId) : '', ...attrDefs(o.attrs),
    ...repo.cxnsFrom(o.id).filter(c => cxnIds.has(c.id)).map(c => el('CxnDef', { 'CxnDef.ID': `CxnDef.${c.id}`, 'CxnDef.Type': nameOfType(connectionType(c.type).api, c.attrs), 'ToObjDef.IdRef': `ObjDef.${c.dst}`, 'LinkedModels.IdRefs': linked(c.id) }, [el('GUID', {}, c.id), ...attrDefs(c.attrs)]))])

  const texts: { id: Id; text: string }[] = []
  const model = (m: ModelEntity) => {
    const occs = repo.occsIn(m.id).filter(o => objs.has(o.defId)), shown = new Set(occs.map(o => o.id))
    return el('Model', { 'Model.ID': `Model.${m.id}`, 'Model.Type': nameOfType(modelType(m.type).api, m.attrs), AttrHandling: 'BREAKATTR', CxnMode: 'ONLYVERTICAL', GridUse: 'YES', GridSize: 20 }, [
      el('GUID', {}, m.id), m.masterId ? el('MasterGUID', {}, m.masterId) : '', ...attrDefs(m.attrs),
      ...occs.map(o => el('ObjOcc', { 'ObjOcc.ID': `ObjOcc.${o.id}`, 'ObjDef.IdRef': `ObjDef.${o.defId}`, 'ToCxnOccs.IdRefs': repo.cxosTo(o.id).filter(c => shown.has(c.srcOcc)).map(c => `CxnOcc.${c.id}`).join(' ') || undefined, SymbolNum: symbolOf(o.symbol).api, Zorder: Math.max(0, Math.round(o.z)), Active: 'YES', Shadow: 'NO', Visible: 'YES' }, [
        el('Position', { 'Pos.X': Math.round(o.x * SCALE), 'Pos.Y': Math.round(o.y * SCALE) }), el('Size', { 'Size.dX': Math.round(o.w * SCALE), 'Size.dY': Math.round(o.h * SCALE) }),
        ...repo.cxosFrom(o.id).filter(c => shown.has(c.dstOcc)).map(c => el('CxnOcc', { 'CxnOcc.ID': `CxnOcc.${c.id}`, 'CxnDef.IdRef': `CxnDef.${c.cxnId}`, 'ToObjOcc.IdRef': `ObjOcc.${c.dstOcc}` }, (c.points ?? []).map(p => el('Position', { 'Pos.X': Math.round(p.x * SCALE), 'Pos.Y': Math.round(p.y * SCALE) })))),
        el('AttrOcc', { 'AttrOcc.ID': `AttrOcc.${o.id}`, AttrTypeNum: 'AT_NAME', Port: symbolOf(o.symbol).labelBelow ? 'S' : 'CENTER', OrderNum: 0, Alignment: 'CENTER', SymbolFlag: 'TEXT' }),
        ...(o.placements ?? []).map((p, i) => el('AttrOcc', { 'AttrOcc.ID': `AttrOcc.${o.id}.${i + 1}`, AttrTypeNum: attributeTypes.get(p.attr)?.api, Port: PORT[p.at], OrderNum: i + 1, Alignment: 'CENTER', SymbolFlag: p.withName ? 'WIDTH_ATTR_NAME' : 'TEXT' })),
      ])),
      ...repo.shapesIn(m.id).filter(s => s.text).map(s => { texts.push({ id: s.id, text: s.text! }); return el('FFTextOcc', { 'FFTextOcc.ID': `FFTextOcc.${s.id}`, 'FFTextDef.IdRef': `FFTextDef.${s.id}`, SymbolFlag: s.shape === 'note' ? 'POSTIT' : 'TEXT' }, [el('Position', { 'Pos.X': Math.round(s.x * SCALE), 'Pos.Y': Math.round(s.y * SCALE) }), el('Size', { 'Size.dX': Math.round(s.w * SCALE), 'Size.dY': Math.round(s.h * SCALE) })]) }),
    ])
  }
  // Only folders that lead to exported content.
  const needed = new Set<Id>()
  for (const e of [...drawn, ...objs.values()]) for (const g of repo.groupPath(e.groupId)) { if (needed.has(g.id)) break; needed.add(g.id) }
  if (all) for (const g of repo.ofKind('group')) needed.add(g.id)
  const group = (g: GroupEntity): string => el('Group', { 'Group.ID': `Group.${g.id}` }, [
    el('GUID', {}, g.id), ...attrDefs(g.attrs), ...repo.childGroups(g.id).filter(c => needed.has(c.id)).sort((a, b) => a.order - b.order).map(group),
    ...repo.objsIn(g.id).filter(o => objs.has(o.id)).map(objDef), ...drawn.filter(m => m.groupId === g.id).map(model),
  ])
  const roots = repo.childGroups(null).filter(g => needed.has(g.id))
  const tree = roots.length === 1 ? group(roots[0]!) : el('Group', { 'Group.ID': 'Group.Root' }, roots.map(group))
  const now = opts.now ?? new Date()
  const used = new Set<string>()
  for (const e of [...objs.values(), ...drawn, ...repo.ofKind('group')]) for (const v of Object.values(e.attrs)) if (isLocalized(v)) for (const l of Object.keys(v)) used.add(l)
  used.add('en')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE AML SYSTEM "ARIS-Export.dtd">\n${el('AML', {}, [
    el('Header-Info', { CreateTime: now.toISOString().slice(11, 19), CreateDate: now.toISOString().slice(0, 10), DatabaseName: opts.database ?? '', UserName: '', ArisExeVersion: '71' }),
    ...LOCALES.filter(([l]) => used.has(l)).map(([, id]) => el('Language', { LocaleId: id, Codepage: '65001' })),
    ...texts.map(t => el('FFTextDef', { 'FFTextDef.ID': `FFTextDef.${t.id}`, IsModelAttr: 'TEXT' }, [el('AttrDef', { 'AttrDef.Type': 'AT_NAME' }, el('AttrValue', { LocaleId: 1033 }, escapeXml(t.text)))])),
    tree,
  ])}\n`
}

// ---- import ------------------------------------------------------------------------------------------------------

const styled = (n: XmlNode): string => {
  if (n.local === 'PlainText') return n.attrs.TextValue ?? ''
  if (n.local === 'Paragraph') return '\n'
  return (n.local === 'AttrValue' || n.local === 'StyledElement' ? n.text.trim() : '') + n.children.map(styled).join('')
}

function readAttrs(n: XmlNode, unknown: Map<string, number>): Attrs {
  const out: Attrs = {}
  for (const a of childrenOf(n, 'AttrDef')) {
    const api = a.attrs['AttrDef.Type'] ?? ''
    const t = attributeByApi.get(api)
    if (!t) { unknown.set(api, (unknown.get(api) ?? 0) + 1); continue }
    const values = childrenOf(a, 'AttrValue').map(v => [localeOf(v.attrs.LocaleId), styled(v).trim()] as const).filter(([, v]) => v)
    if (!values.length) continue
    if (t.localized) { out[t.id] = Object.fromEntries(values); continue }
    const v = values[0]![1]
    if (t.type === 'duration') { const m = fromTime(v); if (m !== undefined) out[t.id] = m }
    else if (t.type === 'number' || t.type === 'money' || t.type === 'percent') { const x = Number(v.replace(',', '.')); if (Number.isFinite(x)) out[t.id] = x }
    else if (t.type === 'bool') out[t.id] = /^(true|1|yes)$/i.test(v)
    else out[t.id] = v
  }
  return out
}

export interface ImportedContent { entities: Entity[]; warnings: string[]; /** Positions are missing, so the models need an automatic layout. */ needsLayout: boolean }

/** Reads an AML file into entities. Nothing is written; pass the result to `mergeEntities`. */
export function importAml(xml: string): ImportedContent {
  const doc = parseXml(xml)
  if (doc.local !== 'AML') throw new Error('This is not an AML file')
  const entities: Entity[] = []
  const unknown = new Map<string, number>()
  const notes = new Map<string, number>()
  const note = (s: string) => notes.set(s, (notes.get(s) ?? 0) + 1)
  const guid = (n: XmlNode): Id => { const g = childOf(n, 'GUID')?.text.trim().toLowerCase().replace(/^\{|\}$/g, ''); return g && /^[0-9a-f-]{36}$/.test(g) && !used.has(g) ? (used.add(g), g) : newId() }
  const used = new Set<string>()
  const ids = new Map<string, Id>()
  const masters: [ObjEntity | ModelEntity, string][] = []
  const links: [Id, string][] = []
  const objs = new Map<Id, ObjEntity>(), cxns = new Map<string, CxnEntity>()
  const pending: { node: XmlNode; src: ObjEntity }[] = [], models: { node: XmlNode; m: ModelEntity }[] = []
  let order = 0

  const freeText = new Map<string, string>()
  for (const t of childrenOf(doc, 'FFTextDef')) freeText.set(t.attrs['FFTextDef.ID'] ?? '', childrenOf(t, 'AttrDef').flatMap(a => childrenOf(a, 'AttrValue')).map(v => styled(v).trim())[0] ?? '')

  const group = (n: XmlNode, parentId: Id | null) => {
    const g: GroupEntity = { kind: 'group', id: guid(n), parentId, attrs: readAttrs(n, unknown), order: order++ }
    if (!g.attrs.name) g.attrs.name = { en: parentId ? 'Folder' : 'Imported' }
    entities.push(g)
    for (const c of n.children) {
      if (c.local === 'Group') group(c, g.id)
      else if (c.local === 'ObjDef') {
        const api = c.attrs.TypeNum ?? ''
        const type = objectByApi.get(api) ?? objectTypes.get('generic')!
        const o: ObjEntity = { kind: 'obj', id: guid(c), type: type.id, groupId: g.id, attrs: readAttrs(c, unknown) }
        if (type.id === 'generic' && api !== 'OT_GENERIC') { o.attrs.sourceType = api; note(`Object type ${api} has no equivalent and was imported as “Other object”`) }
        const sym = symbolByApi.get(c.attrs.SymbolNum ?? '')
        if (sym && sym.type === o.type && sym.id !== defaultSymbol(o.type)) o.symbol = sym.id
        entities.push(o); objs.set(o.id, o); ids.set(c.attrs['ObjDef.ID'] ?? '', o.id)
        const master = childOf(c, 'MasterGUID')?.text.trim().toLowerCase()
        if (master) masters.push([o, master])
        for (const l of (c.attrs['LinkedModels.IdRefs'] ?? '').split(/\s+/).filter(Boolean)) links.push([o.id, l])
        pending.push({ node: c, src: o })
      } else if (c.local === 'Model') {
        const api = c.attrs['Model.Type'] ?? ''
        const type = modelByApi.get(api)
        const m: ModelEntity = { kind: 'model', id: guid(c), type: type?.id ?? 'general', groupId: g.id, attrs: readAttrs(c, unknown), status: 'draft', createdAt: Date.now() }
        if (!type) { m.attrs.sourceType = api; note(`Model type ${api} has no equivalent and was imported as a general diagram`) } else if (type.api !== api) m.attrs.sourceType = api
        if (!m.attrs.name) m.attrs.name = { en: 'Untitled' }
        entities.push(m); ids.set(c.attrs['Model.ID'] ?? '', m.id); models.push({ node: c, m })
        const master = childOf(c, 'MasterGUID')?.text.trim().toLowerCase()
        if (master) masters.push([m, master])
      }
    }
  }
  const root = childOf(doc, 'Group')
  if (!root) throw new Error('The file contains no groups')
  group(root, null)

  for (const { node, src } of pending) for (const c of childrenOf(node, 'CxnDef')) {
    const dst = objs.get(ids.get(c.attrs['ToObjDef.IdRef'] ?? '') ?? '')
    if (!dst) continue
    // The type is written either alone or as From.Connection.To.
    const api = (c.attrs['CxnDef.Type'] ?? '').split('.').find(p => p.startsWith('CT_')) ?? ''
    const known = connectionByApi.get(api)
    const options = relationsBetween(src.type, dst.type)
    // The same name can stand for several relationships here; the object types decide.
    const type = known && (options.some(o => o.id === known.id) || !options.length) ? known : options.find(o => o.api.replace(/_\d+$/, '') === api.replace(/_\d+$/, '')) ?? options[0] ?? connectionType('related')
    const e: CxnEntity = { kind: 'cxn', id: guid(c), type: type.id, src: src.id, dst: dst.id, attrs: readAttrs(c, unknown) }
    if (type.api !== api) { e.attrs.sourceType = api; note(`Connection type ${api} was imported as “${type.name}”`) }
    entities.push(e); cxns.set(c.attrs['CxnDef.ID'] ?? '', e)
    for (const l of (c.attrs['LinkedModels.IdRefs'] ?? '').split(/\s+/).filter(Boolean)) links.push([e.id, l])
  }

  const drawn = new Set<Id>()
  for (const { node, m } of models) {
    const occs = new Map<string, OccEntity>(), size = (n: XmlNode | undefined, a: string, d: number) => { const v = Number(n?.attrs[a]); return Number.isFinite(v) && n?.attrs[a] !== undefined ? v / SCALE : d }
    const unusable = new Set<string>()
    for (const o of childrenOf(node, 'ObjOcc')) {
      const def = objs.get(ids.get(o.attrs['ObjDef.IdRef'] ?? '') ?? '')
      if (!def) continue
      const wanted = symbolByApi.get(o.attrs.SymbolNum ?? '')
      let symbol = wanted && wanted.type === def.type ? wanted.id : def.symbol ?? defaultSymbol(def.type)
      if (!isSymbolAllowed(m.type, symbol)) symbol = symbolFor(m.type, def.type) ?? symbol
      if (!isSymbolAllowed(m.type, symbol)) unusable.add(symbol)
      const s = symbolOf(symbol), pos = childOf(o, 'Position'), sz = childOf(o, 'Size')
      const e: OccEntity = { kind: 'occ', id: newId(), modelId: m.id, defId: def.id, symbol, x: size(pos, 'Pos.X', 0), y: size(pos, 'Pos.Y', 0), w: Math.max(8, size(sz, 'Size.dX', s.w)), h: Math.max(8, size(sz, 'Size.dY', s.h)), z: s.container ? 0 : Number(o.attrs.Zorder) || 1 }
      const placements = childrenOf(o, 'AttrOcc').filter(a => a.attrs.AttrTypeNum !== 'AT_NAME').flatMap(a => { const t = attributeByApi.get(a.attrs.AttrTypeNum ?? ''), at = ANCHOR[a.attrs.Port ?? '']; return t && at ? [{ attr: t.id, at, ...(a.attrs.SymbolFlag === 'WIDTH_ATTR_NAME' ? { withName: true } : {}) }] : [] })
      if (placements.length) e.placements = placements
      entities.push(e); occs.set(o.attrs['ObjOcc.ID'] ?? '', e)
    }
    for (const o of childrenOf(node, 'ObjOcc')) for (const c of childrenOf(o, 'CxnOcc')) {
      const s = occs.get(o.attrs['ObjOcc.ID'] ?? ''), t = occs.get(c.attrs['ToObjOcc.IdRef'] ?? ''), def = cxns.get(c.attrs['CxnDef.IdRef'] ?? '')
      if (!s || !t || !def) continue
      const e: CxoEntity = { kind: 'cxo', id: newId(), modelId: m.id, cxnId: def.id, srcOcc: s.id, dstOcc: t.id }
      let pts = childrenOf(c, 'Position').map(p => ({ x: size(p, 'Pos.X', 0), y: size(p, 'Pos.Y', 0) }))
      // Some exports include the end points on the symbols; only real bends are kept.
      const on = (p: { x: number; y: number }, q: OccEntity) => p.x >= q.x - 2 && p.x <= q.x + q.w + 2 && p.y >= q.y - 2 && p.y <= q.y + q.h + 2
      pts = pts.filter((p, i) => !((i === 0 && on(p, s)) || (i === pts.length - 1 && on(p, t))))
      if (pts.length) e.points = pts
      entities.push(e); drawn.add(def.id)
    }
    if (childrenOf(node, 'Lane').length) note('Row and column borders are not taken over; assign lanes again where they matter')
    if (unusable.size) { note(`“${textOf(m.attrs.name)}” uses symbols its model type does not allow here and was opened as a general diagram`); m.attrs.sourceType = modelType(m.type).api; m.type = 'general' }
    for (const t of childrenOf(node, 'FFTextOcc')) {
      const text = freeText.get(t.attrs['FFTextDef.IdRef'] ?? '')
      if (text) entities.push({ kind: 'shape', id: newId(), modelId: m.id, shape: /POSTIT/.test(t.attrs.SymbolFlag ?? '') ? 'note' : 'text', x: size(childOf(t, 'Position'), 'Pos.X', 0), y: size(childOf(t, 'Position'), 'Pos.Y', 0), w: Math.max(40, size(childOf(t, 'Size'), 'Size.dX', 160)), h: Math.max(20, size(childOf(t, 'Size'), 'Size.dY', 30)), z: 1, text })
    }
    if (childrenOf(node, 'GfxObj').length || childrenOf(node, 'OLEOcc').length) note('Graphics and embedded files inside models are not taken over')
  }
  // Relationships that are not drawn anywhere were recorded in the repository; keep them.
  for (const c of cxns.values()) if (!drawn.has(c.id)) c.origin = 'stated'
  for (const [owner, ref] of links) { const m = ids.get(ref); if (m) entities.push({ kind: 'assign', id: newId(), ownerId: owner, modelId: m }) }
  const byId = new Set(entities.map(e => e.id))
  for (const [e, master] of masters) if (byId.has(master) && master !== e.id) e.masterId = master
  if (unknown.size) note(`Attributes without an equivalent were skipped: ${[...unknown].slice(0, 12).map(([k, n]) => `${k} (${n})`).join(', ')}${unknown.size > 12 ? ` and ${unknown.size - 12} more` : ''}`)
  return { entities, needsLayout: false, warnings: [...notes].map(([t, n]) => (n > 1 && !t.startsWith('Attributes') ? `${t} (${n} times)` : t)) }
}
