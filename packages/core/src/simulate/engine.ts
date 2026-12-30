import { ModelGraph, type Edge, type Node } from '../checks/graph.ts'
import { isEndSymbol, ORG_TYPES, ruleKind, symbolOf } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { Id } from '../types.ts'
import { nameOf } from '../util.ts'

export interface SimulationOptions {
  /** Cases started per working day. */
  casesPerDay: number
  days: number
  hoursPerDay: number
  /** Same seed, same result. */
  seed: number
  /** People available per role, overriding the number stored on the object. */
  staff?: Record<Id, number>
  /** Overrides of average processing time in minutes, per function definition. */
  times?: Record<Id, number>
}
export interface StepResult { occId: Id; name: string; runs: number; /** Minutes of work per run. */ work: number; /** Working minutes spent waiting for a free person, per run. */ queue: number; delay: number; cost: number }
export interface ResourceResult { id: Id; name: string; capacity: number; /** 0 to 1. */ utilisation: number; busyHours: number; avgQueue: number; assumed: boolean }
export interface SimulationResult {
  started: number; completed: number; stuck: number; inProgress: number
  cycle: { avg: number; median: number; p90: number; min: number; max: number }
  /** Work content per completed case, in minutes. */
  workPerCase: number; costPerCase: number
  perDay: number
  steps: StepResult[]; resources: ResourceResult[]; edges: Map<Id, number>
  histogram: { from: number; to: number; count: number }[]
  /** What the simulation had to assume, and structural problems it ran into. */
  notes: string[]
}

const DAY = 1440, OPEN = 8 * 60

/** Repeatable random numbers (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** ISO 8601 duration such as PT4H or P2D, in minutes. */
export function isoMinutes(s: string): number | undefined {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s.trim())
  if (!m || s.trim() === 'P') return undefined
  const n = m.slice(1).map(x => Number(x ?? 0))
  return n[0]! * 7 * DAY + n[1]! * DAY + n[2]! * 60 + n[3]! + n[4]! / 60
}

class Heap<T> {
  private a: { t: number; n: number; v: T }[] = []
  private n = 0
  get size() { return this.a.length }
  push(t: number, v: T) { const a = this.a; a.push({ t, n: this.n++, v }); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (less(a[p]!, a[i]!)) break; [a[p], a[i]] = [a[i]!, a[p]!]; i = p } }
  pop() { const a = this.a, top = a[0]!, last = a.pop()!; if (a.length) { a[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && less(a[c + 1]!, a[c]!)) c++; if (less(a[i]!, a[c]!)) break; [a[c], a[i]] = [a[i]!, a[c]!]; i = c } } return top }
}
const less = (x: { t: number; n: number }, y: { t: number; n: number }) => x.t < y.t || (x.t === y.t && x.n < y.n)

interface Case { id: number; start: number; end: number; active: Map<Node, number>; arrived: Map<Node, Set<Edge>>; steps: number; tokens: number; work: number; cost: number; dead: boolean }
interface Pool { id: Id; name: string; capacity: number; free: number; rate: number; busy: number; queue: { c: Case; n: Node; since: number }[]; queueArea: number; lastChange: number; assumed: boolean }
type Event = { k: 'arrive' } | { k: 'enter'; c: Case; n: Node; via?: Edge } | { k: 'ready'; c: Case; n: Node } | { k: 'done'; c: Case; n: Node; pool?: Pool }

/**
 * Discrete-event simulation of an EPC or BPMN model.
 * People work during opening hours and pause overnight. Fixed waiting times and automated steps run around the clock.
 */
