import { pull, push } from './sync.ts'
import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import compress from '@fastify/compress'
import files from '@fastify/static'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import { WebSocketServer, type WebSocket } from 'ws'
import {
  AccessDenied, atLeast, checkModel, checkRepository, commands, CommandError, DanglingReference, exportAml, exportBpmn, InvalidArguments, InvalidData, LEVELS, nameOf, newId, renderSvg, RepoError, reports, runCommands, runQuery, stepsOf, toDump, toXlsx, validateEntity,
  type DraftChange, type AclEntry, type Entity, type Level, type Op, type Query, type Who,
} from '@pd/core'
import { sampleEntities } from '@pd/core/sample/index'
import { Accounts, Refused, type User } from './accounts.ts'
import { LiveDatabase, type Connection } from './live.ts'
import { Store } from './store.ts'
import { stageBackup } from './backup.ts'

export interface Config { file: string; webRoot?: string; trustProxy?: boolean; /** Needed for the first account when the server is reachable from other machines. */ setupCode?: string; log?: boolean }
declare module 'fastify' { interface FastifyRequest { user?: User; readOnly?: boolean } }

const COOKIE = 'pd_session'
const cookie = (header: string | undefined): string | undefined => header?.split(';').map(c => c.trim()).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
/** Requests that change something must come from our own pages. Browsers always send `Origin` for them. */
const sameOrigin = (origin: string | undefined, host: string | undefined): boolean => { if (!origin) return true; try { return new URL(origin).host === host } catch { return false } }

