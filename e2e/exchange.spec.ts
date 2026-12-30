import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { parseCsv, parseXlsx, toCsv } from '../packages/core/src/index.ts'
import { drag, find, middle, newDatabase, open, saved, stored, symbol, watch } from './helpers.ts'

async function exported(page: Page, format: string): Promise<{ name: string; data: Buffer }> {
  await page.getByRole('button', { name: 'Model', exact: true }).click(); await page.getByRole('menuitem', { name: 'Export…' }).click()
  await page.getByRole('radio', { name: format }).check()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Export' }).click()])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  return { name: d.suggestedFilename(), data: readFileSync((await d.path())!) }
}
async function importing(page: Page, name: string, data: Buffer | string): Promise<void> {
  await page.keyboard.press('Control+k'); await page.keyboard.type('Import file'); await page.keyboard.press('Enter')
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data as string) })
  await expect(page.getByRole('dialog')).toContainText(name)
}
const go = async (page: Page) => { await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click(); await expect(page.getByRole('dialog')).toHaveCount(0); await saved(page) }

test('exports a process in every format', async ({ page, request }) => {
  const problems = watch(page), db = await newDatabase(request)
  await open(page, db, 'Handle customer order')
  const png = await exported(page, 'Picture (PNG)')
  expect(png.name).toBe('Handle customer order.png'); expect(png.data.subarray(1, 4).toString()).toBe('PNG'); expect(png.data.readUInt32BE(16)).toBeGreaterThan(800); expect(png.data.length).toBeGreaterThan(60_000)
  const svg = (await exported(page, 'Drawing (SVG)')).data.toString()
  expect(svg).toContain('<svg'); expect(svg).toContain('@font-face')
  const aml = (await exported(page, 'ARIS XML (AML)')).data.toString()
  expect(aml).toContain('<!DOCTYPE AML'); expect(aml).toContain('MT_EEPC'); expect(aml).toContain('Check credit limit')
  const steps = parseXlsx(new Uint8Array((await exported(page, 'Steps (Excel)')).data))[0]!.rows
  expect(steps.some(r => r.includes('Check credit limit') && r.some(c => String(c).includes('Credit controller')))).toBe(true)
  const manual = (await exported(page, 'Process manual (HTML)')).data.toString()
  expect(manual).toContain('Handle customer order'); expect(manual).not.toContain('<script')
  expect(JSON.parse((await exported(page, 'Process Designer file')).data.toString())).toHaveProperty('entities')
  await open(page, db, 'Purchase to pay')
  expect((await exported(page, 'BPMN 2.0')).data.toString()).toContain('http://www.omg.org/spec/BPMN/20100524/MODEL')
  expect(problems).toEqual([])
})

test('moves a process to another database as ARIS XML', async ({ page, request }) => {
  const from = await newDatabase(request), to = await newDatabase(request, 'empty')
  await open(page, from, 'Handle customer order')
  const aml = await exported(page, 'ARIS XML (AML)')
  await open(page, to); await importing(page, aml.name, aml.data)
  await expect(page.getByRole('dialog')).toContainText('ARIS XML: 1 model')
  await go(page)
  await expect(symbol(page, 'Check credit limit')).toBeVisible()
  const a = await stored(request, from), b = await stored(request, to), m = find(a, 'Handle customer order', 'model')[0]!, n = find(b, 'Handle customer order', 'model')[0]!
  expect(b.occsIn(n.id)).toHaveLength(a.occsIn(m.id).length); expect(b.cxosIn(n.id)).toHaveLength(a.cxosIn(m.id).length)
})

