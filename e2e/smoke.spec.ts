import { expect, test } from '@playwright/test'

test('LedgerSpring exposes its primary domain workflow', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('LedgerSpring')
  await expect(page.getByRole('heading', { level: 1, name: 'Available liquidity' })).toBeVisible()
  await page.getByRole('button', { name: 'payments' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Payment approvals' })).toBeVisible()
})