export async function buildApp(config: Config): Promise<FastifyInstance & { store: Store }> {
  const store = new Store(config.file)
  const accounts = new Accounts(store)
  const open = new Map<string, LiveDatabase>()
  const database = (id: string): LiveDatabase => { let d = open.get(id); if (!d) { d = new LiveDatabase(store, id); open.set(id, d) } return d }

  const app = Fastify({ logger: config.log ? { level: 'warn' } : false, bodyLimit: 64 * 1024 * 1024, trustProxy: config.trustProxy ?? false, routerOptions: { maxParamLength: 200 } })
  await app.register(compress, { global: true, threshold: 2048 })

  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
    const status = e instanceof Refused ? e.status : e instanceof AccessDenied ? 403 : e instanceof DanglingReference ? 409 : e instanceof InvalidData || e instanceof InvalidArguments || e instanceof CommandError || e instanceof RepoError ? 400 : e.statusCode && e.statusCode < 500 ? e.statusCode : 500
    if (status === 500) { console.error(e); return reply.status(500).send({ error: 'Something went wrong on the server' }) }
    return reply.status(status).send({ error: e.message })
  })
  app.addHook('onSend', async (_req, reply) => {
    reply.headers({
      'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    })
  })
  const open401 = new Set(['/api/state', '/api/setup', '/api/login', '/api/logout'])
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return
    reply.header('cache-control', 'no-store')
    const bearer = /^Bearer (pd_[\w-]+)$/.exec(req.headers.authorization ?? '')?.[1]
    if (bearer) {
      const t = accounts.byToken(bearer)
      if (!t) throw new Refused(401, 'This access token is not valid')
      req.user = t.user; req.readOnly = t.readOnly
    } else {
      if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req.headers.origin, req.headers.host)) throw new Refused(403, 'This request came from another site')
      const s = cookie(req.headers.cookie)
      if (s) { const u = accounts.session(s); if (u) req.user = u }
    }
    if (!req.user && !open401.has(req.url.split('?')[0]!)) throw new Refused(401, 'Please sign in')
    if (req.readOnly && req.method !== 'GET' && !/\/(query|commands\?dryRun=1)$/.test(req.url)) throw new Refused(403, 'This access token can only read')
  })

  const who = (req: FastifyRequest): Who => accounts.who(req.user!)
  const admin = (req: FastifyRequest) => { if (req.user!.role !== 'admin') throw new Refused(403, 'Only administrators can do this') }
  const setCookie = (req: FastifyRequest, reply: FastifyReply, token: string) => { reply.header('set-cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? 60 * 60 * 24 * 14 : 0}${req.protocol === 'https' ? '; Secure' : ''}`) }
  const me = (u: User) => ({ id: u.id, login: u.login, name: u.name, role: u.role, teams: accounts.who(u).teams })
  type Body = Record<string, unknown>
  const body = (req: FastifyRequest): Body => (typeof req.body === 'object' && req.body !== null ? (req.body as Body) : {})
  const param = (req: FastifyRequest, k: string): string => (req.params as Record<string, string>)[k]!
  const text = (v: unknown): string => (typeof v === 'string' ? v : '')

  /** A database the caller may at least read a part of. */
  const db = (req: FastifyRequest, level?: Level): LiveDatabase => {
    const d = database(param(req, 'db'))
    const w = who(req), a = d.access(w)
    if (!d.repo.ofKind('group').some(g => atLeast(a.folder(g.id), 'read'))) throw new Refused(404, 'This database does not exist')
    if (level && !atLeast(a.root(), level)) throw new Refused(403, level === 'manage' ? 'Only people who manage this database can do this' : 'You may not do this in this database')
    return d
  }

  // ---- accounts --------------------------------------------------------------------------------------------------
  app.get('/api/state', async req => ({ setup: accounts.count() === 0, code: accounts.count() === 0 && !!config.setupCode, user: req.user ? me(req.user) : null }))
  let settingUp = false
  app.post('/api/setup', async (req, reply) => {
    const b = body(req)
    if (accounts.count() || settingUp) throw new Refused(409, 'The first account exists already')
    if (config.setupCode && text(b.code).trim() !== config.setupCode) throw new Refused(403, 'The setup code is wrong. It is shown in the server log')
    settingUp = true
    try {
      const u = await accounts.create({ ...b, role: 'admin' })
      if (b.sample !== false) await createSample('Example: Meridian Supplies', 'A fictional wholesaler. Shows every model type.', u)
      setCookie(req, reply, accounts.open(u.id))
      return { user: me(u) }
    } finally { settingUp = false }
  })
  app.post('/api/login', async (req, reply) => { const b = body(req), r = await accounts.login(b.login, b.password, req.ip); setCookie(req, reply, r.token); return { user: me(r.user) } })
  app.post('/api/logout', async (req, reply) => { const s = cookie(req.headers.cookie); if (s) accounts.close(s); setCookie(req, reply, ''); return {} })
  app.post('/api/me/password', async (req, reply) => { const b = body(req); await accounts.changePassword(req.user!, b.current, b.password); setCookie(req, reply, accounts.open(req.user!.id)); return {} })
  app.get('/api/me/tokens', async req => accounts.tokens(req.user!.id))
  app.post('/api/me/tokens', async req => accounts.createToken(req.user!.id, body(req).name, body(req).readOnly !== false))
  app.delete('/api/me/tokens/:id', async req => { accounts.removeToken(req.user!.id, param(req, 'id')); return {} })
  app.get('/api/people', async () => ({ users: accounts.users().filter(u => u.active).map(u => ({ id: u.id, name: u.name, role: u.role })), teams: accounts.teams().map(t => ({ id: t.id, name: t.name, size: t.members.length })) }))
  app.get('/api/users', async req => { admin(req); return accounts.users() })
  app.post('/api/users', async req => { admin(req); return accounts.create(body(req)) })
  app.patch('/api/users/:id', async req => { admin(req); return accounts.update(param(req, 'id'), body(req)) })
  app.delete('/api/users/:id', async req => { admin(req); if (param(req, 'id') === req.user!.id) throw new Refused(400, 'You cannot delete your own account'); accounts.remove(param(req, 'id')); return {} })
  app.get('/api/teams', async req => { admin(req); return accounts.teams() })
  app.post('/api/teams', async req => { admin(req); return { id: accounts.saveTeam(undefined, body(req)) } })
  app.put('/api/teams/:id', async req => { admin(req); return { id: accounts.saveTeam(param(req, 'id'), body(req)) } })
  app.delete('/api/teams/:id', async req => { admin(req); accounts.removeTeam(param(req, 'id')); return {} })

  // ---- databases -------------------------------------------------------------------------------------------------
  function createDatabase(name: string, description: string, entities: Entity[], level: Level = 'write'): string {
    if (!name.trim() || name.length > 200) throw new Refused(400, 'The database needs a name')
    const id = randomUUID(), now = Date.now()
    const roots = entities.filter(e => e.kind === 'group' && e.parentId === null)
    if (roots.length > 1) throw new Refused(400, 'The file has more than one top folder')
    const root = roots[0]?.id ?? newId()
    const all: Entity[] = roots.length ? entities : [{ kind: 'group', id: root, parentId: null, order: 0, attrs: { name: { en: 'Main group' } } }, ...entities]
    const ids = new Set<string>()
    for (const e of all) { validateEntity(e); if (ids.has(e.id)) throw new InvalidData('The file contains an item twice'); ids.add(e.id) }
    store.transaction(() => {
      store.run('INSERT INTO databases (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', id, name.trim(), description.slice(0, 2000), now, now)
      for (const e of all) store.run('INSERT INTO entities (db_id, id, kind, data) VALUES (?, ?, ?, ?)', id, e.id, e.kind, JSON.stringify(e))
      if (level !== 'none') store.run('INSERT INTO acl (db_id, group_id, principal, level) VALUES (?, ?, ?, ?)', id, root, 'all', level)
      else store.run('INSERT INTO acl (db_id, group_id, principal, level) VALUES (?, ?, ?, ?)', id, root, 'all', 'none')
    })
    return id
  }
  /** Example data arrives with its approvals: published models are on the portal, others wait for a review. */
  async function createSample(name: string, description: string, user: User, level: Level = 'write'): Promise<string> {
    const w = accounts.who(user), entities = await sampleEntities({ locale: 'en', user: user.name, userId: user.id, now: Date.now() })
    const status = new Map(entities.flatMap(e => (e.kind === 'model' ? [[e.id, e.status] as const] : [])))
    const id = createDatabase(name, description, entities.map(e => (e.kind === 'model' && e.status === 'review' ? { ...e, status: 'draft' as const } : e)), level), d = database(id)
    for (const [m, s] of status) { if (s === 'published') d.publish(w, m); if (s === 'review') d.requestReview(w, { modelId: m, note: 'Please check the approval step and the three-way match.' }) }
    return id
  }
  app.get('/api/databases', async req => {
    const w = who(req)
    return store.all('SELECT * FROM databases ORDER BY name COLLATE NOCASE').flatMap(r => {
      const d = database(r.id as string), a = d.access(w)
      if (!d.repo.ofKind('group').some(g => atLeast(a.folder(g.id), 'read'))) return []
      return [{ id: r.id, offline: !!r.offline, name: r.name, description: r.description, updatedAt: r.updated_at, createdAt: r.created_at, level: a.root(), models: d.repo.countKind('model'), objects: d.repo.countKind('obj'), online: d.connections.size }]
    })
  })
  app.post('/api/databases', async req => {
    admin(req)
    const b = body(req)
    const level = LEVELS.includes(b.everyone as Level) ? (b.everyone as Level) : 'write'
    if (b.source === 'sample') return { id: await createSample(text(b.name), text(b.description), req.user!, level) }
    // Locks name people of another server, and approvals were given there.
    const entities = (Array.isArray(b.entities) ? (b.entities as Entity[]) : []).map(e => { if (e?.kind !== 'model' && e?.kind !== 'obj' && e?.kind !== 'group') return e; const c = { ...e }; delete c.lock; if (c.kind === 'model') c.status = c.status === 'retired' ? 'retired' : 'draft'; return c })
    return { id: createDatabase(text(b.name), text(b.description), entities, level) }
  })
  app.patch('/api/databases/:db', async req => { const d = db(req, 'manage'), b = body(req); if (!text(b.name).trim()) throw new Refused(400, 'The database needs a name'); store.run('UPDATE databases SET name = ?, description = ? WHERE id = ?', text(b.name).trim().slice(0, 200), text(b.description).slice(0, 2000), d.id); return {} })
  app.delete('/api/databases/:db', async req => {
    admin(req)
    const d = db(req)
    for (const c of d.connections) c.close('This database was deleted')
    store.run('DELETE FROM databases WHERE id = ?', d.id); open.delete(d.id)
    return {}
  })
  app.get('/api/databases/:db/acl', async req => db(req, 'manage').entries())
  app.put('/api/databases/:db/acl', async req => {
    const d = db(req, 'manage'), list = body(req).entries
    if (!Array.isArray(list)) throw new Refused(400, 'Entries are missing')
    const entries = (list as Partial<AclEntry>[]).map(e => { if (typeof e.groupId !== 'string' || typeof e.principal !== 'string' || !/^(all|user:[\w-]+|team:[\w-]+)$/.test(e.principal) || !LEVELS.includes(e.level as Level)) throw new Refused(400, 'An entry is not valid'); return e as AclEntry })
    d.setAcl(entries)
    return d.entries()
  })

  // ---- changes and history ---------------------------------------------------------------------------------------
  app.put('/api/databases/:db/offline', async req => {
    admin(req)
    const enabled = body(req).enabled
    if (typeof enabled !== 'boolean') throw new Refused(400, 'Choose whether to allow offline storage')
    store.run('UPDATE databases SET offline = ? WHERE id = ?', Number(enabled), db(req).id)
    return { offline: enabled }
  })
  const permitsOffline = (id: string) => !!store.get('SELECT offline FROM databases WHERE id = ?', id)?.offline
  app.get('/api/databases/:db/sync', async req => {
    const d = db(req)
    const { revision, since } = req.query as { revision?: string; since?: string }
    return pull(d, who(req), permitsOffline(d.id), revision, typeof since === 'string' && /^\d+$/.test(since) ? Number(since) : undefined)
  })
  app.post('/api/databases/:db/sync', async req => {
    const d = db(req), b = body(req)
    if (b.userId !== req.user!.id || (b.cached && !permitsOffline(d.id))) throw new Refused(403, 'Offline access is no longer available')
    return push(d,who(req), b as unknown as DraftChange)
  })
  app.post('/api/databases/:db/tx', async req => { const b = body(req); const r = db(req).commit(who(req), { id: text(b.id) || randomUUID(), label: text(b.label) || 'Change', ops: b.ops as Op[] }); return { seq: r.seq } })
  app.get('/api/commands', async () => [...commands.values()].map(({ run, ...c }) => c))
  app.post('/api/databases/:db/commands', async req => {
    const d = db(req), b = body(req), w = who(req), view = d.viewFor(w)
    const calls = Array.isArray(b.commands) ? (b.commands as { command: string; args: Record<string, unknown> }[]) : [{ command: text(b.command), args: (b.args ?? {}) as Record<string, unknown> }]
    if (calls.some(c => typeof c?.command !== 'string' || typeof (c.args ?? {}) !== 'object')) throw new Refused(400, 'Each command needs a name and arguments')
    const { ops, result } = runCommands(view.repo, calls.map(c => ({ command: c.command, args: c.args ?? {} })), { locale: text(b.locale) || 'en', user: w.name, userId: w.id, now: Date.now() })
    if ((req.query as { dryRun?: string }).dryRun) return { result, changes: ops.length, ops }
    const r = d.commit(w, { id: randomUUID(), label: text(b.label) || calls.map(c => commands.get(c.command)!.title).filter((t, i, a) => a.indexOf(t) === i).join(', '), ops })
    return { result, changes: r.ops.length, seq: r.seq }
  })
  app.get('/api/databases/:db/history', async req => { const q = req.query as Record<string, string>; return db(req).history(who(req), { ...(q.item ? { item: q.item } : {}), ...(q.before ? { before: Number(q.before) } : {}), ...(q.limit ? { limit: Number(q.limit) } : {}) }) })
  app.post('/api/databases/:db/history/:seq/revert', async req => ({ seq: db(req).revert(who(req), Number(param(req, 'seq'))).seq }))

  // ---- versions, review, portal ----------------------------------------------------------------------------------
  app.get('/api/databases/:db/versions', async req => db(req).versions(who(req), (req.query as { model?: string }).model))
  app.post('/api/databases/:db/versions', async req => { const b = body(req); return db(req).createVersion(who(req), { name: text(b.name), note: text(b.note), ...(b.modelId ? { modelId: text(b.modelId) } : {}) }) })
  app.get('/api/databases/:db/versions/:id', async req => ({ entities: db(req).versionEntities(who(req), param(req, 'id')) }))
  app.delete('/api/databases/:db/versions/:id', async req => { db(req).deleteVersion(who(req), param(req, 'id')); return {} })
  app.post('/api/databases/:db/versions/:id/restore', async req => { const b = body(req); return { seq: db(req).restore(who(req), param(req, 'id'), text(b.modelId), b.definitions === 'update' ? 'update' : 'keep').seq } })
  app.get('/api/databases/:db/reviews', async req => db(req).reviews(who(req)))
  app.post('/api/databases/:db/reviews', async req => { const b = body(req); db(req).requestReview(who(req), { modelId: text(b.modelId), note: text(b.note), ...(b.reviewerId ? { reviewerId: text(b.reviewerId) } : {}) }); return {} })
  app.post('/api/databases/:db/reviews/:id', async req => { const b = body(req); if (!['approve', 'publish', 'reject'].includes(b.decision as string)) throw new Refused(400, 'Unknown decision'); db(req).decide(who(req), param(req, 'id'), { decision: b.decision as 'approve', answer: text(b.answer) }); return {} })
  app.post('/api/databases/:db/draft', async req => {
    const b = body(req)
    db(req).startDraft(who(req),text(b.modelId),text(b.expected))
    return {}
  })
  app.post('/api/databases/:db/publish', async req => { db(req).publish(who(req), text(body(req).modelId)); return {} })
  app.post('/api/databases/:db/withdraw', async req => { db(req).withdraw(who(req), text(body(req).modelId)); return {} })
  app.get('/api/databases/:db/portal', async req => { const d = db(req); return { name: store.get('SELECT name FROM databases WHERE id = ?', d.id)!.name, ...d.portal(who(req), (req.query as { model?: string }).model) } })

  // ---- reading for scripts ---------------------------------------------------------------------------------------
  app.get('/api/databases/:db/models', async req => { const { repo } = db(req).viewFor(who(req)); return repo.ofKind('model').map(m => ({ id: m.id, type: m.type, name: nameOf(m), status: m.status, folder: repo.groupPath(m.groupId).reverse().map(g => nameOf(g)).join('/') })) })
  app.get('/api/databases/:db/models/:id', async (req, reply) => {
    const { repo } = db(req).viewFor(who(req)), id = param(req, 'id'), q = req.query as { format?: string; locale?: string }, locale = q.locale ?? 'en'
    const m = repo.as('model', id)
    if (!m) throw new Refused(404, 'This model does not exist')
    switch (q.format) {
      case 'svg': return reply.type('image/svg+xml').send(renderSvg(repo, id, { locale }))
      case 'bpmn': return reply.type('application/xml').send(exportBpmn(repo, id, locale))
      case 'aml': return reply.type('application/xml').send(exportAml(repo, { modelIds: [id] }))
      case 'steps': return stepsOf(repo, id, locale)
      default: return { model: m, objects: [...new Set(repo.occsIn(id).map(o => o.defId))].map(x => repo.get(x)), occurrences: repo.occsIn(id), connections: repo.cxosIn(id).map(c => ({ ...c, definition: repo.get(c.cxnId) })), issues: checkModel(repo, id).map(({ fixes, ...i }) => i) }
    }
  })
  app.post('/api/databases/:db/query', async req => { const q = body(req).query as Query | undefined; if (!q || typeof q.type !== 'string' || !Array.isArray(q.hops)) throw new Refused(400, 'The query needs a type and hops'); return runQuery(db(req).viewFor(who(req)).repo, q) })
  app.get('/api/databases/:db/issues', async req => checkRepository(db(req).viewFor(who(req)).repo).map(({ fixes, ...i }) => i))
  app.get('/api/databases/:db/reports/:id', async (req, reply) => {
    const r = reports.find(x => x.id === param(req, 'id'))
    if (!r) throw new Refused(404, 'This report does not exist')
    const sheets = r.build({ repo: db(req).viewFor(who(req)).repo, locale: 'en', modelIds: [] })
    return (req.query as { format?: string }).format === 'xlsx' ? reply.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('content-disposition', `attachment; filename="${r.id}.xlsx"`).send(Buffer.from(toXlsx(sheets))) : sheets
  })
  app.get('/api/databases/:db/export', async (req, reply) => {
    const d = db(req), { repo } = d.viewFor(who(req)), name = String(store.get('SELECT name FROM databases WHERE id = ?', d.id)!.name)
    const aml = (req.query as { format?: string }).format === 'aml'
    return reply.header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}.${aml ? 'xml' : 'pdb.json'}`).type(aml ? 'application/xml' : 'application/json').send(aml ? exportAml(repo, { database: name }) : JSON.stringify(toDump(name, repo.all())))
  })
  /** Consistent copy of everything on this server, taken while it keeps running. */
  app.get('/api/backup', async (req, reply) => {
    admin(req)
    const {file, cleanup} = await stageBackup(store.db, tmpdir())
    if (reply.raw.destroyed) { cleanup(); return }
    const stream = createReadStream(file)
    reply.raw.once('close', () => stream.destroy())
    stream.once('close', () => {
      try { cleanup() } catch (error) { app.log.error(error, 'Temporary backup cleanup failed') }
    })
    return reply.type('application/vnd.sqlite3')
      .header('content-disposition', 'attachment; filename="process-designer-' + new Date().toISOString().slice(0, 10) + '.db"')
      .send(stream)
  })
  app.all('/api/*', async () => { throw new Refused(404, 'Unknown address') })

  // ---- live connection -------------------------------------------------------------------------------------------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024, perMessageDeflate: { threshold: 4096, zlibDeflateOptions: { level: 3 } } })
  const sockets = new Set<{ ws: WebSocket; c: Connection; alive: boolean; user: string; key: string; db: LiveDatabase }>()
  app.server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const refuse = (status: string) => { socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); socket.destroy() }
    try {
      const url = new URL(req.url ?? '', 'http://x')
      const dbId = /^\/api\/databases\/([\w-]+)\/live$/.exec(url.pathname)?.[1]
      if (!dbId) return refuse('404 Not Found')
      if (!req.headers.origin || !sameOrigin(req.headers.origin, req.headers.host)) return refuse('403 Forbidden')
      const token = cookie(req.headers.cookie), user = token && accounts.session(token)
      if (!token || !user) return refuse('401 Unauthorized')
      const d = database(dbId), w = accounts.who(user), a = d.access(w)
      if (!d.repo.ofKind('group').some(g => atLeast(a.folder(g.id), 'read'))) return refuse('404 Not Found')
      wss.handleUpgrade(req, socket, head, ws => connect(ws, d, w, accounts.sessionKey(token), url.searchParams.get('since')))
    } catch { refuse('404 Not Found') }
  })
  const connect = (ws: WebSocket, d: LiveDatabase, w: Who, key: string, since: string | null) => {
    const c: Connection = { id: randomUUID(), who: w, presence: {}, send: m => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)) }, close: reason => { d.leave(c); ws.close(4000, reason) } }
    const entry = { ws, c, alive: true, user: w.id, key, db: d }
    sockets.add(entry)
    d.join(c, since && /^\d+$/.test(since) ? Number(since) : undefined)
    ws.on('pong', () => { entry.alive = true })
    ws.on('close', () => { sockets.delete(entry); d.leave(c) })
    ws.on('error', () => ws.terminate())
    ws.on('message', raw => {
      if (ws.readyState !== ws.OPEN) return
      let m: { t?: string; tx?: { id?: unknown; label?: unknown; ops?: unknown }; [k: string]: unknown }
      try { m = JSON.parse(String(raw)) } catch { return ws.close(1007) }
      entry.alive = true
      if (m.t === 'tx') {
        if (!accounts.sessionActive(key, w.id)) return c.close('Sign in again to edit this database')
        const id = text(m.tx?.id)
        if (!/^[\w-]{8,80}$/.test(id)) return ws.close(1008)
        try { const r = d.commit(c.who, { id, label: text(m.tx?.label) || 'Change', ops: m.tx?.ops as Op[] }); if (!r.fresh) c.send({ t: 'ack', id }) }
        catch (e) {
          const known = e instanceof Refused || e instanceof AccessDenied || e instanceof InvalidData || e instanceof DanglingReference || e instanceof RepoError
          if (!known) console.error(e)
          c.send({ t: 'reject', id, error: known ? (e as Error).message : 'The server could not store this change' })
        }
      } else if (m.t === 'presence') {
        const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
        const x = n(m.x), y = n(m.y)
        c.presence = { ...(typeof m.modelId === 'string' ? { modelId: m.modelId.slice(0, 80) } : {}), selection: Array.isArray(m.selection) ? m.selection.filter((s): s is string => typeof s === 'string').slice(0, 50) : [], ...(x !== undefined && y !== undefined ? { x, y } : {}) }
        d.peers()
      } else if (m.t === 'ping') c.send({ t: 'pong' })
    })
  }
  accounts.onSessionClosed = key => {
    for (const s of sockets) if (s.key === key) s.c.close('You signed out')
  }
  accounts.onChange = userId => {
    const dbs = new Set<LiveDatabase>()
    for (const s of [...sockets]) {
      if (userId && s.user !== userId) continue
      const u = accounts.byId(s.user)
      if (!u?.active) { s.c.close('Your account was closed'); continue }
      if (!accounts.sessionActive(s.key, s.user)) { s.c.close('Sign in again'); continue }
      s.c.who = accounts.who(u); dbs.add(s.db)
    }
    for (const d of dbs) d.refresh()
  }
  const beat = setInterval(() => {
    for (const s of sockets) {
      if (!s.alive) { s.ws.terminate(); continue }
      if (!accounts.sessionActive(s.key, s.user)) { s.c.close('Sign in again'); continue }
      s.alive = false
      s.ws.ping()
    }
  }, 30_000)
  beat.unref()

  // ---- web application -------------------------------------------------------------------------------------------
  if (config.webRoot && existsSync(join(config.webRoot, 'index.html'))) {
    await app.register(files, { root: config.webRoot, wildcard: false, setHeaders: (res, path) => { res.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache') } })
    app.setNotFoundHandler((req, reply) => (req.method === 'GET' && !/\.\w+$/.test(req.url.split('?')[0]!) ? reply.sendFile('index.html') : reply.status(404).send({ error: 'Not found' })))
  }
  app.addHook('preClose', async () => { clearInterval(beat); for (const s of sockets) s.ws.terminate(); wss.close() })
  app.addHook('onClose', async () => { store.close() })
  return Object.assign(app as unknown as FastifyInstance, { store })
}
