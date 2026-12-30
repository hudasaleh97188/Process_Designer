import { expect, test } from '@playwright/test'
import { ADMIN } from './helpers.ts'

test('first start creates the administrator and the example database', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Create the first account')).toBeVisible()
  await page.getByLabel('Your name').fill(ADMIN.name)
  await page.getByLabel('User name').fill(ADMIN.login)
  await page.getByLabel('Password').fill('short')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Create the first account')).toBeVisible()
  await page.getByLabel('Password').fill(ADMIN.password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('link', { name: /Example: Meridian Supplies/ })).toBeVisible()
  await page.context().storageState({ path: 'test-results/admin.json' })
})
