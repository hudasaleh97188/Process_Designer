import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { Role, Who } from '@pd/core'
import type { Row, Store } from './store.ts'

export interface User { id: string; login: string; name: string; role: Role; active: boolean; createdAt: number; lastSeen: number | null }
export class Refused extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status } }

const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const derive = (password: string, salt: Buffer): Promise<Buffer> => new Promise((ok, no) => scrypt(password.normalize('NFKC'), salt, 32, COST, (e, k) => (e ? no(e) : ok(k))))
export async function hashPassword(password: string): Promise<string> { const salt = randomBytes(16); return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}` }
export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [, salt, hash] = stored.split('$')
  return timingSafeEqual(await derive(password, Buffer.from(salt!, 'base64')), Buffer.from(hash!, 'base64'))
}
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const SESSION = 1000 * 60 * 60 * 24 * 14
const roles: readonly string[] = ['admin', 'designer', 'viewer']

export function checkNewPassword(p: unknown): string {
  if (typeof p !== 'string' || p.length < 10) throw new Refused(400, 'The password needs at least 10 characters')
  if (p.length > 500) throw new Refused(400, 'The password is too long')
  return p
}
const line = (v: unknown, what: string, max = 100): string => { if (typeof v !== 'string' || !v.trim() || v.length > max) throw new Refused(400, `${what} is missing or too long`); return v.trim() }

/** Slows down guessing. Counts failures per account and per address. */
class Throttle {
  private hits = new Map<string, { n: number; until: number; last: number }>()
  check(keys: string[], now = Date.now()): void { for (const k of keys) { const h = this.hits.get(k); if (h && h.until > now) throw new Refused(429, `Too many attempts. Try again in ${Math.ceil((h.until - now) / 1000)} seconds`) } }
  fail(key: string, free: number, now = Date.now()): void {
    const h = this.hits.get(key), n = (h && now - h.last < 3_600_000 ? h.n : 0) + 1
    this.hits.set(key, { n, last: now, until: n >= free ? now + Math.min(900_000, 2 ** (n - free) * 5000) : 0 })
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (now - v.last > 3_600_000) this.hits.delete(k)
  }
  clear(key: string): void { this.hits.delete(key) }
}

export class Accounts {
  private store: Store
  private throttle = new Throttle()
  private dummy = hashPassword(randomBytes(12).toString('hex'))
  /** Called when rights or accounts change, so that open connections can be updated. */
  onChange: (userId?: string) => void = () => {}
  onSessionClosed: (key: string) => void = () => {}
  constructor(store: Store) { this.store = store }

  private user(r: Row | undefined): User | undefined { return r && { id: r.id as string, login: r.login as string, name: r.name as string, role: r.role as Role, active: !!r.active, createdAt: r.created_at as number, lastSeen: r.last_seen as number | null } }
  count(): number { return this.store.get('SELECT count(*) AS n FROM users')!.n as number }
  users(): User[] { return this.store.all('SELECT * FROM users ORDER BY name COLLATE NOCASE').map(r => this.user(r)!) }
  byId(id: string): User | undefined { return this.user(this.store.get('SELECT * FROM users WHERE id = ?', id)) }
  who(u: User): Who { return { id: u.id, name: u.name, role: u.role, teams: this.store.all('SELECT team_id FROM team_members WHERE user_id = ?', u.id).map(r => r.team_id as string) } }

  async create(a: { login?: unknown; name?: unknown; role?: unknown; password?: unknown }): Promise<User> {
    const login = line(a.login, 'The user name'), name = line(a.name, 'The name')
    if (!/^[\p{L}\p{N}._@+-]+$/u.test(login)) throw new Refused(400, 'The user name may contain letters, digits and . _ @ + -')
    if (!roles.includes(a.role as string)) throw new Refused(400, 'Unknown role')
    const hash = await hashPassword(checkNewPassword(a.password))
    if (this.store.get('SELECT 1 FROM users WHERE login = ?', login)) throw new Refused(409, 'This user name is taken')
    const id = randomUUID()
    this.store.run('INSERT INTO users (id, login, name, role, password, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, login, name, a.role as string, hash, Date.now())
    return this.byId(id)!
  }
  async update(id: string, a: { name?: unknown; role?: unknown; active?: unknown; password?: unknown }): Promise<User> {
    const u = this.byId(id)
    if (!u) throw new Refused(404, 'This user does not exist')
    const hash = a.password !== undefined ? await hashPassword(checkNewPassword(a.password)) : undefined
    this.store.transaction(() => {
      if (a.name !== undefined) this.store.run('UPDATE users SET name = ? WHERE id = ?', line(a.name, 'The name'), id)
      if (a.role !== undefined) { if (!roles.includes(a.role as string)) throw new Refused(400, 'Unknown role'); this.store.run('UPDATE users SET role = ? WHERE id = ?', a.role as string, id) }
      if (a.active !== undefined) this.store.run('UPDATE users SET active = ? WHERE id = ?', a.active ? 1 : 0, id)
      if (hash) this.store.run('UPDATE users SET password = ? WHERE id = ?', hash, id)
      if (hash || a.active === false) this.store.run('DELETE FROM sessions WHERE user_id = ?', id)
      if (!this.store.get("SELECT 1 FROM users WHERE role = 'admin' AND active = 1")) throw new Refused(400, 'At least one active administrator is needed')
    })
    this.onChange(id)
    return this.byId(id)!
  }
  remove(id: string): void {
    this.store.transaction(() => {
      if (!this.store.run('DELETE FROM users WHERE id = ?', id)) throw new Refused(404, 'This user does not exist')
      this.store.run('DELETE FROM acl WHERE principal = ?', `user:${id}`)
      if (!this.store.get("SELECT 1 FROM users WHERE role = 'admin' AND active = 1")) throw new Refused(400, 'At least one active administrator is needed')
    })
    this.onChange(id)
  }

  // ---- teams -----------------------------------------------------------------------------------------------------
  teams(): { id: string; name: string; members: string[] }[] {
    const m = this.store.all('SELECT * FROM team_members')
    return this.store.all('SELECT * FROM teams ORDER BY name COLLATE NOCASE').map(t => ({ id: t.id as string, name: t.name as string, members: m.filter(x => x.team_id === t.id).map(x => x.user_id as string) }))
  }
  saveTeam(id: string | undefined, a: { name?: unknown; members?: unknown }): string {
    const key = id ?? randomUUID(), name = line(a.name, 'The name')
    if (!Array.isArray(a.members) || a.members.some(m => typeof m !== 'string')) throw new Refused(400, 'Members are missing')
    this.store.transaction(() => {
      if (this.store.get('SELECT 1 FROM teams WHERE name = ? AND id <> ?', name, key)) throw new Refused(409, 'A team with this name exists')
      if (id) { if (!this.store.run('UPDATE teams SET name = ? WHERE id = ?', name, id)) throw new Refused(404, 'This team does not exist') } else this.store.run('INSERT INTO teams (id, name) VALUES (?, ?)', key, name)
      this.store.run('DELETE FROM team_members WHERE team_id = ?', key)
      for (const m of new Set(a.members as string[])) if (this.byId(m)) this.store.run('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', key, m)
    })
    this.onChange()
    return key
  }
  removeTeam(id: string): void { this.store.transaction(() => { this.store.run('DELETE FROM teams WHERE id = ?', id); this.store.run('DELETE FROM acl WHERE principal = ?', `team:${id}`) }); this.onChange() }

  // ---- sessions and tokens ---------------------------------------------------------------------------------------
  async login(login: unknown, password: unknown, address: string): Promise<{ user: User; token: string }> {
    if (typeof login !== 'string' || typeof password !== 'string' || login.length > 200 || password.length > 500) throw new Refused(400, 'User name and password are needed')
    const keys = [`u:${login.toLowerCase()}`, `a:${address}`]
    this.throttle.check(keys)
    const r = this.store.get('SELECT * FROM users WHERE login = ?', login.trim())
    // The same work is done for unknown names, so that response times do not reveal which accounts exist.
    const ok = await checkPassword(password, (r?.password as string | undefined) ?? await this.dummy)
    if (!r || !ok || !r.active) { this.throttle.fail(keys[0]!, 5); this.throttle.fail(keys[1]!, 30); throw new Refused(401, 'User name or password is wrong') }
    this.throttle.clear(keys[0]!)
    const user = this.user(r)!
    return { user, token: this.open(user.id) }
  }
  open(userId: string): string {
    const token = randomBytes(32).toString('base64url'), now = Date.now()
    this.store.run('DELETE FROM sessions WHERE expires_at < ?', now)
    this.store.run('INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', digest(token), userId, now, now + SESSION)
    this.store.run('UPDATE users SET last_seen = ? WHERE id = ?', now, userId)
    return token
  }
  sessionKey(token: string): string { return digest(token) }
  sessionActive(key: string, userId: string): boolean {
    return !!this.store.get('SELECT 1 FROM sessions WHERE hash = ? AND user_id = ? AND expires_at > ?', key, userId, Date.now())
  }
  close(token: string): void {
    const key = this.sessionKey(token)
    this.store.run('DELETE FROM sessions WHERE hash = ?', key)
    this.onSessionClosed(key)
  }
  session(token: string): User | undefined {
    const h = digest(token), now = Date.now()
    const s = this.store.get('SELECT * FROM sessions WHERE hash = ? AND expires_at > ?', h, now)
    if (!s) return undefined
    // Sessions in use are extended once a day.
    if ((s.expires_at as number) - now < SESSION - 86_400_000) { this.store.run('UPDATE sessions SET expires_at = ? WHERE hash = ?', now + SESSION, h); this.store.run('UPDATE users SET last_seen = ? WHERE id = ?', now, s.user_id as string) }
    const u = this.byId(s.user_id as string)
    return u?.active ? u : undefined
  }
  async changePassword(user: User, current: unknown, next: unknown): Promise<void> {
    const r = this.store.get('SELECT password FROM users WHERE id = ?', user.id)!
    this.throttle.check([`p:${user.id}`])
    if (typeof current !== 'string' || !(await checkPassword(current, r.password as string))) { this.throttle.fail(`p:${user.id}`, 5); throw new Refused(400, 'The current password is wrong') }
    const hash = await hashPassword(checkNewPassword(next))
    this.store.transaction(() => { this.store.run('UPDATE users SET password = ? WHERE id = ?', hash, user.id); this.store.run('DELETE FROM sessions WHERE user_id = ?', user.id) })
    this.onChange(user.id)
  }
  tokens(userId: string) { return this.store.all('SELECT * FROM tokens WHERE user_id = ? ORDER BY created_at', userId).map(r => ({ id: r.id, name: r.name, readOnly: !!r.read_only, createdAt: r.created_at, lastUsed: r.last_used })) }
  createToken(userId: string, name: unknown, readOnly: boolean): { id: string; token: string } {
    const token = `pd_${randomBytes(30).toString('base64url')}`, id = randomUUID()
    this.store.run('INSERT INTO tokens (id, hash, user_id, name, read_only, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, digest(token), userId, line(name, 'The name'), readOnly ? 1 : 0, Date.now())
    return { id, token }
  }
  removeToken(userId: string, id: string): void { this.store.run('DELETE FROM tokens WHERE id = ? AND user_id = ?', id, userId) }
  byToken(token: string): { user: User; readOnly: boolean } | undefined {
    const r = this.store.get('SELECT * FROM tokens WHERE hash = ?', digest(token))
    const user = r && this.byId(r.user_id as string)
    if (!r || !user?.active) return undefined
    if (Date.now() - Number(r.last_used ?? 0) > 60_000) this.store.run('UPDATE tokens SET last_used = ? WHERE id = ?', Date.now(), r.id as string)
    return { user, readOnly: !!r.read_only }
  }
}
