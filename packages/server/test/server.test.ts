import { afterEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { compose, connect, createGroup, createModel, createObject, nameOf, placeObject, Repo, setAttribute, type Draft, type Entity, type Op } from '@pd/core'
import { buildApp, type Config } from '../src/app.ts'

type App = Awaited<ReturnType<typeof buildApp>>
const stop: (() => unknown)[] = []
afterEach(async () => { for (const s of stop.splice(0).reverse()) await s() })
const ctx = { locale: 'en', user: 'T' }
const PW = 'correct horse battery'

class Client {
  app: App; cookie = ''; headers: Record<string, string> = {}
  constructor(app: App) { this.app = app }
  async call(method: string, url: string, payload?: unknown): Promise<{ status: number; body: any; headers: Record<string, unknown> }> {
    const r = await this.app.inject({ method: method as 'GET', url, headers: { host: 'localhost', ...(this.cookie ? { cookie: this.cookie } : {}), ...this.headers }, ...(payload !== undefined ? { payload: payload as object } : {}) })
    const c = r.headers['set-cookie']
    if (typeof c === 'string') this.cookie = c.split(';')[0]!
    let body: unknown = r.body
    try { body = r.json() } catch { /* Not JSON. */ }
    return { status: r.statusCode, body, headers: r.headers }
  }
  get(url: string) { return this.call('GET', url) }
  post(url: string, payload: unknown = {}) { return this.call('POST', url, payload) }
  async ok(method: string, url: string, payload?: unknown) { const r = await this.call(method, url, payload); if (r.status !== 200) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(r.body)}`); return r.body }
}
async function start(config: Partial<Config> = {}, sample = false) {
  const app = await buildApp({ file: ':memory:', ...config })
  stop.push(() => app.close())
  const admin = new Client(app)
  await admin.ok('POST', '/api/setup', { login: 'admin', name: 'Ada Admin', password: PW, sample })
  return { app, admin }
}
async function join_(app: App, admin: Client, login: string, role = 'designer') {
  const u = await admin.ok('POST', '/api/users', { login, name: login[0]!.toUpperCase() + login.slice(1), role, password: PW })
  const c = new Client(app)
  await c.ok('POST', '/api/login', { login, password: PW })
  return Object.assign(c, { id: u.id as string })
}
/** A connected editor with a local copy, like the browser. */
class Editor {
  ws: WebSocket; repo = new Repo(); messages: any[] = []; seq = 0; private waiting: (() => void)[] = []
  constructor(ws: WebSocket) {
    this.ws = ws
    ws.on('message', d => { const m = JSON.parse(String(d)); this.messages.push(m); if (m.t === 'snapshot') { this.repo.load(m.entities); this.seq = m.seq } else if (m.t === 'tx') { this.repo.apply(m.ops); this.seq = m.seq } for (const w of this.waiting.splice(0)) w() })
  }
  async until<T>(f: () => T | undefined | false): Promise<T> { for (let i = 0; i < 200; i++) { const r = f(); if (r) return r; await new Promise<void>(ok => { const t = setTimeout(ok, 50); this.waiting.push(() => { clearTimeout(t); ok() }) }) } throw new Error('timed out') }
  async send(ops: Op[], label = 'Edit') { const id = randomUUID(); this.ws.send(JSON.stringify({ t: 'tx', tx: { id, label, ops } })); return this.until(() => this.messages.find(m => ['tx', 'reject', 'ack'].includes(m.t) && m.id === id)) }
  async edit<T>(fn: (d: Draft) => T, label?: string): Promise<T> { const { ops, result } = compose(this.repo, fn); const r = await this.send(ops, label); if (r.t === 'reject') throw new Error(r.error); return result }
}
async function editor(app: App, c: Client, db: string, opts: { since?: number; origin?: string } = {}): Promise<Editor> {
  if (!app.server.listening) await app.listen({ port: 0, host: '127.0.0.1' })
  const { port } = app.server.address() as { port: number }
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/databases/${db}/live${opts.since !== undefined ? `?since=${opts.since}` : ''}`, { headers: { cookie: c.cookie, origin: opts.origin ?? `http://127.0.0.1:${port}` } })
  const e = new Editor(ws)
  stop.push(() => ws.terminate())
  await new Promise<void>((ok, no) => { ws.once('open', () => ok()); ws.once('error', no) })
  await e.until(() => e.messages.some(m => m.t === 'snapshot' || m.t === 'resumed'))
  return e
}
const newDb = async (admin: Client, extra: object = {}) => (await admin.ok('POST', '/api/databases', { name: 'Test', ...extra })).id as string
const rootOf = (r: Repo) => r.childGroups(null)[0]!.id
const canonical = (r: Repo) => JSON.stringify([...r.all()].map(e => Object.fromEntries(Object.entries(e).sort(([a], [b]) => (a < b ? -1 : 1)))).sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1)))

