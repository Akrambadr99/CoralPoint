/* eslint-disable react-refresh/only-export-components */
import { useRef, useState } from 'react'
import { reportingCalendar, seededReportingCalendar, type ReportingPeriod } from './reporting-calendar'

export type ReportingControlRole = 'Reporting Analyst' | 'Finance Controller'
export interface ReportingAmendment {
  id: string
  periodId: string
  supersededReference: string
  proposedReference: string
  affectedAudiences: string[]
  reason: string
  reviewOn: string
  publicationOn: string
  status: 'review-scheduled'
  immutablePublicationSnapshot: true
}
export interface ReportingCalendarState { revision: number; periods: ReportingPeriod[]; amendments: ReportingAmendment[] }
export const initialReportingCalendarState: ReportingCalendarState = { revision: 0, periods: structuredClone(seededReportingCalendar), amendments: [] }
interface RequestAmendment { id: string; expectedRevision: number; role: ReportingControlRole; periodId: string; proposedReference: string; affectedAudiences: string[]; reason: string; reviewOn: string; publicationOn: string; asOf: string }

export function requestStatementAmendment(state: ReportingCalendarState, command: RequestAmendment) {
  if (state.amendments.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before requesting correction.')
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can open a statement amendment.')
  const period = state.periods.find((item) => item.periodId === command.periodId)
  if (period?.status !== 'published' || !period.currentReference) throw new Error('A currently published statement is required.')
  if (command.affectedAudiences.length === 0 || command.affectedAudiences.some((audience) => !period.requiredAudiences.includes(audience))) throw new Error('Every affected audience must belong to the published distribution list.')
  if (!(command.asOf < command.reviewOn && command.reviewOn < command.publicationOn)) throw new Error('Review and publication must follow the reporting schedule in order.')
  if (command.proposedReference === period.currentReference) throw new Error('Amendment must use a new publication reference.')
  const next = structuredClone(state)
  next.amendments.push({ id: command.id, periodId: period.periodId, supersededReference: period.currentReference, proposedReference: command.proposedReference, affectedAudiences: [...command.affectedAudiences], reason: command.reason.trim(), reviewOn: command.reviewOn, publicationOn: command.publicationOn, status: 'review-scheduled', immutablePublicationSnapshot: true })
  next.revision += 1
  return next
}

export class ReportingCalendarRepository {
  static key = 'ledgerspring:reporting-amendments:v1'
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'>
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage }
  read(): ReportingCalendarState { const raw = this.storage.getItem(ReportingCalendarRepository.key); return raw ? JSON.parse(raw) as ReportingCalendarState : structuredClone(initialReportingCalendarState) }
  dispatch(command: RequestAmendment) { const current = this.read(); const next = requestStatementAmendment(current, command); if (next !== current) this.storage.setItem(ReportingCalendarRepository.key, JSON.stringify(next)); return next }
}

export function ReportingAmendmentControl() {
  const [repository] = useState(() => new ReportingCalendarRepository(localStorage)); const [state, setState] = useState(() => repository.read()); const [role, setRole] = useState<ReportingControlRole>('Reporting Analyst'); const [message, setMessage] = useState(''); const feedback = useRef<HTMLParagraphElement>(null); const calendar = reportingCalendar(state.periods)
  const request = () => { try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, periodId: '2026-07', proposedReference: 'FS-2026-07-R02', affectedAudiences: ['Regulator'], reason: 'Regulatory classification requires corrected statement disclosure.', reviewOn: '2026-10-22', publicationOn: '2026-10-24', asOf: '2026-10-20' })); setMessage('Statement amendment review and redistribution scheduled.') } catch (error) { setMessage(error instanceof Error ? error.message : 'Statement amendment failed.') } queueMicrotask(() => feedback.current?.focus()) }
  return <section className="card" aria-label="Reporting calendar"><h2>Multi-period reporting calendar</h2><label>Reporting role<select value={role} onChange={(event) => { setRole(event.target.value as ReportingControlRole) }}><option>Reporting Analyst</option><option>Finance Controller</option></select></label>{calendar.map((item) => <p key={item.periodId}>{item.periodId} · {Math.round(item.deliveredAudiences.length / item.requiredAudiences.length * 100)}% complete · {item.missingAudiences.length ? `missing ${item.missingAudiences.join(', ')}` : 'all audiences delivered'}</p>)}<button disabled={role !== 'Finance Controller' || state.amendments.length > 0} onClick={request}>Request July statement amendment</button>{message && <p ref={feedback} tabIndex={-1} role="status">{message}</p>}<ol aria-label="Statement amendment history">{state.amendments.map((item) => <li key={item.id}>{item.periodId} · {item.supersededReference} to {item.proposedReference} · review {item.reviewOn} · redeliver {item.affectedAudiences.join(', ')}</li>)}</ol></section>
}
