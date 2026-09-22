import { expect, test } from '@playwright/test'

test('controller previews and imports reporting evidence once without changing publication', async ({ page }) => {
  await page.goto('/period-governance')
  const recovery = page.getByRole('region', { name: 'Reporting archive recovery' })
  await expect(recovery.getByRole('button', { name: 'Export selected reporting state' })).toBeDisabled()
  await page.getByLabel('Reporting role').selectOption('Finance Controller')
  await recovery.getByRole('button', { name: 'Export selected reporting state' }).click()
  await expect(page.getByLabel('Reporting import preview')).toContainText('verified for import')
  await recovery.getByRole('button', { name: 'Import verified reporting evidence' }).click()
  await expect(page.getByRole('status')).toContainText('without rewriting publication history')
  await expect(recovery.getByRole('list', { name: 'Reporting archive import history' })).toContainText('2026-07')
  await expect(page.getByLabel('Reporting import preview')).toContainText('import blocked')
  await page.reload()
  await expect(page.getByRole('region', { name: 'Selected publication detail' })).toContainText('FS-2026-07-R01')
  await expect(recovery.getByRole('list', { name: 'Reporting archive import history' })).toContainText('2026-07')
})
