import { setParent } from '../commands/containers.ts'
import { Draft } from '../commands/draft.ts'
import { assignModel, connect, createGroup, createModel, placeObject, setAttribute, setRelationship, type Ctx } from '../commands/edit.ts'
import { attributeTypes, symbolOf } from '../method/index.ts'
import { applyLayout, computeLayout } from '../layout/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Attrs, Id, ModelStatus } from '../types.ts'

export interface ModelSpec {
  type: string; name: string; group: string
  /** key → [symbol, name, container key?] */
  nodes: Record<string, [string, string, string?]>
  /** Chains such as `a > b > c`, with an optional type: `a >executes> b`, and an optional label: `a >[70]> b` for a probability. */
  links?: string[]
  status?: ModelStatus; attrs?: Attrs
}

/** Builds example content. Objects with the same type and name become one definition, as they would in a real repository. */
export class Builder {
  readonly repo: Repo
  readonly ctx: Ctx
  private groups = new Map<string, Id>()
  private defs = new Map<string, Id>()
  readonly models = new Map<string, Id>()
  private texts: Record<string, Record<string, string>>
  constructor(repo: Repo, ctx: Ctx, texts: Record<string, Record<string, string>>) { this.repo = repo; this.ctx = ctx; this.texts = texts }

  private commit<T>(fn: (d: Draft) => T): T {
    const d = new Draft(this.repo)
    const r = fn(d)
    this.repo.apply(d.rollback(), { strict: true, silent: true })
    return r
  }
  private translate(d: Draft, id: Id, name: string): void {
    for (const [locale, t] of Object.entries(this.texts[name] ?? {})) d.set(id, ['attrs', 'name', locale], t)
  }

  group(path: string): Id {
    const known = this.groups.get(path)
    if (known) return known
    const i = path.lastIndexOf('/')
    const parent = i < 0 ? null : this.group(path.slice(0, i))
    const name = path.slice(i + 1)
    const id = this.commit(d => { const g = createGroup(d, { parentId: parent, name }, this.ctx); this.translate(d, g, name); return g })
    this.groups.set(path, id)
    return id
  }

  /** Definition by symbol and name; created in the library folder for its kind when new. */
  def(symbol: string, name: string): Id {
    const type = symbolOf(symbol).type
    const key = `${type}|${name}`
    const known = this.defs.get(key)
    if (known) return known
    const id = this.commit(d => {
      const g = this.libraryFor(type)
      const o = d.add({ kind: 'obj', id: crypto.randomUUID(), type, groupId: g, attrs: { name: { en: name } }, ...(symbolOf(symbol).container ? {} : { symbol }) })
      this.translate(d, o.id, name)
      return o.id
    })
    this.defs.set(key, id)
    return id
  }
  private libraryFor(type: string): Id { return this.group(`Main group/${LIBRARY[type] ?? 'Library/Other'}`) }

