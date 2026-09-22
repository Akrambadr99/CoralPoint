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
