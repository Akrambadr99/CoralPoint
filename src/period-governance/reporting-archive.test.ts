import { expect, it } from 'vitest'
import { BrowserReportingPersistence, exportReportingState, importReportingState, initialReportingCalendarState, parseReportingStateArchive, prepareReportingDistributionPackage, previewReportingStateImport, recordDistributionAttempt } from './reporting-amendment-domain'

it('round-trips publication evidence without recreating attempts or resolving outstanding audiences', () => {
  const packaged = prepareReportingDistributionPackage(initialReportingCalendarState, { id: 'package-1', expectedRevision: 0, role: 'Finance Controller', publicationReference: 'FS-2026-07-R01', preparedBy: 'controller', preparedOn: '2026-10-26' })
  const failed = recordDistributionAttempt(packaged, { id: 'attempt-1', expectedRevision: packaged.revision, role: 'Finance Controller', packageId: 'package-1', audience: 'Regulator', outcome: 'failed', evidenceReference: 'HANDOFF-1', failureReason: 'Recipient desk unavailable.', retryOf: null, attemptedBy: 'controller', attemptedOn: '2026-10-27' })
  const archive = exportReportingState(failed, { id: 'archive-1', periodId: '2026-07', role: 'Finance Controller', createdOn: '2026-10-29' })
  expect(archive).toMatchObject({ schemaVersion: 1, sourceRevision: failed.revision, records: { distributionAttempts: [{ id: 'attempt-1', outcome: 'failed' }] } })
  expect(parseReportingStateArchive(JSON.stringify(archive))).toEqual(archive)
  expect(() => parseReportingStateArchive(JSON.stringify({ ...archive, schemaVersion: 2 }))).toThrow('Unsupported')
  const damaged = structuredClone(failed)
  damaged.distributionAttempts = []
  expect(previewReportingStateImport(damaged, archive, '2026-07').ready).toBe(true)
  const imported = importReportingState(damaged, archive, { id: 'import-1', expectedRevision: damaged.revision, role: 'Finance Controller', periodId: '2026-07', importedBy: 'controller', importedOn: '2026-10-29' })
  expect(imported.distributionAttempts).toEqual(failed.distributionAttempts)
  expect(imported.publications).toEqual(failed.publications)
  expect(imported.archiveImports).toMatchObject([{ archiveId: 'archive-1', immutable: true }])
  expect(importReportingState(imported, archive, { id: 'import-1', expectedRevision: imported.revision, role: 'Finance Controller', periodId: '2026-07', importedBy: 'controller', importedOn: '2026-10-29' })).toBe(imported)
  expect(() => importReportingState(damaged, archive, { id: 'forbidden', expectedRevision: damaged.revision, role: 'Reporting Analyst', periodId: '2026-07', importedBy: 'analyst', importedOn: '2026-10-29' })).toThrow('controller')
  expect(previewReportingStateImport(imported, { ...archive, id: 'archive-2' }, '2026-07').ready).toBe(false)
})

it('rejects incompatible and conflicting history without a partial reporting import', () => {
  const state = structuredClone(initialReportingCalendarState)
  const archive = exportReportingState(state, { id: 'archive-1', periodId: '2026-07', role: 'Finance Controller', createdOn: '2026-10-29' })
  archive.records.publications[0]!.accountRevision += 1
  expect(previewReportingStateImport(state, archive, '2026-07').reasons).toContain(`Existing publications record ${archive.records.publications[0]!.id} conflicts with the archive.`)
  expect(() => importReportingState(state, archive, { id: 'import-1', expectedRevision: 0, role: 'Finance Controller', periodId: '2026-07', importedBy: 'controller', importedOn: '2026-10-29' })).toThrow('conflicts')
  expect(state).toEqual(initialReportingCalendarState)
  const old = structuredClone(initialReportingCalendarState) as unknown as Record<string, unknown>
  delete old['archiveImports']
  expect(new BrowserReportingPersistence({ getItem: () => JSON.stringify(old), setItem: () => undefined }).load()?.archiveImports).toEqual([])
})

it('cannot import a receipt against failed delivery or another publication audience', () => {
  const packaged = prepareReportingDistributionPackage(initialReportingCalendarState, { id: 'package-receipt', expectedRevision: 0, role: 'Finance Controller', publicationReference: 'FS-2026-07-R01', preparedBy: 'controller', preparedOn: '2026-10-26' })
  const state = recordDistributionAttempt(packaged, { id: 'attempt-receipt', expectedRevision: packaged.revision, role: 'Finance Controller', packageId: 'package-receipt', audience: 'Regulator', outcome: 'received', evidenceReference: 'HANDOFF-1', failureReason: '', retryOf: null, attemptedBy: 'controller', attemptedOn: '2026-10-27' })
  const archive = exportReportingState(state, { id: 'archive-receipt', periodId: '2026-07', role: 'Finance Controller', createdOn: '2026-10-29' })
  archive.records.distributionReceipts.push({ id: 'receipt-1', attemptId: 'attempt-receipt', packageId: 'package-receipt', publicationReference: 'FS-2026-07-R01', audience: 'Regulator', reference: 'SIGNED-1', acknowledgedBy: 'regulator', acknowledgedOn: '2026-10-28', immutable: true })
  const damaged = structuredClone(state)
  damaged.distributionAttempts = []
  const before = structuredClone(damaged)
  const command = { id: 'import-receipt', expectedRevision: damaged.revision, role: 'Finance Controller' as const, periodId: '2026-07', importedBy: 'controller', importedOn: '2026-10-29' }
  for (const change of [{ outcome: 'failed' as const }, { publicationReference: 'OTHER-PUBLICATION' }]) {
    const invalid = structuredClone(archive)
    Object.assign(invalid.records.distributionAttempts[0]!, change)
    expect(() => importReportingState(damaged, invalid, command)).toThrow('exact publication and audience')
    expect(damaged).toEqual(before)
  }
  const wrongAudience = structuredClone(archive)
  wrongAudience.records.distributionReceipts[0]!.audience = 'Board'
  expect(() => importReportingState(damaged, wrongAudience, command)).toThrow('exact publication and audience')
  const restored = importReportingState(damaged, archive, command)
  expect(restored.distributionReceipts).toEqual(archive.records.distributionReceipts)
  expect(restored.distributionAttempts).toEqual(state.distributionAttempts)
})
