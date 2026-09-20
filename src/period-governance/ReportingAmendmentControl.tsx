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
  status: 'review-scheduled' | 'closed'
  immutablePublicationSnapshot: true
}
export interface AmendmentClosure { id: string; amendmentId: string; periodId: string; originalReference: string; replacementReference: string; accountRevision: number; approvalReference: string; deliveryEvidence: Record<string, string>; acknowledgementEvidence: Record<string, string>; closedBy: string; closedOn: string; immutable: true }
export interface ReportingCalendarState { revision: number; periods: ReportingPeriod[]; amendments: ReportingAmendment[]; closures: AmendmentClosure[] }
export const initialReportingCalendarState: ReportingCalendarState = { revision: 0, periods: structuredClone(seededReportingCalendar), amendments: [], closures: [] }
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

interface CloseStatementAmendment { id: string; expectedRevision: number; role: ReportingControlRole; amendmentId: string; approvalReference: string; deliveryEvidence: Record<string, string>; acknowledgementEvidence: Record<string, string>; closedBy: string; closedOn: string }
export function closeStatementAmendment(state: ReportingCalendarState, command: CloseStatementAmendment) {
  if (state.closures.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before amendment closure.')
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can approve and close a statement amendment.')
  const amendment = state.amendments.find((item) => item.id === command.amendmentId)
  const period = amendment ? state.periods.find((item) => item.periodId === amendment.periodId) : undefined
  if (!amendment || !period || amendment.status !== 'review-scheduled') throw new Error('A scheduled amendment is required.')
  const missing = amendment.affectedAudiences.filter((audience) => !command.deliveryEvidence[audience] || !command.acknowledgementEvidence[audience])
  if (!command.approvalReference || missing.length > 0) throw new Error(`Delivery and supersession acknowledgement are required for: ${missing.join(', ')}`)
  const next = structuredClone(state)
  const nextAmendment = next.amendments.find((item) => item.id === amendment.id)
  const nextPeriod = next.periods.find((item) => item.periodId === period.periodId)
  if (!nextAmendment || !nextPeriod) throw new Error('Reporting records disappeared during closure.')
  next.closures.push({ id: command.id, amendmentId: amendment.id, periodId: period.periodId, originalReference: amendment.supersededReference, replacementReference: amendment.proposedReference, accountRevision: period.accountRevision, approvalReference: command.approvalReference, deliveryEvidence: { ...command.deliveryEvidence }, acknowledgementEvidence: { ...command.acknowledgementEvidence }, closedBy: command.closedBy, closedOn: command.closedOn, immutable: true })
  nextAmendment.status = 'closed'
  nextPeriod.supersedes = amendment.supersededReference
  nextPeriod.currentReference = amendment.proposedReference
  nextPeriod.deliveredAudiences = [...new Set([...period.deliveredAudiences, ...amendment.affectedAudiences])]
  next.revision += 1
  return next
}

export class ReportingCalendarRepository {
  static key = 'ledgerspring:reporting-amendments:v2'
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'>
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage }
  read(): ReportingCalendarState { const raw = this.storage.getItem(ReportingCalendarRepository.key); return raw ? JSON.parse(raw) as ReportingCalendarState : structuredClone(initialReportingCalendarState) }
  dispatch(command: RequestAmendment | CloseStatementAmendment) { const current = this.read(); const next = 'amendmentId' in command ? closeStatementAmendment(current, command) : requestStatementAmendment(current, command); if (next !== current) this.storage.setItem(ReportingCalendarRepository.key, JSON.stringify(next)); return next }
}

export function ReportingAmendmentControl() {
  const [repository] = useState(() => new ReportingCalendarRepository(localStorage)); const [state, setState] = useState(() => repository.read()); const [role, setRole] = useState<ReportingControlRole>('Reporting Analyst'); const [message, setMessage] = useState(''); const feedback = useRef<HTMLParagraphElement>(null); const calendar = reportingCalendar(state.periods)
  const request = () => { try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, periodId: '2026-07', proposedReference: 'FS-2026-07-R02', affectedAudiences: ['Regulator'], reason: 'Regulatory classification requires corrected statement disclosure.', reviewOn: '2026-10-22', publicationOn: '2026-10-24', asOf: '2026-10-20' })); setMessage('Statement amendment review and redistribution scheduled.') } catch (error) { setMessage(error instanceof Error ? error.message : 'Statement amendment failed.') } queueMicrotask(() => feedback.current?.focus()) }
  const close = () => { const amendment = state.amendments[0]; if (!amendment) return; try { setState(repository.dispatch({ id: crypto.randomUUID(), expectedRevision: state.revision, role, amendmentId: amendment.id, approvalReference: 'APPROVAL-CONTROLLER-77', deliveryEvidence: { Regulator: 'DELIVERY-REG-77' }, acknowledgementEvidence: { Regulator: 'ACK-REG-77' }, closedBy: 'Finance controller', closedOn: '2026-10-25' })); setMessage('Amendment published, acknowledged, and closed without changing the original publication.') } catch (error) { setMessage(error instanceof Error ? error.message : 'Amendment closure failed.') } queueMicrotask(() => feedback.current?.focus()) }
  return <section className="card" aria-label="Reporting calendar"><h2>Multi-period reporting calendar</h2><label>Reporting role<select value={role} onChange={(event) => { setRole(event.target.value as ReportingControlRole) }}><option>Reporting Analyst</option><option>Finance Controller</option></select></label>{calendar.map((item) => <p key={item.periodId}>{item.periodId} · {Math.round(item.deliveredAudiences.length / item.requiredAudiences.length * 100)}% complete · {item.missingAudiences.length ? `missing ${item.missingAudiences.join(', ')}` : 'all audiences delivered'}</p>)}<button disabled={role !== 'Finance Controller' || state.amendments.length > 0} onClick={request}>Request July statement amendment</button><button disabled={role !== 'Finance Controller' || state.amendments.length === 0 || state.closures.length > 0} onClick={close}>Publish and close acknowledged amendment</button>{message && <p ref={feedback} tabIndex={-1} role="status">{message}</p>}<ol aria-label="Statement amendment history">{state.amendments.map((item) => <li key={item.id}>{item.periodId} · {item.supersededReference} to {item.proposedReference} · {item.status} · redeliver {item.affectedAudiences.join(', ')}</li>)}</ol><ol aria-label="Amendment closure history">{state.closures.map((item) => <li key={item.id}>{item.originalReference} superseded by {item.replacementReference} · approval {item.approvalReference} · closed {item.closedOn}</li>)}</ol></section>
}
