import { describe, expect, it } from 'vitest'
import { initialReportingCalendarState, requestStatementAmendment } from './ReportingAmendmentControl'

const command = { id: 'amend-1', expectedRevision: 0, role: 'Finance Controller' as const, periodId: '2026-07', proposedReference: 'FS-2026-07-R02', affectedAudiences: ['Regulator'], reason: 'Regulatory classification requires corrected statement disclosure.', reviewOn: '2026-10-22', publicationOn: '2026-10-24', asOf: '2026-10-20' }
describe('statement amendment control', () => {
  it('schedules an amendment without mutating published history', () => { const before = structuredClone(initialReportingCalendarState.periods); const next = requestStatementAmendment(initialReportingCalendarState, command); expect(next.periods).toEqual(before); expect(next.amendments[0]).toMatchObject({ supersededReference: 'FS-2026-07-R01', status: 'review-scheduled', immutablePublicationSnapshot: true }) })
  it('rejects unauthorized and stale correction requests', () => { expect(() => requestStatementAmendment(initialReportingCalendarState, { ...command, role: 'Reporting Analyst' })).toThrow('finance controller'); expect(() => requestStatementAmendment(initialReportingCalendarState, { ...command, expectedRevision: 4 })).toThrow('changed') })
  it('does not duplicate a retried amendment command', () => { const next = requestStatementAmendment(initialReportingCalendarState, command); expect(requestStatementAmendment(next, command)).toBe(next) })
})
