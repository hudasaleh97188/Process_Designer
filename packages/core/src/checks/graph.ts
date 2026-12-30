import { connectionType, modelType, symbolOf } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { CxnEntity, CxoEntity, Id, ModelEntity, ObjEntity, OccEntity } from '../types.ts'
import { nameOf } from '../util.ts'

export interface Node { occ: OccEntity; def: ObjEntity; out: Edge[]; in: Edge[] }
export interface Edge { cxo: CxoEntity; cxn: CxnEntity; from: Node; to: Node }

/** Control flow and relationships of one model, prepared for rules, simulation and transformation. */
export class ModelGraph {
  readonly repo: Repo
  readonly model: ModelEntity
  readonly nodes = new Map<Id, Node>()
  readonly edges: Edge[] = []
  readonly locale: string

  constructor(repo: Repo, modelId: Id, locale = 'en') {
    this.repo = repo; this.locale = locale
    this.model = repo.need('model', modelId)
    for (const occ of repo.occsIn(modelId)) { const def = repo.as('obj', occ.defId); if (def) this.nodes.set(occ.id, { occ, def, out: [], in: [] }) }
    for (const cxo of repo.cxosIn(modelId)) {
      const cxn = repo.as('cxn', cxo.cxnId), from = this.nodes.get(cxo.srcOcc), to = this.nodes.get(cxo.dstOcc)
      if (!cxn || !from || !to) continue
      const e: Edge = { cxo, cxn, from, to }
      this.edges.push(e); from.out.push(e); to.in.push(e)
    }
  }
  get family() { return modelType(this.model.type).family }
  name(n: Node): string { return nameOf(n.def, this.locale) || `Unnamed ${symbolOf(n.occ.symbol).name.toLowerCase()}` }
  /** Outgoing and incoming control flow. Message flow and associations are not control flow. */
  flowOut(n: Node): Edge[] { return n.out.filter(e => connectionType(e.cxn.type).tag === 'flow') }
  flowIn(n: Node): Edge[] { return n.in.filter(e => connectionType(e.cxn.type).tag === 'flow') }
  ofType(...types: string[]): Node[] { return [...this.nodes.values()].filter(n => types.includes(n.def.type)) }
  /** Process steps: everything control flow can pass through, without containers. */
  flowNodes(): Node[] { return this.ofType('event', 'function', 'rule').filter(n => !symbolOf(n.occ.symbol).container) }
  isBoundary(n: Node): boolean { const p = this.repo.as('occ', n.occ.parentId); return !!p && !symbolOf(p.symbol).container }
  /** Pool, lane or box chain around a node, innermost first. */
  containersOf(n: Node): Node[] {
    const out: Node[] = []
    for (let q = this.nodes.get(n.occ.parentId ?? ''), i = 0; q && i < 20; q = this.nodes.get(q.occ.parentId ?? ''), i++) out.push(q)
    return out
  }
}