  async model(key: string, s: ModelSpec): Promise<Id> {
    const groupId = this.group(s.group)
    const nodes = Object.entries(s.nodes).map(([k, [symbol, name, parent]]) => {
      const own = symbolOf(symbol).type === 'rule' || symbolOf(symbol).type === 'annotation'
      return { k, symbol, name, parent, defId: own ? undefined : this.def(symbol, name) }
    })
    const id = this.commit(d => {
      const m = createModel(d, { type: s.type, name: s.name, groupId, ...(s.attrs ? { attrs: s.attrs } : {}) }, this.ctx)
      this.translate(d, m, s.name)
      if (s.status) d.set(m, 'status', s.status)
      const occs = new Map<string, Id>()
      let n = 0
      const inside = new Map<string, number>()
      for (const q of nodes) {
        const box = q.parent ? d.repo.need('occ', occs.get(q.parent)!) : undefined
        const sym = symbolOf(q.symbol)
        let x = 200 + (n % 8) * 220, y = 100 + Math.floor(n / 8) * 130
        if (box) { const i = inside.get(q.parent!) ?? 0; inside.set(q.parent!, i + 1); x = box.x + 60 + sym.w / 2 + i * 6; y = box.y + 50 + sym.h / 2 + i * 3 }
        else if (sym.container) { x = 600 + (sym.container === 'column' ? n * 300 : 0); y = 2000 + (sym.container === 'row' ? n * 300 : 0) }
        n++
        const occ = placeObject(d, { modelId: m, symbol: q.symbol, x, y, ...(q.defId ? { defId: q.defId } : { name: q.name }) }, this.ctx)
        if (box) setParent(d, occ, box.id)
        if (!q.defId && q.name) this.translate(d, d.repo.need('occ', occ).defId, q.name)
        occs.set(q.k, occ)
      }
      for (const chain of s.links ?? []) {
        const parts = chain.split(/\s*>(?:([\w[][^>]*)>)?\s*/)
        for (let i = 0; i + 2 < parts.length; i += 2) {
          const a = occs.get(parts[i]!.trim()), b = occs.get(parts[i + 2]!.trim())
          if (!a || !b) throw new Error(`Unknown node in “${chain}” of ${s.name}`)
          const how = parts[i + 1]
          const label = how?.startsWith('[') ? how.slice(1, -1) : undefined
          const c = connect(d, { modelId: m, srcOcc: a, dstOcc: b, ...(how && !label ? { type: how } : {}) })
          if (label) { const [p, cond] = label.split(','); const cxn = d.repo.need('cxo', c).cxnId; if (p) d.set(cxn, 'attrs.probability', Number(p)); if (cond) d.set(cxn, 'attrs.condition', cond.trim()) }
        }
      }
      return m
    })
    const layout = await computeLayout(this.repo, id)
    this.commit(d => applyLayout(d, layout))
    this.models.set(key, id)
    return id
  }

  attrs(symbol: string, name: string, values: Attrs): void {
    const id = this.def(symbol, name)
    this.commit(d => { for (const [k, v] of Object.entries(values)) { if (!attributeTypes.has(k)) throw new Error(k); setAttribute(d, { id, attr: k, value: v }, this.ctx) } })
  }
  assign(symbol: string, name: string, model: string): void {
    this.commit(d => { assignModel(d, { ownerId: this.def(symbol, name), modelId: this.models.get(model)! }) })
  }
  relate(a: [string, string], type: string, b: [string, string]): void {
    this.commit(d => setRelationship(d, { src: this.def(...a), dst: this.def(...b), type, on: true }))
  }
  edit(fn: (d: Draft) => void): void { this.commit(fn) }
}

const LIBRARY: Record<string, string> = {
  function: 'Library/Activities and events', event: 'Library/Activities and events', rule: 'Library/Activities and events',
  orgUnit: 'Library/Organisation', role: 'Library/Organisation', position: 'Library/Organisation', person: 'Library/Organisation', group: 'Library/Organisation', location: 'Library/Organisation', pool: 'Library/Organisation',
  application: 'Library/Applications', module: 'Library/Applications', hardware: 'Library/Applications', domain: 'Library/Applications', itFunction: 'Library/Applications',
  infoCarrier: 'Library/Information', cluster: 'Library/Information', entity: 'Library/Information', term: 'Library/Information', erRelationship: 'Library/Information', erAttribute: 'Library/Information', knowledge: 'Library/Information',
  risk: 'Library/Risks and controls', control: 'Library/Risks and controls', policy: 'Library/Risks and controls', regulation: 'Library/Risks and controls', businessRule: 'Library/Risks and controls',
  objective: 'Library/Strategy', kpi: 'Library/Strategy', initiative: 'Library/Strategy', successFactor: 'Library/Strategy', perspective: 'Library/Strategy', capability: 'Library/Strategy',
  product: 'Library/Products and customers', stage: 'Library/Products and customers', touchpoint: 'Library/Products and customers', channel: 'Library/Products and customers',
}