test('reads a BPMN file from another tool and recognises known names', async ({ page, request }) => {
  const db = await newDatabase(request)
  const bpmn = `<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" targetNamespace="x"><process id="P" name="Returns"><laneSet><lane id="L" name="Sales clerk"><flowNodeRef>S</flowNodeRef><flowNodeRef>T</flowNodeRef><flowNodeRef>E</flowNodeRef></lane></laneSet><startEvent id="S" name="Return received"/><userTask id="T" name="Check returned goods"/><endEvent id="E" name="Return closed"/><sequenceFlow id="a" sourceRef="S" targetRef="T"/><sequenceFlow id="b" sourceRef="T" targetRef="E"/></process></definitions>`
  await open(page, db); await importing(page, 'returns.bpmn', bpmn); await go(page)
  await expect(symbol(page, 'Check returned goods')).toBeVisible()
  await saved(page)
  const repo = await stored(request, db)
  expect(find(repo, 'Sales clerk')).toHaveLength(1)
  const xs = ['Return received', 'Check returned goods', 'Return closed'].map(n => repo.occsOfDef(find(repo, n)[0]!.id)[0]!.x)
  expect(xs).toEqual([...xs].sort((a, b) => a - b)); expect(new Set(xs).size).toBe(3)
})

test('objects go to a table and back', async ({ page, request }) => {
  const db = await newDatabase(request)
  await open(page, db, 'Organisation chart')
  const rows = parseXlsx(new Uint8Array((await exported(page, 'Objects (Excel)')).data))[0]!.rows
  const name = rows[0]!.indexOf('Name'), text = rows[0]!.indexOf('Description'), row = rows.find(r => r[name] === 'Sales clerk')!
  expect(name).toBeGreaterThanOrEqual(0); expect(text).toBeGreaterThanOrEqual(0)
  row[text] = 'Handles orders, "quotes" and; returns'
  const csv = toCsv(rows); expect(parseCsv(csv)[0]).toEqual(rows[0])
  await importing(page, 'objects.csv', csv); await go(page)
  const def = find(await stored(request, db), 'Sales clerk')
  expect(def).toHaveLength(1); expect(def[0]).toMatchObject({ attrs: { description: { en: 'Handles orders, "quotes" and; returns' } } })
})

test('says what is wrong with an unreadable file', async ({ page, request }) => {
  const db = await newDatabase(request, 'empty'); await open(page, db)
  await page.keyboard.press('Control+k'); await page.keyboard.type('Import file'); await page.keyboard.press('Enter')
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name: 'broken.xml', mimeType: 'text/xml', buffer: Buffer.from('<AML><Group') })
  await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByRole('dialog').getByRole('button', { name: 'Import' })).toBeDisabled()
})

test('prints one model on one page', async ({ page, request }) => {
  const db = await newDatabase(request)
  await page.addInitScript(() => { const w = window as unknown as { printed: string[] }; w.printed = []; const add = (f: HTMLIFrameElement) => f.addEventListener('load', () => { const c = f.contentWindow!; c.print = () => { w.printed.push(c.document.documentElement.outerHTML) } }, { capture: true }); new MutationObserver(l => { for (const m of l) for (const n of m.addedNodes) if (n instanceof HTMLIFrameElement) add(n) }).observe(document, { childList: true, subtree: true }) })
  await open(page, db, 'Handle customer order')
  await page.keyboard.press('Control+p')
  await page.getByRole('dialog').getByRole('button', { name: 'Print', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: string[] }).printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as unknown as { printed: string[] }).printed[0]!)
  expect(html.match(/<section>/g)).toHaveLength(1); expect(html).toContain('Check credit limit')
})

test('converts an EPC to BPMN on the same objects', async ({ page, request }) => {
  const db = await newDatabase(request)
  await open(page, db, 'Handle customer order')
  await page.getByRole('button', { name: 'Model', exact: true }).click(); await page.getByRole('menuitem', { name: 'Convert to BPMN…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Convert' }).click()
  await expect(page.getByRole('tab', { name: 'Handle customer order (BPMN)' })).toBeVisible()
  await expect(symbol(page, 'Check credit limit')).toBeVisible(); await saved(page)
  const repo = await stored(request, db)
  expect(find(repo, 'Confirm order').filter(o => o.kind === 'obj' && o.type === 'function')).toHaveLength(1)
  const p = await middle(symbol(page, 'Confirm order')); await drag(page, p, { x: p.x + 30, y: p.y })
})