export function simulate(repo: Repo, modelId: Id, o: SimulationOptions, locale = 'en'): SimulationResult {
  const g = new ModelGraph(repo, modelId, locale)
  if (g.family !== 'epc' && g.family !== 'bpmn') throw new Error('Only EPC and BPMN models can be simulated')
  const nodes = g.flowNodes()
  const starts = nodes.filter(n => !g.flowIn(n).length && g.flowOut(n).length && !g.isBoundary(n))
  if (!starts.length) throw new Error('The model has no start from which the process could run')
  const rnd = random(o.seed), notes = new Set<string>()
  const close = OPEN + Math.min(24 * 60 - OPEN, Math.max(1, o.hoursPerDay) * 60)
  const open = (t: number) => { const d = Math.floor(t / DAY) * DAY, m = t - d; return m < OPEN ? d + OPEN : m >= close ? d + DAY + OPEN : t }
  /** End of `work` minutes begun at `t`, pausing outside opening hours. */
  const addWork = (t: number, work: number) => { t = open(t); for (;;) { const left = Math.floor(t / DAY) * DAY + close - t; if (work <= left + 1e-9) return t + work; work -= left; t = open(t + left + 1e-9) } }
  /** Working minutes between two moments. */
  const workBetween = (a: number, b: number) => { const at = (t: number) => { const d = Math.floor(t / DAY), m = t - d * DAY; return d * (close - OPEN) + Math.min(Math.max(m - OPEN, 0), close - OPEN) }; return at(b) - at(a) }
  const horizon = o.days * DAY

  const pools = new Map<Id, Pool>()
  const poolOf = new Map<Node, Pool | undefined>()
  for (const n of nodes) {
    if (n.def.type !== 'function') continue
    const automatic = n.occ.symbol === 'systemFunction' || n.occ.symbol === 'bpmnServiceTask' || n.occ.symbol === 'bpmnScriptTask' || n.def.attrs.automation === 'fully-automated' || n.occ.symbol === 'processInterface' || n.occ.symbol === 'bpmnCallActivity'
    if (automatic) { poolOf.set(n, undefined); continue }
    // Prefer who is shown at this step; otherwise anyone the repository names.
    const isOrg = (id: Id) => (ORG_TYPES as readonly string[]).includes(repo.as('obj', id)?.type ?? '')
    const lane = g.containersOf(n).find(c => isOrg(c.def.id))
    const id = lane?.def.id ?? n.in.find(e => e.cxn.type === 'executes' && isOrg(e.from.def.id))?.from.def.id ?? repo.cxnsTo(n.def.id).find(c => c.type === 'executes' && isOrg(c.src))?.src
    if (!id) { notes.add(`Nobody carries out “${g.name(n)}”, so it never waits for a person`); poolOf.set(n, undefined); continue }
    let p = pools.get(id)
    if (!p) {
      const def = repo.need('obj', id), given = o.staff?.[id] ?? (def.attrs.headcount as number | undefined)
      const capacity = Math.max(1, Math.round(given ?? 1))
      if (given === undefined) notes.add(`“${nameOf(def, locale)}” has no number of employees; one person was assumed`)
      p = { id, name: nameOf(def, locale), capacity, free: capacity, rate: Number(def.attrs.costRate ?? 0), busy: 0, queue: [], queueArea: 0, lastChange: 0, assumed: given === undefined }
      pools.set(id, p)
    }
    poolOf.set(n, p)
  }

  const stats = new Map<Node, { runs: number; work: number; queue: number; delay: number; cost: number }>(nodes.map(n => [n, { runs: 0, work: 0, queue: 0, delay: 0, cost: 0 }]))
  const edges = new Map<Id, number>()
  const reach = new Map<Node, Set<Node>>()
  /** Steps reachable from `a`, for OR joins that must know whether more tokens can still arrive. */
  const reachable = (a: Node): Set<Node> => { let s = reach.get(a); if (!s) { s = new Set(); const q = [a]; while (q.length) for (const e of g.flowOut(q.pop()!)) if (!s.has(e.to)) { s.add(e.to); q.push(e.to) } reach.set(a, s) } return s }

  const heap = new Heap<Event>()
  const cases: Case[] = []
  const duration = (n: Node): number => {
    const a = n.def.attrs, avg = o.times?.[n.def.id] ?? (a.timeAvg as number | undefined)
    if (avg === undefined) { if (n.occ.symbol !== 'processInterface') notes.add(`“${g.name(n)}” has no processing time; zero was assumed`); return 0 }
    const lo = Math.min(avg, Number(a.timeMin ?? avg * 0.5)), hi = Math.max(avg, Number(a.timeMax ?? avg * 1.5))
    if (hi === lo) return avg
    // Triangular distribution whose mean is the stored average.
    const mode = Math.min(hi, Math.max(lo, 3 * avg - lo - hi)), u = rnd(), f = (mode - lo) / (hi - lo)
    return u < f ? lo + Math.sqrt(u * (hi - lo) * (mode - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - mode))
  }
  const share = (e: Edge): number | undefined => (e.cxn.attrs.probability ?? (e.to.def.type === 'event' ? e.to.def.attrs.probability : undefined)) as number | undefined
  const weights = new Map<Node, number[]>()
  const branchWeights = (n: Node, out: Edge[]): number[] => {
    let w = weights.get(n)
    if (!w) {
      const p = out.map(share), given = p.reduce<number>((t, x) => t + (x ?? 0), 0), open2 = p.filter(x => x === undefined).length
      if (open2 && open2 === p.length) notes.add(`The branches after ${nameOf(n.def, locale) ? `“${nameOf(n.def, locale)}”` : 'a rule'} have no probabilities; equal shares were assumed`)
      const rest = open2 ? (given < 100 ? (100 - given) / open2 : 0) : 0
      w = p.map(x => x ?? (given === 0 ? 100 / p.length : rest))
      if (w.every(x => x === 0)) w = w.map(() => 1)
      weights.set(n, w)
    }
    return w
  }
  const pick = (w: number[]) => { let r = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) { r -= w[i]!; if (r < 0) return i } return w.length - 1 }

  let now = 0
  const send = (c: Case, e: Edge) => { edges.set(e.cxo.id, (edges.get(e.cxo.id) ?? 0) + 1); c.tokens++; c.active.set(e.to, (c.active.get(e.to) ?? 0) + 1); heap.push(now, { k: 'enter', c, n: e.to, via: e }) }
  const leave = (c: Case, n: Node, chosen: Edge[]) => {
    // A token sits on `n` until its successors are under way.
    for (const e of chosen) send(c, e)
    release(c, n)
  }
  const release = (c: Case, n: Node, count = 1) => {
    c.tokens -= count
    const left = (c.active.get(n) ?? 0) - count
    if (left > 0) c.active.set(n, left); else c.active.delete(n)
    settle(c)
  }
  /** Fires OR joins that nothing can reach any more, and closes finished cases. */
  const settle = (c: Case) => {
    if (c.dead) return
    for (const [n, arrived] of c.arrived) {
      if (ruleKind(n.occ.symbol) !== 'or' || !arrived.size) continue
      const more = [...c.active].some(([m, k]) => (m === n ? k > arrived.size : k > 0 && reachable(m).has(n)))
      if (!more) { const k = arrived.size; c.arrived.delete(n); fire(c, n, k) }
    }
    if (c.tokens === 0) finish(c)
    else if ([...c.active].every(([n, k]) => (c.arrived.get(n)?.size ?? 0) >= k)) { c.dead = true; stuck++; notes.add(`Some cases got stuck at the ${ruleKind([...c.active.keys()][0]!.occ.symbol).toUpperCase()} join because one of its paths was never taken`) }
  }
  const finish = (c: Case) => { c.dead = true; c.end = now; done.push(c) }
  const fire = (c: Case, n: Node, consumed: number) => {
    const out = g.flowOut(n)
    stats.get(n)!.runs++
    if (!out.length) return release(c, n, consumed)
    const kind = ruleKind(n.occ.symbol)
    let chosen = out
    if (n.def.type === 'rule' && out.length > 1 && kind !== 'and') {
      const w = branchWeights(n, out)
      if (kind === 'xor') chosen = [out[pick(w)]!]
      else { chosen = out.filter((_, i) => rnd() * 100 < w[i]!); if (!chosen.length) chosen = [out[pick(w)]!] }
    }
    for (const e of chosen) send(c, e)
    release(c, n, consumed)
  }
  let stuck = 0
  const done: Case[] = []

  const enqueue = (p: Pool, c: Case, n: Node) => { tick(p); p.queue.push({ c, n, since: now }); serve(p) }
  const tick = (p: Pool) => { p.queueArea += p.queue.length * workBetween(p.lastChange, now); p.lastChange = now }
  const serve = (p: Pool) => {
    while (p.free > 0 && p.queue.length) {
      tick(p)
      const q = p.queue.shift()!
      if (q.c.dead) continue
      const work = duration(q.n), begin = open(now), end = addWork(begin, work), s = stats.get(q.n)!
      p.free--; p.busy += Math.min(work, workBetween(begin, Math.min(end, horizon)))
      const cost = (work / 60) * p.rate + Number(q.n.def.attrs.cost ?? 0)
      s.runs++; s.work += work; s.queue += workBetween(q.since, begin); s.cost += cost
      q.c.work += work; q.c.cost += cost
      heap.push(end, { k: 'done', c: q.c, n: q.n, pool: p })
    }
  }
  const enter = (c: Case, n: Node, via?: Edge) => {
    if (c.dead) return
    if (++c.steps > 5000) { c.dead = true; stuck++; notes.add('Some cases ran in an endless loop and were stopped'); return }
    if (n.def.type === 'rule') {
      const ins = g.flowIn(n), kind = ruleKind(n.occ.symbol)
      if (ins.length > 1 && kind !== 'xor' && via) {
        const a = c.arrived.get(n) ?? new Set<Edge>()
        a.add(via); c.arrived.set(n, a)
        if (kind === 'and') { if (a.size === ins.length) { c.arrived.delete(n); fire(c, n, a.size) } else settle(c) } else settle(c)
        return
      }
      return fire(c, n, 1)
    }
    if (n.def.type === 'event') {
      if (n.occ.symbol === 'bpmnEndTerminate') { stats.get(n)!.runs++; c.tokens = 0; return finish(c) }
      const t = n.occ.symbol === 'bpmnCatchTimer' && typeof n.def.attrs.timer === 'string' ? isoMinutes(n.def.attrs.timer) : undefined
      if (t) { stats.get(n)!.delay += t; heap.push(now + t, { k: 'done', c, n }); return }
      return fire(c, n, 1)
    }
    const wait = Number(n.def.attrs.waitAvg ?? 0)
    if (wait > 0) { stats.get(n)!.delay += wait; heap.push(now + wait * (0.75 + rnd() * 0.5), { k: 'ready', c, n }) } else ready(c, n)
  }
  const ready = (c: Case, n: Node) => {
    if (c.dead) return
    const p = poolOf.get(n)
    if (p) return enqueue(p, c, n)
    const work = duration(n), s = stats.get(n)!, cost = Number(n.def.attrs.cost ?? 0)
    s.runs++; s.work += work; s.cost += cost; c.work += work; c.cost += cost
    heap.push(now + work, { k: 'done', c, n })
  }
  /** Boundary events whose probability strikes divert the case. */
  const complete = (c: Case, n: Node) => {
    if (c.dead) return
    if (n.def.type === 'event') return fire(c, n, 1)
    const out = g.flowOut(n)
    const caught = [...repo.childOccs(n.occ.id)].map(q => g.nodes.get(q.id)).find(b => b && g.flowOut(b).length && rnd() * 100 < Number(b.def.attrs.probability ?? 0))
    if (caught) { stats.get(caught)!.runs++; return leave(c, n, g.flowOut(caught)) }
    leave(c, n, out)
  }

  if (starts.length > 1 && g.family === 'epc') notes.add(`The process has ${starts.length} starts; each case begins at one of them`)
  const startWeights = starts.map(s => Number(s.def.attrs.probability ?? s.def.attrs.frequency ?? 1))
  // Arrivals are spread at random over the opening hours.
  const rate = o.casesPerDay / (close - OPEN)
  const nextArrival = (t: number) => addWork(t, -Math.log(1 - rnd()) / rate)
  if (rate > 0) heap.push(nextArrival(0), { k: 'arrive' })
  let events = 0
  while (heap.size) {
    const { t, v } = heap.pop()
    if (t > horizon) break
    if (++events > 5_000_000) { notes.add('The run was stopped early because it became too large'); break }
    now = t
    if (v.k === 'arrive') {
      const c: Case = { id: cases.length, start: now, end: 0, active: new Map(), arrived: new Map(), steps: 0, tokens: 1, work: 0, cost: 0, dead: false }
      cases.push(c)
      const s = starts[starts.length > 1 ? pick(startWeights) : 0]!
      c.active.set(s, 1); enter(c, s)
      heap.push(nextArrival(now), { k: 'arrive' })
    } else if (v.k === 'enter') enter(v.c, v.n, v.via)
    else if (v.k === 'ready') ready(v.c, v.n)
    else { if (v.pool) v.pool.free++; complete(v.c, v.n); if (v.pool) serve(v.pool) }
  }
  now = horizon

  const cycles = done.map(c => c.end - c.start).sort((a, b) => a - b)
  const q = (p: number) => cycles[Math.min(cycles.length - 1, Math.floor(p * cycles.length))] ?? 0
  const avg = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0)
  const max = cycles[cycles.length - 1] ?? 0, step = nice(max / 12), bins = Math.max(1, Math.floor(max / step) + 1)
  const histogram = Array.from({ length: bins }, (_, i) => ({ from: i * step, to: (i + 1) * step, count: 0 }))
  for (const c of cycles) histogram[Math.min(bins - 1, Math.floor(c / step))]!.count++
  const minutes = o.days * (close - OPEN)
  return {
    started: cases.length, completed: done.length, stuck, inProgress: cases.length - done.length - stuck,
    cycle: { avg: avg(cycles), median: q(0.5), p90: q(0.9), min: cycles[0] ?? 0, max },
    workPerCase: avg(done.map(c => c.work)), costPerCase: avg(done.map(c => c.cost)), perDay: done.length / o.days,
    steps: nodes.filter(n => n.def.type === 'function' && !symbolOf(n.occ.symbol).container).map(n => { const s = stats.get(n)!, r = s.runs || 1; return { occId: n.occ.id, name: g.name(n), runs: s.runs, work: s.work / r, queue: s.queue / r, delay: s.delay / r, cost: s.cost / r } }),
    resources: [...pools.values()].map(p => { tick(p); return { id: p.id, name: p.name, capacity: p.capacity, utilisation: Math.min(1, p.busy / (p.capacity * minutes)), busyHours: p.busy / 60, avgQueue: p.queueArea / minutes, assumed: p.assumed } }).sort((a, b) => b.utilisation - a.utilisation),
    edges, histogram, notes: [...notes],
  }
}
/** Rounds a bin width to a value people can read. */
function nice(v: number): number { for (const s of [1, 2, 5, 10, 15, 30, 60, 120, 240, 480, 720, 1440, 2880, 7200, 14400, 43200]) if (v <= s) return s; return Math.ceil(v / 43200) * 43200 }
export const isEnd = isEndSymbol
