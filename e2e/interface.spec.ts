import { expect, test } from '@playwright/test'
import { find, newDatabase, newModel, open, saved, stored, symbol, watch } from './helpers.ts'

test('Arabic names are stored per language and shown right to left', async ({ page, request }) => {
  const db = await newDatabase(request)
  await open(page, db, 'Workshop sketch')
  await page.getByLabel('Language of texts').selectOption('ar')
  await symbol(page, 'Web shop').dblclick(); await page.keyboard.type('متجر إلكتروني'); await page.keyboard.press('Enter')
  await expect(symbol(page, 'متجر إلكتروني')).toBeVisible()
  await saved(page)
  expect(find(await stored(request, db), 'Web shop')[0]).toMatchObject({ attrs: { name: { en: 'Web shop', ar: 'متجر إلكتروني' } } })
  await page.getByLabel('Language of texts').selectOption('en')
  await expect(symbol(page, 'Web shop')).toBeVisible()
})

test('appearance can be changed and is remembered', async ({ page, request }) => {
  const db = await newDatabase(request, 'empty'); await open(page, db)
  await page.keyboard.press('Control+k'); await page.keyboard.type('Dark appearance'); await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark'); await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('the command palette finds models and objects', async ({ page, request }) => {
  const db = await newDatabase(request); await open(page, db)
  await page.keyboard.press('Control+k'); await page.keyboard.type('organisation ch'); await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'Organisation chart' })).toBeVisible()
})

test('a phone can read a published process', async ({ page, request }) => {
  const problems = watch(page), db = await newDatabase(request)
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto(`/p/${db}`)
  await expect(page.locator('.portal-start')).toBeVisible()
  await page.getByRole('button', { name: 'Contents' }).click(); await page.getByRole('link', { name: 'Organisation chart' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Organisation chart' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(problems).toEqual([])
})

test('every model type can be created and drawn in', async ({ page, request }) => {
  test.setTimeout(60_000)
  const problems = watch(page), db = await newDatabase(request, 'empty'); await open(page, db)
  await page.keyboard.press('Alt+n')
  const names = await page.getByRole('dialog').getByRole('radio').evaluateAll(l => l.map(e => e.querySelector('strong')?.textContent ?? '')); await page.keyboard.press('Escape')
  expect(names.length).toBeGreaterThan(20)
  for (const [i, n] of names.entries()) {
    if (/matrix/i.test(n)) continue
    await newModel(page, `Model ${i} x`, n)
    await page.locator('.empty-model button').first().click()
    await expect(page.locator('.canvas .node')).toHaveCount(1); await page.keyboard.press('Escape')
  }
  await saved(page)
  expect((await stored(request, db)).countKind('occ')).toBeGreaterThan(20); expect(problems).toEqual([])
})

test('pages have no unnamed buttons or fields', async ({ page, request }) => {
  const db = await newDatabase(request)
  const id = (await (await request.get(`/api/databases/${db}/models`)).json() as { id: string; name: string }[]).find(m => m.name === 'Handle customer order')!.id
  for (const at of ['', `/m/${id}`, '/catalogue/role', '/analysis/query', '/analysis/reports', '/checks', '/versions', '/reviews', '/settings/rights', '/settings/checks', '/settings/templates']) {
    await page.goto(`/d/${db}${at}`); await expect(page.locator('.spinner')).toHaveCount(0); await page.waitForTimeout(150)
    const bad = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, a[href], input:not([hidden]), select, textarea')].filter(e => {
      const labelled = (e as HTMLInputElement).labels?.length || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.textContent?.trim() || e.title
      return !labelled && e.offsetParent && !e.closest('[aria-hidden=true]')
    }).map(e => e.outerHTML.slice(0, 160)))
    expect(bad, at).toEqual([])
  }
})
