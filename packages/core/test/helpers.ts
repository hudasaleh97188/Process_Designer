import { Repo } from '../src/repo/repo.ts'
import { compose, type Draft } from '../src/commands/draft.ts'
import { appendObject, connect, createGroup, createModel, placeObject, type Ctx } from '../src/commands/edit.ts'
import type { Id } from '../src/types.ts'

export const ctx: Ctx = { locale: 'en', user: 'Tester', now: 1_700_000_000_000 }

/** Applies a draft for real and checks that undo restores the exact previous state. */
export function run<T>(repo: Repo, fn: (d: Draft) => T): T {
  const before = snapshot(repo)
  const { ops, result } = compose(repo, fn)
  if (snapshot(repo) !== before) throw new Error('compose must not change the repository')
  const inverse = repo.apply(ops, { strict: true })
  const after = snapshot(repo)
  repo.apply(inverse, { strict: true })
  if (snapshot(repo) !== before) throw new Error('undo does not restore the previous state')
  repo.apply(ops, { strict: true })
  if (snapshot(repo) !== after) throw new Error('redo does not restore the state')
  return result
}
/** Order-independent image of all entities. */
export const snapshot = (repo: Repo): string => JSON.stringify([...repo.all()].map(sortKeys).sort((a, b) => ((a as { id: string }).id < (b as { id: string }).id ? -1 : 1)))
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys) : typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sortKeys(x)])) : v

export function setup(type = 'epc'): { repo: Repo; root: Id; model: Id } {
  const repo = new Repo()
  const root = run(repo, d => createGroup(d, { parentId: null, name: 'Main group' }, ctx))
  const model = run(repo, d => createModel(d, { type, name: 'Model', groupId: root }, ctx))
  return { repo, root, model }
}
export const place = (repo: Repo, modelId: Id, symbol: string, name: string, x = 0, y = 0, extra: object = {}): Id =>
  run(repo, d => placeObject(d, { modelId, symbol, name, x, y, ...extra }, ctx))
export const link = (repo: Repo, modelId: Id, a: Id, b: Id, type?: string): Id =>
  run(repo, d => connect(d, { modelId, srcOcc: a, dstOcc: b, ...(type ? { type } : {}) }))
export const append = (repo: Repo, from: Id, symbol: string, name = ''): Id =>
  run(repo, d => appendObject(d, { fromOcc: from, symbol, name }, ctx)).occId
export const defOf = (repo: Repo, occ: Id): Id => repo.need('occ', occ).defId

/** event → check → XOR → (approve | reject) → XOR → end, with a role and a system. */
export function sampleEpc() {
  const s = setup('epc')
  const { repo, model } = s
  const start = place(repo, model, 'event', 'Request received', 400, 50)
  const check = append(repo, start, 'function', 'Check request')
  const split = append(repo, check, 'ruleXor')
  const ok = append(repo, split, 'event', 'Request valid')
  const bad = append(repo, split, 'event', 'Request invalid')
  const approve = append(repo, ok, 'function', 'Approve request')
  const reject = append(repo, bad, 'function', 'Reject request')
  const join = append(repo, approve, 'ruleXor')
  link(repo, model, reject, join)
  const end = append(repo, join, 'event', 'Request closed')
  const clerk = append(repo, check, 'role', 'Clerk')
  const erp = append(repo, check, 'application', 'ERP')
  return { ...s, start, check, split, ok, bad, approve, reject, join, end, clerk, erp }
}
