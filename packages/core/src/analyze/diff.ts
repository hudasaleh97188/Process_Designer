import { attributeTypes, connectionType, modelType, objectTypes, symbolOf } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Attrs, CxoEntity, Id, OccEntity } from '../types.ts'
import { isLocalized, nameOf, normalize } from '../util.ts'
import { displayValue } from '../render/display.ts'

export type ChangeKind = 'added' | 'removed' | 'changed' | 'moved'
export interface AttrChange { attr: string; label: string; before: string; after: string }
export interface ModelChange { kind: ChangeKind; what: 'object' | 'connection' | 'graphic'; label: string; detail?: string; attrs?: AttrChange[]; before?: Id; after?: Id }
export interface ModelDiff { model: AttrChange[]; changes: ModelChange[]; /** Colouring per occurrence id, on either side. */ marks: Map<Id, ChangeKind> }

export function attrChanges(a: Attrs, b: Attrs, locale = 'en'): AttrChange[] {
  const out: AttrChange[] = []
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k], y = b[k]
    if (JSON.stringify(x) === JSON.stringify(y)) continue
    const label = attributeTypes.get(k)?.name ?? k
    if (isLocalized(x) || isLocalized(y)) {
      const p = isLocalized(x) ? x : {}, q = isLocalized(y) ? y : {}
      for (const l of new Set([...Object.keys(p), ...Object.keys(q)])) if (p[l] !== q[l]) out.push({ attr: k, label: l === locale ? label : `${label} (${l})`, before: p[l] ?? '', after: q[l] ?? '' })
    } else out.push({ attr: k, label, before: displayValue(k, x, locale), after: displayValue(k, y, locale) })
  }
  return out
}

export interface DiffSide { repo: Repo; modelId: Id }

/**
 * Compares two states of a model, or two models such as a master and its variant.
 * Occurrences match by identity, then by definition or master, then by type and name.
 */
export function compareModels(a: DiffSide, b: DiffSide, locale = 'en'): ModelDiff {
  const A = a.repo.occsIn(a.modelId), B = b.repo.occsIn(b.modelId)
  const pairs = new Map<Id, OccEntity>(), taken = new Set<Id>()
  const root = (r: Repo, o: OccEntity) => { const d = r.as('obj', o.defId); return d?.masterId ?? d?.id ?? '' }
  const label = (r: Repo, o: OccEntity) => { const d = r.as('obj', o.defId); return nameOf(d, locale) || symbolOf(o.symbol).name }
  const pass = (key: (r: Repo, o: OccEntity) => string) => {
    const pool = new Map<string, OccEntity[]>()
    for (const o of B) if (!taken.has(o.id)) { const k = key(b.repo, o); if (k) pool.set(k, [...(pool.get(k) ?? []), o]) }
    for (const o of A) {
      if (pairs.has(o.id)) continue
      const list = pool.get(key(a.repo, o))
      if (!list?.length) continue
      list.sort((p, q) => Math.hypot(p.x - o.x, p.y - o.y) - Math.hypot(q.x - o.x, q.y - o.y))
      const m = list.shift()!; pairs.set(o.id, m); taken.add(m.id)
    }
  }
  pass((_, o) => o.id); pass((r, o) => root(r, o)); pass((r, o) => { const d = r.as('obj', o.defId); const n = normalize(nameOf(d, locale)); return n ? `${d?.type}|${n}` : '' })

  const changes: ModelChange[] = [], marks = new Map<Id, ChangeKind>()
  for (const o of A) {
    const m = pairs.get(o.id)
    if (!m) { changes.push({ kind: 'removed', what: 'object', label: label(a.repo, o), detail: symbolOf(o.symbol).name, before: o.id }); marks.set(o.id, 'removed'); continue }
    const x = a.repo.as('obj', o.defId), y = b.repo.as('obj', m.defId)
    const attrs = x && y ? attrChanges(x.attrs, y.attrs, locale) : []
    if (o.symbol !== m.symbol) attrs.push({ attr: 'symbol', label: 'Symbol', before: symbolOf(o.symbol).name, after: symbolOf(m.symbol).name })
    const parent = (r: Repo, q: OccEntity) => { const p = r.as('occ', q.parentId); return p ? label(r, p) : '' }
    if (parent(a.repo, o) !== parent(b.repo, m)) attrs.push({ attr: 'lane', label: 'Lane', before: parent(a.repo, o), after: parent(b.repo, m) })
    if (attrs.length) { changes.push({ kind: 'changed', what: 'object', label: label(b.repo, m), attrs, before: o.id, after: m.id }); marks.set(o.id, 'changed'); marks.set(m.id, 'changed') }
    else if (Math.abs(o.x - m.x) > 1 || Math.abs(o.y - m.y) > 1 || o.w !== m.w || o.h !== m.h) { changes.push({ kind: 'moved', what: 'object', label: label(b.repo, m), before: o.id, after: m.id }); marks.set(o.id, 'moved'); marks.set(m.id, 'moved') }
  }
  for (const o of B) if (!taken.has(o.id)) { changes.push({ kind: 'added', what: 'object', label: label(b.repo, o), detail: symbolOf(o.symbol).name, after: o.id }); marks.set(o.id, 'added') }

  const key = (c: CxoEntity, src: Id, dst: Id, r: Repo) => `${src}|${dst}|${r.as('cxn', c.cxnId)?.type}`
  const rest = new Map<string, CxoEntity[]>()
  for (const c of b.repo.cxosIn(b.modelId)) { const k = key(c, c.srcOcc, c.dstOcc, b.repo); rest.set(k, [...(rest.get(k) ?? []), c]) }
  const text = (r: Repo, c: CxoEntity) => `${label(r, r.need('occ', c.srcOcc))} → ${label(r, r.need('occ', c.dstOcc))}`
  for (const c of a.repo.cxosIn(a.modelId)) {
    const s = pairs.get(c.srcOcc), t = pairs.get(c.dstOcc)
    const m = s && t ? rest.get(key(c, s.id, t.id, a.repo))?.shift() : undefined
    if (!m) { changes.push({ kind: 'removed', what: 'connection', label: text(a.repo, c), detail: connectionType(a.repo.as('cxn', c.cxnId)?.type ?? '').name, before: c.id }); marks.set(c.id, 'removed'); continue }
    const attrs = attrChanges(a.repo.as('cxn', c.cxnId)?.attrs ?? {}, b.repo.as('cxn', m.cxnId)?.attrs ?? {}, locale)
    if (attrs.length) { changes.push({ kind: 'changed', what: 'connection', label: text(b.repo, m), attrs, before: c.id, after: m.id }); marks.set(c.id, 'changed'); marks.set(m.id, 'changed') }
  }
  for (const list of rest.values()) for (const c of list) { changes.push({ kind: 'added', what: 'connection', label: text(b.repo, c), detail: connectionType(b.repo.as('cxn', c.cxnId)?.type ?? '').name, after: c.id }); marks.set(c.id, 'added') }

  const texts = (s: DiffSide) => new Map(s.repo.shapesIn(s.modelId).map(x => [x.id, x.text ?? x.shape]))
  const p = texts(a), q = texts(b)
  for (const [id, t] of p) if (!q.has(id)) changes.push({ kind: 'removed', what: 'graphic', label: t, before: id }); else if (q.get(id) !== t) changes.push({ kind: 'changed', what: 'graphic', label: q.get(id)!, before: id, after: id })
  for (const [id, t] of q) if (!p.has(id)) changes.push({ kind: 'added', what: 'graphic', label: t, after: id })
  const rank = { added: 0, removed: 1, changed: 2, moved: 3 }
  const ma = a.repo.need('model', a.modelId), mb = b.repo.need('model', b.modelId)
  return { model: attrChanges(ma.attrs, mb.attrs, locale), changes: changes.sort((x, y) => rank[x.kind] - rank[y.kind]), marks }
}