describe('accounts', () => {
  it('sets up the first administrator exactly once', async () => {
    const { app, admin } = await start()
    expect((await admin.get('/api/state')).body).toMatchObject({ setup: false, user: { login: 'admin', role: 'admin' } })
    expect((await new Client(app).post('/api/setup', { login: 'x', name: 'X', password: PW })).status).toBe(409)
  })
  it('asks for the setup code when reachable from outside', async () => {
    const app = await buildApp({ file: ':memory:', setupCode: '12345678' }); stop.push(() => app.close())
    const c = new Client(app)
    expect((await c.get('/api/state')).body).toMatchObject({ setup: true, code: true })
    expect((await c.post('/api/setup', { login: 'a', name: 'A', password: PW })).status).toBe(403)
    expect((await c.post('/api/setup', { login: 'a', name: 'A', password: PW, code: '12345678', sample: false })).status).toBe(200)
  })
  it('refuses wrong passwords, slows down guessing and sets a protected cookie', async () => {
    const { app } = await start()
    const c = new Client(app)
    const first = await c.post('/api/login', { login: 'admin', password: PW })
    expect(first.headers['set-cookie']).toMatch(/HttpOnly; SameSite=Strict/)
    for (let i = 0; i < 5; i++) expect((await c.post('/api/login', { login: 'admin', password: 'wrong' })).status).toBe(401)
    expect((await c.post('/api/login', { login: 'admin', password: PW })).status).toBe(429)
    expect((await c.post('/api/login', { login: 'nobody', password: 'wrong' })).body.error).toBe('User name or password is wrong')
  })
  it('protects every address, checks the origin and hides administration from others', async () => {
    const { app, admin } = await start()
    const guest = new Client(app)
    for (const u of ['/api/databases', '/api/users', '/api/people', '/api/backup', '/api/commands']) expect((await guest.get(u)).status, u).toBe(401)
    admin.headers.origin = 'https://evil.example'
    expect((await admin.post('/api/databases', { name: 'x' })).status).toBe(403)
    delete admin.headers.origin
    const d = await join_(app, admin, 'dora')
    for (const u of ['/api/users', '/api/teams', '/api/backup']) expect((await d.get(u)).status, u).toBe(403)
    expect((await d.post('/api/databases', { name: 'x' })).status).toBe(403)
    expect((await d.call('PATCH', `/api/users/${d.id}`, { role: 'admin' })).status).toBe(403)
  })
  it('ends sessions on logout, password change and deactivation; keeps one administrator', async () => {
    const { app, admin } = await start()
    const d = await join_(app, admin, 'dora')
    const old = d.cookie
    await d.ok('POST', '/api/me/password', { current: PW, password: 'another long one' })
    const stale = new Client(app); stale.cookie = old
    expect((await stale.get('/api/databases')).status).toBe(401)
    expect((await d.get('/api/databases')).status).toBe(200)
    await admin.ok('PATCH', `/api/users/${d.id}`, { active: false })
    expect((await d.get('/api/databases')).status).toBe(401)
    const me = (await admin.get('/api/state')).body.user.id
    expect((await admin.call('PATCH', `/api/users/${me}`, { role: 'viewer' })).status).toBe(400)
    expect((await admin.get('/api/users')).body.find((u: any) => u.id === me).role).toBe('admin')
    const c = admin.cookie; await admin.post('/api/logout'); admin.cookie = c
    expect((await admin.get('/api/databases')).status).toBe(401)
  })
  it('offers access tokens, read-only unless asked otherwise', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin)
    const ro = await admin.ok('POST', '/api/me/tokens', { name: 'Report' }), rw = await admin.ok('POST', '/api/me/tokens', { name: 'Sync', readOnly: false })
    const c = new Client(app); c.headers.authorization = `Bearer ${ro.token}`
    expect((await c.get('/api/databases')).status).toBe(200)
    expect((await c.post(`/api/databases/${db}/commands`, { command: 'createGroup', args: {} })).status).toBe(403)
    c.headers.authorization = `Bearer ${rw.token}`
    expect((await c.post(`/api/databases/${db}/versions`, { name: 'v' })).status).toBe(200)
    expect(JSON.stringify((await admin.get('/api/me/tokens')).body)).not.toContain(rw.token)
    await admin.call('DELETE', `/api/me/tokens/${rw.id}`)
    expect((await c.get('/api/databases')).status).toBe(401)
  })
})

