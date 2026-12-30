import type { Entity, Op } from '../types.ts'
import { KINDS } from '../types.ts'

export class InvalidData extends Error {}
type Check = (v: unknown, path: string) => void
const fail = (path: string, what: string): never => { throw new InvalidData(`${path}: ${what}`) }

const text = (max: number): Check => (v, p) => { if (typeof v !== 'string') fail(p, 'expected text'); else if (v.length > max) fail(p, 'text is too long') }
const num: Check = (v, p) => { if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e15) fail(p, 'expected a number') }
const coord: Check = (v, p) => { if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e7) fail(p, 'position out of range') }
const bool: Check = (v, p) => { if (typeof v !== 'boolean') fail(p, 'expected yes or no') }
const id: Check = (v, p) => { if (typeof v !== 'string' || !/^[\w.:-]{1,80}$/.test(v)) fail(p, 'invalid identifier') }
const one = (...values: unknown[]): Check => (v, p) => { if (!values.includes(v)) fail(p, 'unknown value') }
const list = (item: Check, max: number): Check => (v, p) => { if (!Array.isArray(v)) return fail(p, 'expected a list'); if (v.length > max) fail(p, 'too many entries'); v.forEach((x, i) => item(x, `${p}[${i}]`)) }
const nullable = (c: Check): Check => (v, p) => { if (v !== null) c(v, p) }
const shape = (req: Record<string, Check>, opt: Record<string, Check> = {}): Check => (v, p) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(p, 'expected an object')
  for (const k of Object.keys(req)) if (!Object.hasOwn(v, k)) fail(`${p}.${k}`, 'is missing')
  for (const [k, x] of Object.entries(v)) { const c = Object.hasOwn(req, k) ? req[k] : Object.hasOwn(opt, k) ? opt[k] : undefined; if (c) c(x, `${p}.${k}`); else fail(`${p}.${k}`, 'is not known') }
}
const attrs: Check = (v, p) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(p, 'expected attributes')
  for (const [k, x] of Object.entries(v)) {
    if (!/^[A-Za-z][\w.-]{0,63}$/.test(k)) fail(p, 'invalid attribute name')
    if (typeof x === 'boolean') continue
    if (typeof x === 'number') num(x, `${p}.${k}`)
    else if (typeof x === 'string') text(200_000)(x, `${p}.${k}`)
    else if (typeof x === 'object' && x !== null && !Array.isArray(x)) for (const [l, t] of Object.entries(x)) { if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(l)) fail(`${p}.${k}`, 'invalid language'); text(200_000)(t, `${p}.${k}.${l}`) }
    else fail(`${p}.${k}`, 'unsupported value')
  }
}
const color = text(64), type = text(64)
const style: Check = shape({}, { fill: color, stroke: color, strokeWidth: num, dash: one('solid', 'dash', 'dot'), color, fontSize: num, bold: bool, italic: bool, align: one('left', 'center', 'right') })
const lock: Check = shape({ userId: id, name: text(200), at: num })
const side = one('N', 'E', 'S', 'W')
const size: Check = (v, p) => { coord(v, p); if ((v as number) < 0) fail(p, 'must not be negative') }
const image: Check = (v, p) => { if (typeof v !== 'string' || v.length > 4_000_000 || !/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]*$/.test(v)) fail(p, 'unsupported picture') }
/** Free-form configuration: any JSON up to a size. */
const json = (max: number): Check => (v, p) => { if (JSON.stringify(v ?? null).length > max) fail(p, 'is too large') }

const specs: Record<Entity['kind'], Check> = {
  group: shape({ id, kind: one('group'), parentId: nullable(id), attrs, order: num }, { lock }),
  model: shape({ id, kind: one('model'), type, groupId: id, attrs, status: one('draft', 'review', 'approved', 'published', 'retired'), createdAt: num },
    { masterId: id, template: id, matrix: shape({ rowType: type, colType: type, cxnType: type, rows: list(id, 5000), cols: list(id, 5000) }), lock, createdBy: text(200) }),
  obj: shape({ id, kind: one('obj'), type, groupId: id, attrs }, { symbol: type, masterId: id, lock }),
  cxn: shape({ id, kind: one('cxn'), type, src: id, dst: id, attrs }, { origin: one('container', 'stated') }),
  occ: shape({ id, kind: one('occ'), modelId: id, defId: id, symbol: type, x: coord, y: coord, w: size, h: size, z: num },
    { parentId: id, style, placements: list(shape({ attr: type, at: one('below', 'above', 'right', 'left', 'inside-top', 'inside-bottom') }, { withName: bool }), 40), hideAssignment: bool, textAngle: one(0, 90, 270) }),
  cxo: shape({ id, kind: one('cxo'), modelId: id, cxnId: id, srcOcc: id, dstOcc: id }, { points: list(shape({ x: coord, y: coord }), 200), srcSide: side, dstSide: side, style, showType: bool, flow: one('default', 'conditional') }),
  shape: shape({ id, kind: one('shape'), modelId: id, shape: one('text', 'note', 'rect', 'ellipse', 'image'), x: coord, y: coord, w: size, h: size, z: num }, { text: text(20_000), src: image, style }),
  assign: shape({ id, kind: one('assign'), ownerId: id, modelId: id }),
  comment: shape({ id, kind: one('comment'), targetId: id, type: one('comment', 'proposal'), status: one('open', 'accepted', 'rejected', 'done'), text: text(20_000), authorId: id, author: text(200), at: num }, { modelId: id, replyTo: id, assignee: text(200) }),
  config: shape({ id, kind: one('config'), type: one('template', 'filter', 'profile', 'rule', 'query', 'fragment', 'settings'), name: text(300), data: json(3_000_000) }, { ownerId: id }),
}

/** Checks data that comes from outside before it enters the repository. */
export function validateEntity(e: unknown): asserts e is Entity {
  const kind = (e as { kind?: unknown } | null)?.kind
  if (!KINDS.includes(kind as Entity['kind'])) fail('item', 'unknown kind')
  specs[kind as Entity['kind']](e, kind as string)
}
export function validateOps(ops: unknown, max = 500_000): asserts ops is Op[] {
  if (!Array.isArray(ops)) return fail('operations', 'expected a list')
  if (ops.length > max) fail('operations', 'too many at once')
  for (const o of ops as Partial<Op>[]) {
    if (o?.t === 'add') validateEntity((o as { e: unknown }).e)
    else if (o?.t === 'del') id((o as { id: unknown }).id, 'id')
    else if (o?.t === 'set') {
      const s = o as { id: unknown; p: unknown }
      id(s.id, 'id'); list(text(100), 4)(s.p, 'path')
      if (!(s.p as string[]).length || ['id', 'kind', 'modelId', 'authorId', 'at', 'createdAt', 'createdBy'].includes((s.p as string[])[0]!)) fail('path', 'cannot be changed')
      if ((s.p as string[]).some(k => k === '__proto__' || k === 'constructor' || k === 'prototype')) fail('path', 'invalid')
    } else fail('operations', 'unknown operation')
  }
}