export interface RepoChange { kind: 'added' | 'removed' | 'changed'; what: 'folder' | 'model' | 'object' | 'relationship'; type: string; label: string; id: Id; detail: string[] }

/** Differences between two states of a database, by item. */
export function compareRepos(a: Repo, b: Repo, locale = 'en'): RepoChange[] {
  const out: RepoChange[] = []
  const describe = (r: Repo, id: Id): Pick<RepoChange, 'what' | 'type' | 'label'> | undefined => {
    const e = r.get(id)
    if (e?.kind === 'group') return { what: 'folder', type: 'Folder', label: nameOf(e, locale) }
    if (e?.kind === 'model') return { what: 'model', type: modelType(e.type).name, label: nameOf(e, locale) }
    if (e?.kind === 'obj' && e.type !== 'rule') return { what: 'object', type: objectTypes.get(e.type)?.name ?? e.type, label: nameOf(e, locale) }
    if (e?.kind === 'cxn') return { what: 'relationship', type: connectionType(e.type).name, label: `${nameOf(r.as('obj', e.src), locale) || '–'} → ${nameOf(r.as('obj', e.dst), locale) || '–'}` }
    return undefined
  }
  for (const e of a.all()) if (!b.has(e.id)) { const d = describe(a, e.id); if (d) out.push({ kind: 'removed', id: e.id, detail: [], ...d }) }
  const content = (r: Repo, id: Id) => JSON.stringify([...r.occsIn(id), ...r.cxosIn(id), ...r.shapesIn(id)].map(x => [x.id, x]).sort((p, q) => ((p[0] as string) < (q[0] as string) ? -1 : 1)))
  for (const e of b.all()) {
    const d = describe(b, e.id)
    if (!d) continue
    const o = a.get(e.id)
    if (!o) { out.push({ kind: 'added', id: e.id, detail: [], ...d }); continue }
    const detail = 'attrs' in e && 'attrs' in o ? attrChanges(o.attrs, e.attrs, locale).map(c => `${c.label}: ${c.before || '–'} → ${c.after || '–'}`) : []
    if (e.kind === 'model' && o.kind === 'model') { if (o.status !== e.status) detail.push(`Status: ${o.status} → ${e.status}`); if (content(a, e.id) !== content(b, e.id)) detail.push('Diagram changed') }
    if (e.kind !== 'cxn' && b.groupOf(e) !== a.groupOf(o) && e.kind !== 'group') detail.push('Moved to another folder')
    if (detail.length) out.push({ kind: 'changed', id: e.id, detail, ...d })
  }
  return out
}