describe('working together', () => {
  it('keeps two editors and the server in the same state', async () => {
    const { app, admin } = await start({}, true)
    const db = (await admin.ok('GET', '/api/databases'))[0].id
    const bob = await join_(app, admin, 'bob')
    const a = await editor(app, admin, db), b = await editor(app, bob, db)
    expect(canonical(a.repo)).toBe(canonical(b.repo))
    const root = rootOf(a.repo)
    const m = await a.edit(d => createModel(d, { groupId: root, type: 'epc', name: 'Together' }, ctx))
    await b.until(() => b.repo.has(m))
    await Promise.all([a, b].map((e, i) => e.edit(d => { let last = ''; for (let k = 0; k < 10; k++) { const o = placeObject(d, { modelId: m, symbol: k % 2 ? 'function' : 'event', name: `S${i}-${k}`, x: 200 + i * 400, y: 100 + k * 100 }, ctx); if (last) connect(d, { modelId: m, srcOcc: last, dstOcc: o }); last = o } })))
    await a.until(() => a.seq === b.seq && a.repo.occsIn(m).length === 20)
    expect(canonical(a.repo)).toBe(canonical(b.repo))
    expect(a.repo.need('model', m).createdBy).toBe('T')
  })
  it('completes deletions that race with new content', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin)
    const a = await editor(app, admin, db), b = await editor(app, admin, db)
    const root = rootOf(a.repo)
    const [m, o] = await a.edit(d => [createModel(d, { groupId: root, type: 'epc', name: 'M' }, ctx), createObject(d, { groupId: root, type: 'function', name: 'F' }, ctx)])
    await b.until(() => b.repo.has(o))
    // A deletes the object while B, who does not know yet, places it.
    const del = a.edit(d => d.del(o))
    const put = b.edit(d => placeObject(d, { modelId: m, symbol: 'function', defId: o, x: 100, y: 100 }, ctx))
    const [x, y] = await Promise.allSettled([del, put])
    expect(x.status).toBe('fulfilled')
    if (y.status === 'rejected') expect(String(y.reason)).toMatch(/deleted by someone else/)
    await new Promise(r => setTimeout(r, 50))
    const server = new Repo((await admin.ok('GET', `/api/databases/${db}/export`)).entities)
    expect(server.has(o)).toBe(false); expect(server.occsIn(m)).toEqual([])
  })
  it('accepts a repeated transaction once and catches up after a break', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin)
    const a = await editor(app, admin, db)
    const g = { t: 'add', e: { kind: 'group', id: 'g-1', parentId: rootOf(a.repo), order: 1, attrs: { name: { en: 'New' } } } }
    const tx = { id: 'tx-000001', label: 'x', ops: [g] }
    a.ws.send(JSON.stringify({ t: 'tx', tx })); a.ws.send(JSON.stringify({ t: 'tx', tx }))
    await a.until(() => a.messages.some(m => m.t === 'ack' && m.id === tx.id))
    expect(a.messages.filter(m => m.t === 'tx')).toHaveLength(1)
    const late = await editor(app, admin, db, { since: 0 })
    await late.until(() => late.messages.some(m => m.t === 'tx'))
    expect(late.messages[0].t).toBe('resumed')
  })
  it('refuses connections from other sites and without a session', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin)
    await expect(editor(app, admin, db, { origin: 'https://evil.example' })).rejects.toThrow(/403/)
    await expect(editor(app, new Client(app), db)).rejects.toThrow(/401/)
  })
  it('shares who is where', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin), bob = await join_(app, admin, 'bob')
    const a = await editor(app, admin, db), b = await editor(app, bob, db)
    const m = await a.edit(d => createModel(d, { groupId: rootOf(a.repo), type: 'epc', name: 'M' }, ctx))
    a.ws.send(JSON.stringify({ t: 'presence', modelId: m, x: 10, y: 20 }))
    const p = await b.until(() => b.messages.filter(x => x.t === 'peers').at(-1)?.peers.find((q: any) => q.modelId === m))
    expect(p).toMatchObject({ name: 'Ada Admin', x: 10, y: 20 })
    a.ws.close()
    await b.until(() => b.messages.filter(x => x.t === 'peers').at(-1)?.peers.length === 0)
  })
})

