import { seededReportingCalendar, type ReportingPeriod } from './reporting-calendar'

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
export interface AudienceDeliveryAttempt { id: string; amendmentId: string; publicationReference: string; audience: string; attemptNumber: number; status: 'failed' | 'delivered'; deliveryEvidence: string | null; acknowledgement: string | null; failureReason: string | null; attemptedOn: string; retryOf: string | null; immutable: true }
export interface ReportingCalendarState { revision: number; periods: ReportingPeriod[]; amendments: ReportingAmendment[]; deliveryAttempts: AudienceDeliveryAttempt[]; closures: AmendmentClosure[] }
export const initialReportingCalendarState: ReportingCalendarState = { revision: 0, periods: structuredClone(seededReportingCalendar), amendments: [], deliveryAttempts: [], closures: [] }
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

interface RecordAudienceDelivery { id: string; expectedRevision: number; role: ReportingControlRole; amendmentId: string; publicationReference: string; audience: string; status: 'failed' | 'delivered'; deliveryEvidence: string | null; acknowledgement: string | null; failureReason: string | null; attemptedOn: string; retryOf: string | null }
export function recordAudienceDelivery(state: ReportingCalendarState, command: RecordAudienceDelivery) {
  if (state.deliveryAttempts.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before audience delivery.')
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can deliver a replacement statement.')
  const amendment = state.amendments.find((item) => item.id === command.amendmentId)
  if (amendment?.status !== 'review-scheduled' || command.publicationReference !== amendment.proposedReference || !amendment.affectedAudiences.includes(command.audience)) throw new Error('Delivery must target an affected audience for the scheduled replacement publication.')
  if (state.deliveryAttempts.some((item) => item.amendmentId === command.amendmentId && item.audience === command.audience && item.status === 'delivered')) throw new Error('The audience already received this replacement publication.')
  if (command.retryOf) { const previous = state.deliveryAttempts.find((item) => item.id === command.retryOf); if (previous?.status !== 'failed' || previous.amendmentId !== command.amendmentId || previous.audience !== command.audience) throw new Error('Delivery retry must reference a failed attempt for the same audience.') }
  if (command.status === 'failed' ? !command.failureReason : !command.deliveryEvidence || !command.acknowledgement) throw new Error('Delivery outcome evidence is incomplete.')
  const attemptNumber = state.deliveryAttempts.filter((item) => item.amendmentId === command.amendmentId && item.audience === command.audience).length + 1
  const next = structuredClone(state)
  next.deliveryAttempts.push({ ...command, attemptNumber, immutable: true })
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
  const unconfirmed = amendment.affectedAudiences.filter((audience) => !state.deliveryAttempts.some((item) => item.amendmentId === amendment.id && item.audience === audience && item.status === 'delivered' && item.deliveryEvidence === command.deliveryEvidence[audience] && item.acknowledgement === command.acknowledgementEvidence[audience]))
  if (unconfirmed.length > 0) throw new Error(`Durable delivery attempts are required for: ${unconfirmed.join(', ')}`)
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

export function publicationLineage(state: ReportingCalendarState, periodId: string) {
  const period = state.periods.find((item) => item.periodId === periodId)
  if (!period) return null
  const amendments = state.amendments.filter((item) => item.periodId === periodId)
  const closures = state.closures.filter((item) => item.periodId === periodId)
  return {
    periodId,
    accountRevision: period.accountRevision,
    references: [...new Set([...amendments.map((item) => item.supersededReference), ...amendments.map((item) => item.proposedReference), ...(period.currentReference ? [period.currentReference] : [])])],
    deliveryEvidence: closures.flatMap((item) => Object.entries(item.deliveryEvidence).map(([audience, evidence]) => ({ audience, evidence }))),
    acknowledgementEvidence: closures.flatMap((item) => Object.entries(item.acknowledgementEvidence).map(([audience, evidence]) => ({ audience, evidence }))),
  }
}

export class ReportingCalendarRepository {
  static key = 'ledgerspring:reporting-amendments:v2'
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'>
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage }
  read(): ReportingCalendarState { const raw = this.storage.getItem(ReportingCalendarRepository.key); return raw ? JSON.parse(raw) as ReportingCalendarState : structuredClone(initialReportingCalendarState) }
  dispatch(command: RequestAmendment | RecordAudienceDelivery | CloseStatementAmendment) { const current = this.read(); const next = 'approvalReference' in command ? closeStatementAmendment(current, command) : 'audience' in command ? recordAudienceDelivery(current, command) : requestStatementAmendment(current, command); if (next !== current) this.storage.setItem(ReportingCalendarRepository.key, JSON.stringify(next)); return next }
}
