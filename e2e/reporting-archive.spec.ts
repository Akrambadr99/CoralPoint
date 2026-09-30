import { expect, test } from '@playwright/test'

test('controller previews and imports reporting evidence once without changing publication', async ({ page }) => {
  await page.goto('/period-governance')
  const recovery = page.getByRole('region', { name: 'Reporting archive recovery' })
  await expect(recovery.getByRole('button', { name: 'Export selected reporting state' })).toBeDisabled()
  await page.getByLabel('Reporting role').selectOption('Finance Controller')
  await recovery.getByRole('button', { name: 'Export selected reporting state' }).click()
  await expect(page.getByLabel('Reporting import preview')).toContainText('verified for import')
  const href = await recovery.getByRole('link', { name: 'Download reporting archive' }).getAttribute('href')
  if (!href) throw new Error('Archive download missing')
  const saved = decodeURIComponent(href.slice(href.indexOf(',') + 1))
  const invalid = JSON.parse(saved) as { periodId: string; period: { currentReference: string }; records: { distributionPackages: unknown[]; distributionAttempts: unknown[]; distributionReceipts: unknown[] } }
  const publicationReference = invalid.period.currentReference
  invalid.records.distributionPackages.push({ id: 'package-invalid', periodId: invalid.periodId, publicationReference })
  invalid.records.distributionAttempts.push({ id: 'failed-attempt', packageId: 'package-invalid', publicationReference, audience: 'Regulator', outcome: 'failed' })
  invalid.records.distributionReceipts.push({ id: 'invalid-receipt', attemptId: 'failed-attempt', packageId: 'package-invalid', publicationReference, audience: 'Regulator' })
  await recovery.getByLabel('Import reporting archive').setInputFiles({ name: 'failed-receipt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) })
  await expect(recovery.getByRole('alert')).toContainText('requires a received attempt')
  await expect(recovery.getByRole('button', { name: 'Import verified reporting evidence' })).toBeDisabled()
  await recovery.getByLabel('Import reporting archive').setInputFiles({ name: 'verified.json', mimeType: 'application/json', buffer: Buffer.from(saved) })
  await recovery.getByRole('button', { name: 'Import verified reporting evidence' }).click()
  await expect(page.getByRole('status')).toContainText('without rewriting publication history')
  await expect(recovery.getByRole('list', { name: 'Reporting archive import history' })).toContainText('2026-07')
  await expect(page.getByLabel('Reporting import preview')).toContainText('import blocked')
  await page.reload()
  await expect(page.getByRole('region', { name: 'Selected publication detail' })).toContainText('FS-2026-07-R01')
  await expect(recovery.getByRole('list', { name: 'Reporting archive import history' })).toContainText('2026-07')
})