describe('input checks', () => {
  it.each<[string, unknown]>([
    ['unknown operation', [{ t: 'drop' }]], ['unknown kind', [{ t: 'add', e: { kind: 'x', id: 'a' } }]], ['missing member', [{ t: 'add', e: { kind: 'obj', id: 'a', type: 'function' } }]],
    ['prototype pollution', [{ t: 'set', id: 'ROOT', p: ['attrs', '__proto__'], v: { polluted: true } }]], ['changed identity', [{ t: 'set', id: 'ROOT', p: ['id'], v: 'x' }]], ['wrong value', [{ t: 'set', id: 'ROOT', p: ['order'], v: 'first' }]],
    ['second top folder', [{ t: 'add', e: { kind: 'group', id: 'g2', parentId: null, order: 1, attrs: {} } }]], ['removed top folder', [{ t: 'del', id: 'ROOT' }]], ['folder inside itself', [{ t: 'add', e: { kind: 'group', id: 'g2', parentId: 'ROOT', order: 1, attrs: {} } }, { t: 'set', id: 'g2', p: ['parentId'], v: 'g2' }]],
    ['dangling reference', [{ t: 'add', e: { kind: 'obj', id: 'o', type: 'function', groupId: 'nowhere', attrs: {} } }]], ['remote picture', [{ t: 'add', e: { kind: 'model', id: 'm', type: 'epc', groupId: 'ROOT', attrs: {}, status: 'draft', createdAt: 1 } }, { t: 'add', e: { kind: 'shape', id: 's', modelId: 'm', shape: 'image', x: 0, y: 0, w: 1, h: 1, z: 1, src: 'https://evil.example/x.png' } }]],
    ['no list', 'nothing'], ['infinite position', [{ t: 'add', e: { kind: 'shape', id: 's', modelId: 'm', shape: 'text', x: 1e99, y: 0, w: 1, h: 1, z: 1 } }]],
  ])('refuses %s', async (_name, ops) => {
    const { app, admin } = await start()
    const db = await newDb(admin)
    const a = await editor(app, admin, db)
    const before = canonical(a.repo)
    const r = await a.send(JSON.parse(JSON.stringify(ops).replaceAll('ROOT', rootOf(a.repo))))
    expect(r.t).toBe('reject')
    expect(canonical(new Repo((await admin.ok('GET', `/api/databases/${db}/export`)).entities))).toBe(before)
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined()
  })
})

