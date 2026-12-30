import { expect, test } from '@playwright/test'
import { find, newDatabase, open, saved, stored, symbol, watch } from './helpers.ts'

test('checks point to the problem and repair it', async ({ page, request }) => {
  const db = await newDatabase(request, 'empty')
  await open(page, db); await page.keyboard.press('Alt+n')
  await page.getByRole('dialog').getByLabel('Name').fill('Flawed'); await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /Start with an event/ }).click(); await page.keyboard.type('Begin'); await page.keyboard.press('Tab'); await page.keyboard.type('Do it'); await page.keyboard.press('Enter')
  await page.locator('.statusbar button').first().click()
  await expect(page.locator('.bottom')).toContainText('Do it')
  const rows = page.locator('.bottom-body .issue'), n = await rows.count()
  expect(n).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Add end event' }).click()
  await expect.poll(() => rows.count()).toBeLessThan(n); await expect(page.locator('.canvas .node')).toHaveCount(3)
})

test('simulation compares two staffing levels', async ({ page, request }) => {
  const problems = watch(page), db = await newDatabase(request)
  await open(page, db, 'Handle customer order')
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByLabel('Cases a day').fill('60'); await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.locator('.sim .tile').first()).toContainText('Typical time per case')
  await expect(page.locator('.canvas .heat, .canvas [class*=heat]').first()).toBeVisible()
  await page.getByLabel(/^People: /).first().fill('9'); await page.getByRole('button', { name: 'Run again' }).click()
  await expect(page.locator('.sim .tiles')).toContainText(/before/)
  expect(problems).toEqual([])
})

test('queries, reports, impact and duplicates', async ({ page, request }) => {
  const problems = watch(page), db = await newDatabase(request)
  await page.goto(`/d/${db}/analysis/query`)
  for (const b of await page.locator('.query-list button').all()) { await b.click(); await expect(page.locator('.page-foot')).toContainText(/row/) }
  await page.getByLabel('Start with').selectOption({ label: 'Application systems' })
  await expect(page.locator('.data-table tbody')).toContainText('ERP')
  await page.goto(`/d/${db}/analysis/reports`)
  for (const b of await page.locator('.query-list button').all()) { await b.click(); await expect(page.locator('.data-table, .empty').first()).toBeVisible() }
  await page.goto(`/d/${db}/analysis/duplicates`); await expect(page.locator('.page-main')).toContainText(/similar|duplicate/i)
  await page.goto(`/d/${db}/catalogue/application`)
  await page.locator('.data-table tbody tr', { hasText: 'ERP' }).first().click()
  await expect(page.locator('.inspector')).toContainText('ERP')
  expect(problems).toEqual([])
})

test('a matrix cell states a relationship, without a diagram', async ({ page, request }) => {
  const db = await newDatabase(request)
  await open(page, db, 'Order to cash responsibilities')
  const before = (await stored(request, db)).countKind('cxn'), empty = page.getByRole('gridcell').filter({ hasNotText: /\S/ }).filter({ hasNot: page.locator('svg') }).first()
  await empty.click(); await saved(page)
  await expect.poll(async () => (await stored(request, db)).countKind('cxn')).toBe(before + 1)
  await page.keyboard.press('Control+z'); await saved(page)
  await expect.poll(async () => (await stored(request, db)).countKind('cxn')).toBe(before)
})

test('merges duplicates and generates a model from the repository', async ({ page, request }) => {
  const db = await newDatabase(request)
  await page.goto(`/d/${db}/catalogue/role`)
  await page.getByRole('button', { name: 'Role', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Name').fill('Sales-clerk'); await page.getByRole('dialog').getByRole('button', { name: 'Create object' }).click()
  await saved(page)
  await page.goto(`/d/${db}/analysis/duplicates`)
  await page.locator('.duplicates, .page-main').getByRole('button', { name: /Merge|Consolidate/ }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Merge into one' }).click(); await saved(page)
  const repo = await stored(request, db)
  expect(find(repo, 'Sales-clerk').length + find(repo, 'Sales clerk').length).toBe(1)
  await open(page, db, 'ERP structure')
  await symbol(page, 'ERP').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Generate a model from it…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Generate' }).click()
  await expect(page.getByRole('tab', { name: /^ERP: / })).toBeVisible(); await expect(symbol(page, 'ERP')).toBeVisible()
})
