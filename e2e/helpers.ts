import { expect, type APIRequestContext, type Browser, type Locator, type Page, type WebSocketRoute } from '@playwright/test'
import { nameOf, parseDump, Repo, type Entity, type Id } from '../packages/core/src/index.ts'

export const ADMIN = { login: 'dana', name: 'Dana Hill', password: 'correct-horse-9' }
const origin = () => ({ origin: `http://127.0.0.1:${process.env.E2E_PORT ?? 4390}` })
export async function call<T = Record<string, unknown>>(request: APIRequestContext, method: string, path: string, data?: unknown): Promise<T> {
  const r = await request.fetch(`/api${path}`, { method, headers: origin(), ...(data !== undefined ? { data } : {}) })
  if (!r.ok()) throw new Error(`${method} ${path}: ${r.status()} ${await r.text()}`)
  return (await r.json()) as T
}
let n = 0
export const unique = (s: string) => `${s} ${process.pid}-${++n}`
export async function newDatabase(request: APIRequestContext, source: 'sample' | 'empty' = 'sample', everyone = 'write'): Promise<string> {
  return (await call<{ id: string }>(request, 'POST', '/databases', { name: unique('Test'), source, everyone })).id
}
/** What the server has stored, as the model the application itself uses. */
export async function stored(request: APIRequestContext, db: string): Promise<Repo> {
  return new Repo(parseDump(await (await request.get(`/api/databases/${db}/export`)).text()).entities)
}
export const find = (repo: Repo, name: string, kind: Entity['kind'] = 'obj'): Entity[] => repo.ofKind(kind).filter(e => 'attrs' in e && nameOf(e) === name)

export async function open(page: Page, db: string, model?: string): Promise<void> {
  if (!model) { await page.goto(`/d/${db}`); await expect(page.getByRole('tree')).toBeVisible(); return }
  const list = await call<{ id: Id; name: string }[]>(page.request, 'GET', `/databases/${db}/models`)
  await page.goto(`/d/${db}/m/${list.find(m => m.name === model)!.id}`)
  await expect(page.locator('.inspector h2', { hasText: model }).or(page.locator('.model-tabs [aria-selected=true]', { hasText: model })).first()).toBeVisible()
}
export async function newModel(page: Page, name: string, type = 'Event-driven process chain (EPC)'): Promise<void> {
  await page.keyboard.press('Alt+n')
  const d = page.getByRole('dialog', { name: 'New model' })
  await d.getByRole('radio', { name: type }).click()
  await d.getByLabel('Name').fill(name)
  await d.getByRole('button', { name: 'Create model' }).click()
  await expect(page.getByRole('tab', { name })).toBeVisible()
}
const loose = (name: string) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')}(Open the detail model)?$`)
/** A symbol on the canvas. Long names are broken into lines, so white space is ignored. */
export const symbol = (page: Page, name: string): Locator => page.locator('.canvas .node', { has: page.locator('text') }).filter({ hasText: loose(name) })
export async function middle(l: Locator): Promise<{ x: number; y: number }> { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8): Promise<void> {
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps }); await page.mouse.move(to.x, to.y, { steps }); await page.mouse.up()
}
export async function port(page: Page, name: string, side: 'N' | 'E' | 'S' | 'W'): Promise<{ x: number; y: number }> {
  await symbol(page, name).hover()
  return middle(page.locator(`[data-part$=":${side}"][data-part^="port:"]`).first())
}
/** Fails the test when the page logs an error. */
export function watch(page: Page): string[] {
  const problems: string[] = []
  page.on('pageerror', e => problems.push(e.message)); page.on('console', m => { if (m.type() === 'error') problems.push(m.text()) })
  return problems
}
export const saved = (page: Page) => expect(page.locator('.sync .sr')).toHaveText('Saved')

/** Creates an account and returns a signed-in page for it. */
export async function person(browser: Browser, admin: APIRequestContext, name: string, role: 'designer' | 'viewer' | 'admin' = 'designer'): Promise<{ page: Page; id: string; login: string }> {
  const login = unique(name.split(' ')[0]!.toLowerCase()).replace(/\s/g, '-'), password = 'a-long-password'
  const u = await call<{ id: string }>(admin, 'POST', '/users', { login, name, role, password })
  const c = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 }, baseURL: origin().origin })
  await call(c.request, 'POST', '/login', { login, password })
  return { page: await c.newPage(), id: u.id, login }
}

/** Lets a test cut the live connection of a page. Call before the page opens. */
export async function connection(page: Page): Promise<{ cut: () => void; restore: () => void }> {
  let off = false; const open = new Set<WebSocketRoute>()
  await page.routeWebSocket(/\/live/, w => { if (off) { void w.close(); return } const s = w.connectToServer(); open.add(w); w.onMessage(m => s.send(m)); s.onMessage(m => w.send(m)) })
  return { cut: () => { off = true; for (const w of open) void w.close({ code: 1001 }); open.clear() }, restore: () => { off = false } }
}