describe('access rights', () => {
  async function world() {
    const { app, admin } = await start()
    const db = await newDb(admin)
    const a = await editor(app, admin, db)
    const root = rootOf(a.repo)
    const ids = await a.edit(d => {
      const open = createGroup(d, { parentId: root, name: 'Open' }, ctx), secret = createGroup(d, { parentId: root, name: 'Secret' }, ctx), shared = createGroup(d, { parentId: root, name: 'Library' }, ctx)
      const mo = createModel(d, { groupId: open, type: 'epc', name: 'Open model' }, ctx), ms = createModel(d, { groupId: secret, type: 'epc', name: 'Secret model' }, ctx)
      const f = createObject(d, { groupId: open, type: 'function', name: 'Visible step' }, ctx), role = createObject(d, { groupId: secret, type: 'role', name: 'Hidden role' }, ctx), erp = createObject(d, { groupId: shared, type: 'application', name: 'ERP' }, ctx)
      const fo = placeObject(d, { modelId: mo, symbol: 'function', defId: f, x: 300, y: 100 }, ctx), ro = placeObject(d, { modelId: mo, symbol: 'role', defId: role, x: 600, y: 100 }, ctx), eo = placeObject(d, { modelId: mo, symbol: 'application', defId: erp, x: 100, y: 100 }, ctx)
      connect(d, { modelId: mo, srcOcc: ro, dstOcc: fo })
      const s1 = placeObject(d, { modelId: ms, symbol: 'application', defId: erp, x: 100, y: 100 }, ctx)
      return { open, secret, shared, mo, ms, f, role, erp, fo, ro, eo, s1 }
    })
    const bob = await join_(app, admin, 'bob')
    await admin.ok('PUT', `/api/databases/${db}/acl`, { entries: [{ groupId: root, principal: 'all', level: 'write' }, { groupId: ids.secret, principal: 'all', level: 'none' }, { groupId: ids.shared, principal: 'all', level: 'read' }] })
    const b = await editor(app, bob, db)
    return { app, admin, db, a, b, bob, root, ...ids }
  }
  it('hides folders, and shows their objects in readable models only as placeholders', async () => {
    const w = await world()
    expect(w.b.repo.has(w.secret)).toBe(false); expect(w.b.repo.has(w.ms)).toBe(false)
    expect(w.b.repo.need('obj', w.role)).toMatchObject({ restricted: true, attrs: {}, type: 'role' })
    expect(w.b.repo.has(w.ro)).toBe(true)
    for (const u of ['export', 'models', `models/${w.mo}`, `models/${w.mo}?format=svg`, 'issues', 'reports/objects']) expect(JSON.stringify((await w.bob.get(`/api/databases/${w.db}/${u}`)).body), u).not.toMatch(/Hidden|Secret/)
    expect((await w.bob.get(`/api/databases/${w.db}/models/${w.ms}`)).status).toBe(404)
    expect((await w.bob.get(`/api/databases/${w.db}/history?item=${w.ms}`)).status).toBe(403)
    expect((await w.bob.get(`/api/databases/${w.db}/history`)).status).toBe(403)
  })
  it('keeps hidden changes hidden while live, also when the hidden object is renamed', async () => {
    const w = await world()
    await w.a.edit(d => { setAttribute(d, { id: w.role, attr: 'name', value: 'Hidden boss' }, ctx); createModel(d, { groupId: w.secret, type: 'epc', name: 'Secret two' }, ctx); setAttribute(d, { id: w.f, attr: 'name', value: 'Renamed step' }, ctx) })
    await w.b.until(() => nameOf(w.b.repo.need('obj', w.f)) === 'Renamed step')
    expect(JSON.stringify(w.b.messages)).not.toMatch(/Hidden|Secret/)
  })
  it('refuses edits beyond the rights, with a reason', async () => {
    const w = await world()
    const no = async (fn: (d: Draft) => unknown, why: RegExp) => expect(w.b.edit(fn)).rejects.toThrow(why)
    await no(d => setAttribute(d, { id: w.erp, attr: 'name', value: 'X' }, ctx), /may not change “ERP”/)
    await no(d => createObject(d, { groupId: w.shared, type: 'function', name: 'X' }, ctx), /may not change/)
    await no(d => d.set(w.role, 'attrs.name', { en: 'X' }), /no access/)
    await no(d => d.set(w.f, 'groupId', w.shared), /may not change/)
    expect((await w.b.send([{ t: 'add', e: { kind: 'model', id: 'mm', type: 'epc', groupId: w.secret, attrs: {}, status: 'draft', createdAt: 1 } }])).t).toBe('reject')
    expect((await w.b.send([{ t: 'set', id: w.ms, p: ['attrs', 'name'], v: { en: 'X' } }])).error).toMatch(/may not change/)
    // Relating a library object to an own object is allowed; changing the library is not.
    await w.b.edit(d => connect(d, { modelId: w.mo, srcOcc: w.eo, dstOcc: w.fo }))
  })
  it('refuses to delete an object that is used where the person may not write', async () => {
    const w = await world()
    await w.admin.ok('PUT', `/api/databases/${w.db}/acl`, { entries: [{ groupId: w.root, principal: 'all', level: 'write' }, { groupId: w.secret, principal: 'all', level: 'none' }] })
    await w.b.until(() => w.b.messages.filter(m => m.t === 'snapshot').length > 1)
    await expect(w.b.edit(d => d.del(w.erp))).rejects.toThrow(/“ERP” is used in/)
  })
  it('applies new rights to open connections at once', async () => {
    const w = await world()
    await w.admin.ok('PUT', `/api/databases/${w.db}/acl`, { entries: [{ groupId: w.root, principal: 'all', level: 'read' }] })
    await w.b.until(() => w.b.repo.has(w.secret))
    await expect(w.b.edit(d => setAttribute(d, { id: w.f, attr: 'name', value: 'X' }, ctx))).rejects.toThrow()
    await w.admin.ok('PUT', `/api/databases/${w.db}/acl`, { entries: [{ groupId: w.root, principal: 'all', level: 'none' }, { groupId: w.open, principal: `user:${w.bob.id}`, level: 'write' }] })
    await w.b.until(() => !w.b.repo.has(w.shared))
    await w.b.edit(d => setAttribute(d, { id: w.f, attr: 'name', value: 'Mine' }, ctx))
  })
  it('limits viewers to comments under their own name', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin), v = await join_(app, admin, 'vera', 'viewer')
    const a = await editor(app, admin, db), e = await editor(app, v, db)
    const m = await a.edit(d => createModel(d, { groupId: rootOf(a.repo), type: 'epc', name: 'M' }, ctx))
    await e.until(() => e.repo.has(m))
    await expect(e.edit(d => setAttribute(d, { id: m, attr: 'name', value: 'X' }, ctx))).rejects.toThrow()
    await e.edit(d => d.add({ kind: 'comment', id: 'c-1', targetId: m, type: 'comment', status: 'open', text: 'Hello', authorId: 'someone', author: 'Ada Admin', at: 1 }))
    expect(e.repo.need('comment', 'c-1')).toMatchObject({ author: 'Vera', authorId: v.id })
    await a.edit(d => d.add({ kind: 'comment', id: 'c-2', targetId: m, type: 'comment', status: 'open', text: 'Hi', authorId: 'x', author: 'y', at: 1 }))
    await e.until(() => e.repo.has('c-2'))
    await expect(e.edit(d => d.del('c-2'))).rejects.toThrow(/own comments/)
  })
  it('respects locks', async () => {
    const w = await world()
    await w.b.edit(d => d.set(w.mo, 'lock', { userId: 'forged', name: 'forged', at: 1 }))
    expect(w.b.repo.need('model', w.mo).lock).toMatchObject({ name: 'Bob', userId: w.bob.id })
    const eve = await join_(w.app, w.admin, 'eve'), e = await editor(w.app, eve, w.db)
    await expect(e.edit(d => placeObject(d, { modelId: w.mo, symbol: 'event', name: 'x', x: 1, y: 1 }, ctx))).rejects.toThrow(/locked by Bob/)
    await expect(e.edit(d => d.set(w.mo, 'lock', undefined))).rejects.toThrow(/locked by Bob/)
    await w.b.edit(d => d.set(w.mo, 'lock', undefined))
  })
})

