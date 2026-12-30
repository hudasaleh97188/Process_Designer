import type { Draft } from '../commands/draft.ts'
import { createModel, placeObject, type Ctx } from '../commands/edit.ts'
import { newId } from '../ids.ts'
import { isConnectionAllowed, modelType, symbolFor, symbolOf } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Id } from '../types.ts'

export interface GenerateOptions {
  type: string; name: string; groupId: Id
  /** Objects to start from. */
  objIds: Id[]
  /** How many relationships to follow from there. */
  depth: number
  /** Relationship types to follow and draw; empty means all that the model type allows. */
  connections?: string[]
}

/** Objects a generated model would contain. */
export function generationScope(repo: Repo, o: Pick<GenerateOptions, 'type' | 'objIds' | 'depth' | 'connections'>): Set<Id> {
  const ok = (cxn: string, a: string, b: string) => (!o.connections?.length || o.connections.includes(cxn)) && isConnectionAllowed(o.type, repo.as('obj', a)?.type ?? '', cxn, repo.as('obj', b)?.type ?? '')
  const fits = (id: Id) => { const d = repo.as('obj', id); const s = d && !d.restricted && symbolFor(o.type, d.type, d.symbol); return !!s && !symbolOf(s).container }
  const all = new Set(o.objIds.filter(fits))
  // An allocation diagram shows what surrounds a function, not its neighbours in the process.
  const star = o.type === 'fad'
  let edge = [...all]
  for (let i = 0; i < (star ? 1 : o.depth) && all.size < 2000; i++) {
    const next: Id[] = []
    for (const id of edge) for (const c of [...repo.cxnsFrom(id), ...repo.cxnsTo(id)]) {
      const other = c.src === id ? c.dst : c.src
      if (all.has(other) || !ok(c.type, c.src, c.dst) || !fits(other) || (star && repo.as('obj', other)?.type === 'function')) continue
      all.add(other); next.push(other)
    }
    edge = next
  }
  return all
}

/**
 * Draws a model from what the repository already knows. Creates no definitions.
 * Backbone objects appear once; satellites appear next to each object they serve, which keeps the picture readable.
 */
export function generateModel(d: Draft, o: GenerateOptions, ctx: Ctx): Id {
  const mt = modelType(o.type)
  const ids = generationScope(d.repo, o)
  const modelId = createModel(d, { type: o.type, name: o.name, groupId: o.groupId }, ctx)
  const structural = (id: Id) => !mt.structural.length || mt.structural.includes(d.repo.need('obj', id).type)
  const backbone = [...ids].filter(structural)
  const occ = new Map<Id, Id>()
  let n = 0
  const place = (id: Id): Id => { const def = d.repo.need('obj', id); const i = n++; return placeObject(d, { modelId, symbol: symbolFor(o.type, def.type, def.symbol)!, defId: id, x: 200 + (i % 8) * 200, y: 100 + Math.floor(i / 8) * 120 }, ctx) }
  for (const id of backbone) occ.set(id, place(id))
  const draw = (cxnId: Id, srcOcc: Id, dstOcc: Id) => d.add({ kind: 'cxo', id: newId(), modelId, cxnId, srcOcc, dstOcc })
  const wanted = (c: { type: string; src: Id; dst: Id }) => ids.has(c.src) && ids.has(c.dst) && c.src !== c.dst && (!o.connections?.length || o.connections.includes(c.type)) && isConnectionAllowed(o.type, d.repo.need('obj', c.src).type, c.type, d.repo.need('obj', c.dst).type)
  const cxns = [...new Set([...ids].flatMap(id => d.repo.cxnsFrom(id)))].filter(wanted)
  const sat = new Map<string, Id>()
  const loose: typeof cxns = []
  for (const c of cxns) {
    const s = occ.get(c.src), t = occ.get(c.dst)
    if (s && t) draw(c.id, s, t)
    else if (s || t) { const main = (s ?? t)!, other = s ? c.dst : c.src, key = `${main}|${other}`; const x = sat.get(key) ?? place(other); sat.set(key, x); draw(c.id, s ? main : x, s ? x : main) }
    else if (o.type !== 'fad') loose.push(c)
  }
  // Relationships between two satellites use an existing pair where there is one.
  for (const c of loose) {
    const s = [...sat].find(([k]) => k.endsWith(c.src))?.[1], t = [...sat].find(([k]) => k.endsWith(c.dst))?.[1]
    if (s && t) draw(c.id, s, t); else if (s || t) { const x = place(s ? c.dst : c.src); sat.set(`|${s ? c.dst : c.src}`, x); draw(c.id, s ?? x, s ? x : t!) } else { const a = place(c.src), b = place(c.dst); sat.set(`|${c.src}`, a); sat.set(`|${c.dst}`, b); draw(c.id, a, b) }
  }
  const shown = new Set([...occ.keys(), ...[...sat.keys()].map(k => k.split('|')[1]!)])
  for (const id of ids) if (!shown.has(id)) place(id)
  return modelId
}