describe('versions, review and portal', () => {
  it('publishes a fixed state while editing continues', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin), bob = await join_(app, admin, 'bob')
    const b = await editor(app, bob, db)
    const [m, o] = await b.edit(d => { const m = createModel(d, { groupId: rootOf(b.repo), type: 'epc', name: 'Process' }, ctx); return [m, placeObject(d, { modelId: m, symbol: 'function', name: 'First', x: 300, y: 100 }, ctx)] as const })
    expect((await bob.post(`/api/databases/${db}/publish`, { modelId: m })).status).toBe(403)
    await bob.ok('POST', `/api/databases/${db}/reviews`, { modelId: m, note: 'Please check' })
    await b.until(() => b.repo.need('model', m).status === 'review')
    await expect(b.edit(d => d.del(o))).rejects.toThrow(/being reviewed/)
    const [r] = await admin.ok('GET', `/api/databases/${db}/reviews`)
    expect(r).toMatchObject({ modelId: m, requestedName: 'Bob', note: 'Please check', state: 'open' })
    expect((await bob.post(`/api/databases/${db}/reviews/${r.id}`, { decision: 'publish' })).status).toBe(403)
    await admin.ok('POST', `/api/databases/${db}/reviews/${r.id}`, { decision: 'publish' })
    await b.until(() => b.repo.need('model', m).status === 'published')
    await b.edit(d => d.set(m, 'status', 'draft'))
    await b.edit(d => setAttribute(d, { id: b.repo.need('occ', o).defId, attr: 'name', value: 'Changed' }, ctx))
    const p = await bob.ok('GET', `/api/databases/${db}/portal`)
    expect(p.models).toMatchObject([{ id: m }])
    expect(JSON.stringify(p.entities)).toContain('First'); expect(JSON.stringify(p.entities)).not.toContain('Changed')
    await expect(b.edit(d => d.set(m, 'status', 'approved'))).rejects.toThrow(/approve/)
  })
  it('requires a second person when the database says so', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin)
    const a = await editor(app, admin, db)
    const m = await a.edit(d => { d.add({ kind: 'config', id: 'settings', type: 'settings', name: 'Settings', data: { fourEyes: true } }); return createModel(d, { groupId: rootOf(a.repo), type: 'epc', name: 'P' }, ctx) })
    expect((await admin.post(`/api/databases/${db}/publish`, { modelId: m })).status).toBe(409)
    await admin.ok('POST', `/api/databases/${db}/reviews`, { modelId: m })
    const [r] = await admin.ok('GET', `/api/databases/${db}/reviews`)
    expect((await admin.post(`/api/databases/${db}/reviews/${r.id}`, { decision: 'approve' })).body.error).toMatch(/second person/)
  })
  it('restores a model from a version and leaves shared definitions alone', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin)
    const a = await editor(app, admin, db)
    const [m, o] = await a.edit(d => { const m = createModel(d, { groupId: rootOf(a.repo), type: 'epc', name: 'P' }, ctx); return [m, placeObject(d, { modelId: m, symbol: 'function', name: 'Old', x: 300, y: 100 }, ctx)] as const })
    const def = a.repo.need('occ', o).defId
    const v = await admin.ok('POST', `/api/databases/${db}/versions`, { name: 'One' })
    await a.edit(d => { setAttribute(d, { id: def, attr: 'name', value: 'New' }, ctx); d.del(o); placeObject(d, { modelId: m, symbol: 'event', name: 'E', x: 1, y: 1 }, ctx) })
    await admin.ok('POST', `/api/databases/${db}/versions/${v.id}/restore`, { modelId: m })
    await a.until(() => a.repo.occsIn(m).length === 1 && a.repo.occsIn(m)[0]!.defId === def)
    expect(nameOf(a.repo.need('obj', def))).toBe('New')
    await admin.ok('POST', `/api/databases/${db}/versions/${v.id}/restore`, { modelId: m, definitions: 'update' })
    await a.until(() => nameOf(a.repo.need('obj', def)) === 'Old')
    await a.edit(d => d.del(m))
    await admin.ok('POST', `/api/databases/${db}/versions/${v.id}/restore`, { modelId: m })
    await a.until(() => a.repo.occsIn(m).length === 1)
  })
  it('records who changed what and takes changes back', async () => {
    const { app, admin } = await start()
    const db = await newDb(admin)
    const a = await editor(app, admin, db)
    const o = await a.edit(d => createObject(d, { groupId: rootOf(a.repo), type: 'function', name: 'Before' }, ctx), 'Created')
    await a.edit(d => setAttribute(d, { id: o, attr: 'name', value: 'After' }, ctx), 'Renamed')
    const h = await admin.ok('GET', `/api/databases/${db}/history?item=${o}`)
    expect(h.map((x: any) => [x.user, x.label])).toEqual([['Ada Admin', 'Renamed'], ['Ada Admin', 'Created']])
    expect(h[0].changes).toEqual([{ attr: 'name', label: 'Name', before: 'Before', after: 'After' }])
    await admin.ok('POST', `/api/databases/${db}/history/${h[0].seq}/revert`)
    await a.until(() => nameOf(a.repo.need('obj', o)) === 'Before')
  })
})

describe('automation and storage', () => {
  it('runs commands as one transaction and can preview them', async () => {
    const { admin } = await start()
    const db = await newDb(admin)
    const root = rootOf(new Repo((await admin.ok('GET', `/api/databases/${db}/export`)).entities))
    const list = [{ command: 'createModel', args: { groupId: root, type: 'epc', name: 'By script' } }, { command: 'placeObject', args: { modelId: '$0', symbol: 'event', name: 'Start', x: 300, y: 50 } }, { command: 'appendObject', args: { fromOcc: '$1', symbol: 'function', name: 'Do it' } }]
    const dry = await admin.ok('POST', `/api/databases/${db}/commands?dryRun=1`, { commands: list })
    expect(dry.changes).toBeGreaterThan(4); expect((await admin.ok('GET', `/api/databases/${db}/models`))).toEqual([])
    const r = await admin.ok('POST', `/api/databases/${db}/commands`, { commands: list })
    expect((await admin.ok('GET', `/api/databases/${db}/models/${r.result[0]}?format=steps`)).map((s: any) => s.name)).toEqual(['Start', 'Do it'])
    expect((await admin.post(`/api/databases/${db}/commands`, { commands: [...list, { command: 'nope', args: {} }] })).status).toBe(400)
    expect((await admin.ok('GET', `/api/databases/${db}/models`))).toHaveLength(1)
    expect((await admin.ok('GET', '/api/commands')).length).toBeGreaterThan(15)
  })
  it('survives a restart and offers a complete backup', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pd-')); stop.push(() => rmSync(dir, { recursive: true, force: true }))
    const file = join(dir, 'a.db')
    const app = await buildApp({ file })
    const c = new Client(app)
    await c.ok('POST', '/api/setup', { login: 'admin', name: 'Ada', password: PW })
    const db = (await c.ok('GET', '/api/databases'))[0].id
    const a = await editor(app, c, db)
    const g = await a.edit(d => createGroup(d, { parentId: rootOf(a.repo), name: 'Kept' }, ctx))
    const before = canonical(a.repo)
    const backup = await app.inject({ method: 'GET', url: '/api/backup', headers: { cookie: c.cookie, host: 'localhost' } })
    expect(backup.rawPayload.subarray(0, 15).toString()).toBe('SQLite format 3')
    a.ws.terminate(); await app.close()
    const again = await buildApp({ file }); stop.push(() => again.close())
    const d = new Client(again); d.cookie = c.cookie
    const repo = new Repo((await d.ok('GET', `/api/databases/${db}/export`)).entities as Entity[])
    expect(repo.has(g)).toBe(true); expect(canonical(repo)).toBe(before)
  })
  it('creates databases from files and deletes them', async () => {
    const { admin } = await start({}, true)
    const [db] = await admin.ok('GET', '/api/databases')
    const dump = await admin.ok('GET', `/api/databases/${db.id}/export`)
    const copy = await newDb(admin, { name: 'Copy', entities: dump.entities })
    expect(await admin.ok('GET', `/api/databases/${copy}/export`)).toMatchObject({ entities: expect.arrayContaining([]) })
    expect((await admin.post('/api/databases', { name: 'Bad', entities: [{ kind: 'group', id: 'x' }] })).status).toBe(400)
    await admin.call('DELETE', `/api/databases/${copy}`)
    expect((await admin.get(`/api/databases/${copy}/export`)).status).toBe(404)
    for (const u of ['export?format=aml', 'reports/raci', 'reports/steps?format=xlsx', 'issues', 'portal', 'versions', 'reviews']) expect((await admin.get(`/api/databases/${db.id}/${u}`)).status, u).toBe(200)
  })
})
