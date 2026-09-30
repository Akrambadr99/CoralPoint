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
export interface StatementPublication { id: string; periodId: string; accountRevision: number; reference: string; status: 'current' | 'planned' | 'superseded'; supersedes: string | null; requiredAudiences: string[]; createdOn: string; amendmentId: string | null; immutable: true }
export interface AudienceAcknowledgement { id: string; publicationReference: string; audience: string; deliveryAttemptId: string; evidence: string; acknowledgedOn: string; immutable: true }
export interface ReportingDistributionPackage { id: string; publicationReference: string; periodId: string; accountRevision: number; sourceRevision: number; supersedes: string | null; amendmentId: string | null; requiredAudiences: string[]; deliveredAudiences: string[]; acknowledgedAudiences: string[]; outstandingAudiences: string[]; closureId: string | null; preparedBy: string; preparedOn: string; immutable: true }
export interface DistributionDeliveryAttempt { id: string; packageId: string; publicationReference: string; audience: string; recipientIdentity?: string; channel: 'manual handoff'; outcome: 'failed' | 'received'; evidenceReference: string; failureReason: string | null; retryOf: string | null; attemptedBy: string; attemptedOn: string; immutable: true }
export interface DistributionReceipt { id: string; attemptId: string; packageId: string; publicationReference: string; audience: string; reference: string; acknowledgedBy: string; acknowledgedOn: string; immutable: true }
export interface DistributionRecipientException { id: string; packageId: string; publicationReference: string; audience: string; failedAttemptId: string; replacementRecipient: string; reason: string; authorityEvidence: string; authorizedBy: string; authorizedOn: string; immutable: true }
export interface ManualReceiptFollowUp { id: string; rejectedReceiptId: string; rejectionReviewId: string; packageId: string; publicationReference: string; audience: string; owner: string; dueOn: string; missingEvidence: string; immutable: true }
export interface ManualReceiptAssignment { id: string; followUpId: string; previousOwner: string; owner: string; dueOn: string; reason: string; assignedBy: string; assignedOn: string; immutable: true }
export interface PolicyManualReceipt { id: string; packageId: string; publicationReference: string; accountRevision: number; audience: string; failedAttemptId: string; evidenceType: 'signed committee minutes'; evidenceReference: string; receivingAuthority: string; policyBasis: 'committee closed-session receipt'; recordedBy: string; approvedBy: string; recordedOn: string; followUpId?: string; replacesManualReceiptId?: string; immutable: true }
export interface ManualReceiptAuditReview { id: string; manualReceiptId: string; packageId: string; publicationReference: string; decision: 'accepted' | 'rejected'; evidenceReference: string; reason: string; reviewedBy: string; reviewedOn: string; immutable: true }
export interface ReportingCalendarState { revision: number; periods: ReportingPeriod[]; publications: StatementPublication[]; amendments: ReportingAmendment[]; deliveryAttempts: AudienceDeliveryAttempt[]; acknowledgements: AudienceAcknowledgement[]; closures: AmendmentClosure[]; distributionPackages: ReportingDistributionPackage[]; distributionAttempts: DistributionDeliveryAttempt[]; distributionReceipts: DistributionReceipt[]; recipientExceptions: DistributionRecipientException[]; manualReceipts: PolicyManualReceipt[]; manualReceiptReviews: ManualReceiptAuditReview[]; manualReceiptFollowUps: ManualReceiptFollowUp[]; manualReceiptAssignments: ManualReceiptAssignment[]; archiveImports: { id: string; archiveId: string; periodId: string; sourceRevision: number; importedBy: string; importedOn: string; immutable: true }[] }
const seededPublications: StatementPublication[] = seededReportingCalendar.flatMap((period) => period.currentReference ? [{ id: `publication:${period.currentReference}`, periodId: period.periodId, accountRevision: period.accountRevision, reference: period.currentReference, status: 'current' as const, supersedes: period.supersedes ?? null, requiredAudiences: [...period.requiredAudiences], createdOn: period.periodId, amendmentId: null, immutable: true as const }] : [])
export const initialReportingCalendarState: ReportingCalendarState = { revision: 0, periods: structuredClone(seededReportingCalendar), publications: seededPublications, amendments: [], deliveryAttempts: [], acknowledgements: [], closures: [], distributionPackages: [], distributionAttempts: [], distributionReceipts: [], recipientExceptions: [], manualReceipts: [], manualReceiptReviews: [], manualReceiptFollowUps: [], manualReceiptAssignments: [], archiveImports: [] }

export function currentManualFollowUpOwner(state: ReportingCalendarState, followUp: ManualReceiptFollowUp) { const assignment = state.manualReceiptAssignments.filter((item) => item.followUpId === followUp.id).at(-1); return { owner: assignment?.owner ?? followUp.owner, dueOn: assignment?.dueOn ?? followUp.dueOn } }

export function distributionFollowUpWorklist(state: ReportingCalendarState, asOf: string) {
  return state.distributionPackages.flatMap((pkg) => pkg.requiredAudiences.map((audience) => {
    const detail = distributionAudienceStatus(state, pkg.id, audience)
    if (detail.status === 'acknowledged' || detail.status === 'policy manual receipt' || detail.status === 'superseded') return null
    const assignment = detail.followUp ? currentManualFollowUpOwner(state, detail.followUp) : null
    const dueOn = assignment?.dueOn ?? detail.attempts.at(-1)?.attemptedOn.slice(0, 10) ?? pkg.preparedOn.slice(0, 10)
    return { packageId: pkg.id, publicationReference: pkg.publicationReference, audience, status: detail.followUpStatus ?? detail.status, owner: assignment?.owner ?? detail.exception?.replacementRecipient ?? 'Finance controller', dueOn, overdue: dueOn < asOf, attemptCount: detail.attempts.length, missingEvidence: detail.followUp?.missingEvidence ?? detail.attempts.at(-1)?.failureReason ?? 'Recipient acknowledgement', followUpId: detail.followUp?.id ?? null }
  }).filter((item) => item !== null)).sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.dueOn.localeCompare(b.dueOn) || a.publicationReference.localeCompare(b.publicationReference))
}

export function reassignManualReceiptFollowUp(state: ReportingCalendarState, command: { id: string; expectedRevision: number; role: ReportingControlRole; followUpId: string; owner: string; dueOn: string; reason: string; assignedBy: string; assignedOn: string }) {
  if (state.manualReceiptAssignments.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before follow-up reassignment.')
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can reassign rejected receipt follow-up.')
  const followUp = state.manualReceiptFollowUps.find((item) => item.id === command.followUpId)
  const current = followUp ? currentManualFollowUpOwner(state, followUp) : null
  if (!followUp || !current || state.publications.find((item) => item.reference === followUp.publicationReference)?.status !== 'current' || distributionAudienceStatus(state, followUp.packageId, followUp.audience).followUpStatus !== 'awaiting corrective evidence') throw new Error('Only an open follow-up for the current publication can be reassigned.')
  if (!command.owner.trim() || command.owner.trim().toLowerCase() === current.owner.toLowerCase() || !command.reason.trim() || !command.assignedBy.trim() || command.dueOn < command.assignedOn.slice(0, 10)) throw new Error('A different owner, reason, actor and future due date are required.')
  const next = structuredClone(state)
  next.manualReceiptAssignments.push({ id: command.id, followUpId: followUp.id, previousOwner: current.owner, owner: command.owner.trim(), dueOn: command.dueOn, reason: command.reason.trim(), assignedBy: command.assignedBy.trim(), assignedOn: command.assignedOn, immutable: true })
  next.revision += 1
  return next
}

export function distributionAudienceStatus(state: ReportingCalendarState, packageId: string, audience: string) {
  const distribution = state.distributionPackages.find((item) => item.id === packageId)
  const current = state.publications.find((item) => item.reference === distribution?.publicationReference)?.status === 'current'
  const attempts = state.distributionAttempts.filter((item) => item.packageId === packageId && item.audience === audience)
  const received = attempts.find((item) => item.outcome === 'received')
  const receipt = state.distributionReceipts.find((item) => item.attemptId === received?.id)
  const manualReceipt = state.manualReceipts.filter((item) => item.packageId === packageId && item.audience === audience).at(-1) ?? null
  const manualReview = state.manualReceiptReviews.find((item) => item.manualReceiptId === manualReceipt?.id) ?? null
  const exception = state.recipientExceptions.filter((item) => item.packageId === packageId && item.audience === audience).at(-1) ?? null
  const followUp = state.manualReceiptFollowUps.filter((item) => item.packageId === packageId && item.audience === audience).at(-1) ?? null
  const followUpStatus = !current ? 'superseded' : followUp && manualReceipt?.followUpId === followUp.id ? manualReview?.decision === 'accepted' ? 'resolved' : manualReview?.decision === 'rejected' ? 'rejected again' : 'replacement awaiting audit' : followUp ? 'awaiting corrective evidence' : null
  const status = !current ? 'superseded' : receipt || distribution?.acknowledgedAudiences.includes(audience) ? 'acknowledged' : manualReceipt ? manualReview?.decision === 'accepted' ? 'policy manual receipt' : manualReview?.decision === 'rejected' ? 'manual receipt rejected' : 'manual receipt audit pending' : received ? 'acknowledgement pending' : exception && attempts.at(-1)?.id === exception.failedAttemptId ? 'recipient reassigned' : attempts.at(-1)?.outcome === 'failed' ? 'delivery failed' : distribution?.deliveredAudiences.includes(audience) ? 'previous delivery recorded' : 'not attempted'
  return { status, attempts, receipt, manualReceipt, manualReview, exception, followUp, followUpStatus }
}
export function distributionCompletion(state: ReportingCalendarState, packageId: string) { const distribution = state.distributionPackages.find((item) => item.id === packageId); if (!distribution) return null; const audiences = distribution.requiredAudiences.map((audience) => ({ audience, ...distributionAudienceStatus(state, packageId, audience) })); return { audiences, complete: audiences.every((item) => item.status === 'acknowledged' || item.status === 'policy manual receipt'), normal: audiences.filter((item) => item.status === 'acknowledged').length, governed: audiences.filter((item) => item.status === 'policy manual receipt').length, outstanding: audiences.filter((item) => item.status !== 'acknowledged' && item.status !== 'policy manual receipt').length } }
export function recordPolicyManualReceipt(state: ReportingCalendarState, command: { id: string; expectedRevision: number; role: ReportingControlRole; packageId: string; audience: string; failedAttemptId: string; evidenceType: string; evidenceReference: string; receivingAuthority: string; policyBasis: string; recordedBy: string; approvedBy: string; recordedOn: string }) {
  if (state.manualReceipts.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before policy receipt.')
  if (command.role !== 'Finance Controller') throw new Error('Only a finance controller can approve policy manual receipt evidence.')
  const distribution = state.distributionPackages.find((item) => item.id === command.packageId)
  const last = state.distributionAttempts.filter((item) => item.packageId === command.packageId && item.audience === command.audience).at(-1)
  if (!distribution || state.publications.find((item) => item.reference === distribution.publicationReference)?.status !== 'current' || !distribution.requiredAudiences.includes(command.audience)) throw new Error('A current required audience and publication revision are required.')
  if (command.audience !== 'Audit Committee' || command.policyBasis !== 'committee closed-session receipt' || command.evidenceType !== 'signed committee minutes') throw new Error('Manual receipt policy does not permit this audience or evidence type.')
  const previous = state.manualReceipts.filter((item) => item.packageId === distribution.id && item.audience === command.audience).at(-1)
  if (last?.id !== command.failedAttemptId || last.outcome !== 'failed' || state.distributionReceipts.some((item) => item.packageId === distribution.id && item.audience === command.audience) || (previous && !state.manualReceiptReviews.some((item) => item.manualReceiptId === previous.id && item.decision === 'rejected'))) throw new Error('The latest failed handoff without an active manual receipt is required for policy resolution.')
  const followUp = state.manualReceiptFollowUps.find((item) => item.rejectedReceiptId === previous?.id)
  if (previous) {
    if (!followUp || currentManualFollowUpOwner(state, followUp).owner.toLowerCase() !== command.recordedBy.toLowerCase() || command.evidenceReference.trim() === previous.evidenceReference || command.recordedOn < (state.manualReceiptReviews.find((item) => item.manualReceiptId === previous.id)?.reviewedOn ?? '')) throw new Error('The assigned follow-up owner must provide distinct corrective receipt evidence.')
  }
  if (!command.evidenceReference.trim() || !command.receivingAuthority.trim() || !command.recordedBy.trim() || !command.approvedBy.trim() || command.recordedBy === command.approvedBy || command.recordedOn < last.attemptedOn) throw new Error('Independent controller approval and signed receipt evidence are required.')
  const next = structuredClone(state)
  next.manualReceipts.push({ id: command.id, packageId: distribution.id, publicationReference: distribution.publicationReference, accountRevision: distribution.accountRevision, audience: command.audience, failedAttemptId: last.id, evidenceType: command.evidenceType, evidenceReference: command.evidenceReference.trim(), receivingAuthority: command.receivingAuthority.trim(), policyBasis: command.policyBasis, recordedBy: command.recordedBy.trim(), approvedBy: command.approvedBy.trim(), recordedOn: command.recordedOn, ...(followUp && previous ? { followUpId: followUp.id, replacesManualReceiptId: previous.id } : {}), immutable: true })
  next.revision += 1
  return next
}
export function reviewPolicyManualReceipt(state: ReportingCalendarState, command: { id: string; expectedRevision: number; role: ReportingControlRole; manualReceiptId: string; decision: 'accepted' | 'rejected'; evidenceReference: string; reason: string; reviewedBy: string; reviewedOn: string }) {
  if (state.manualReceiptReviews.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before audit review.')
  if (command.role !== 'Finance Controller') throw new Error('Only an independent finance controller can review manual receipt evidence.')
  const receipt = state.manualReceipts.find((item) => item.id === command.manualReceiptId)
  if (!receipt || state.publications.find((item) => item.reference === receipt.publicationReference)?.status !== 'current' || state.manualReceipts.filter((item) => item.packageId === receipt.packageId && item.audience === receipt.audience).at(-1)?.id !== receipt.id) throw new Error('Only the latest receipt for the current publication can be reviewed.')
  if (state.manualReceiptReviews.some((item) => item.manualReceiptId === receipt.id)) throw new Error('This manual receipt has already been reviewed.')
  if (!command.reviewedBy.trim() || [receipt.recordedBy, receipt.approvedBy].some((actor) => actor.toLowerCase() === command.reviewedBy.trim().toLowerCase()) || !command.evidenceReference.trim() || (command.decision === 'rejected' && command.reason.trim().length < 12) || command.reviewedOn < receipt.recordedOn) throw new Error('Independent reviewer, evidence, and a valid rejection reason/date are required.')
  const next = structuredClone(state)
  next.manualReceiptReviews.push({ id: command.id, manualReceiptId: receipt.id, packageId: receipt.packageId, publicationReference: receipt.publicationReference, decision: command.decision, evidenceReference: command.evidenceReference.trim(), reason: command.reason.trim(), reviewedBy: command.reviewedBy.trim(), reviewedOn: command.reviewedOn, immutable: true })
  if (command.decision === 'rejected') {
    const dueOn = new Date(Date.parse(command.reviewedOn.slice(0, 10) + 'T00:00:00Z') + 3 * 86_400_000).toISOString().slice(0, 10)
    next.manualReceiptFollowUps.push({ id: `${command.id}:follow-up`, rejectedReceiptId: receipt.id, rejectionReviewId: command.id, packageId: receipt.packageId, publicationReference: receipt.publicationReference, audience: receipt.audience, owner: receipt.recordedBy, dueOn, missingEvidence: command.reason.trim(), immutable: true })
  }
  next.revision += 1
  return next
}
export function reassignDistributionRecipient(state: ReportingCalendarState, command: { id: string; expectedRevision: number; role: ReportingControlRole; packageId: string; audience: string; failedAttemptId: string; replacementRecipient: string; reason: string; authorityEvidence: string; authorizedBy: string; authorizedOn: string }) {
  if (state.recipientExceptions.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before recipient exception resolution.')
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can reassign a distribution recipient.')
  const distribution = state.distributionPackages.find((item) => item.id === command.packageId)
  const last = state.distributionAttempts.filter((item) => item.packageId === command.packageId && item.audience === command.audience).at(-1)
  if (!distribution || state.publications.find((item) => item.reference === distribution.publicationReference)?.status !== 'current' || !distribution.requiredAudiences.includes(command.audience)) throw new Error('A current required audience is needed for recipient reassignment.')
  if (last?.id !== command.failedAttemptId || last.outcome !== 'failed' || state.recipientExceptions.some((item) => item.failedAttemptId === last.id)) throw new Error('The latest unresolved failed handoff is required.')
  if (!command.replacementRecipient.trim() || command.replacementRecipient.trim() === (last.recipientIdentity ?? command.audience) || command.reason.trim().length < 15 || !command.authorityEvidence.trim() || !command.authorizedBy.trim() || command.authorizedOn < last.attemptedOn) throw new Error('A different recipient, reason, authorization evidence, and valid date are required.')
  const next = structuredClone(state)
  next.recipientExceptions.push({ id: command.id, packageId: distribution.id, publicationReference: distribution.publicationReference, audience: command.audience, failedAttemptId: last.id, replacementRecipient: command.replacementRecipient.trim(), reason: command.reason.trim(), authorityEvidence: command.authorityEvidence.trim(), authorizedBy: command.authorizedBy.trim(), authorizedOn: command.authorizedOn, immutable: true })
  next.revision += 1
  return next
}
export function recordDistributionAttempt(state: ReportingCalendarState, command: { id: string; expectedRevision: number; role: ReportingControlRole; packageId: string; audience: string; outcome: 'failed' | 'received'; evidenceReference: string; failureReason: string | null; retryOf: string | null; attemptedBy: string; attemptedOn: string }) {
  if (state.distributionAttempts.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before recording handoff.')
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can record package handoff.')
  const distribution = state.distributionPackages.find((item) => item.id === command.packageId)
  if (!distribution) throw new Error('The distribution package was not found.')
  if (!distribution.requiredAudiences.includes(command.audience)) throw new Error('The audience is not part of this distribution package.')
  if (state.publications.find((item) => item.reference === distribution.publicationReference)?.status !== 'current') throw new Error('A superseded publication cannot be handed off.')
  if (distribution.deliveredAudiences.includes(command.audience)) throw new Error('This audience already has historical delivery evidence for this publication.')
  if (state.manualReceipts.some((item) => item.packageId === distribution.id && item.audience === command.audience && state.manualReceiptReviews.some((review) => review.manualReceiptId === item.id && review.decision === 'accepted'))) throw new Error('This audience already has governed manual receipt evidence.')
  const prior = state.distributionAttempts.filter((item) => item.packageId === distribution.id && item.audience === command.audience)
  if (prior.some((item) => item.outcome === 'received')) throw new Error('This audience already has receipt evidence.')
  if (prior.length > 0 && (prior.at(-1)?.outcome !== 'failed' || command.retryOf !== prior.at(-1)?.id)) throw new Error('Retry must reference the latest failed handoff attempt.')
  if (prior.length === 0 && command.retryOf) throw new Error('First handoff cannot reference a retry.')
  if (!command.attemptedBy.trim() || !command.evidenceReference.trim() || (command.outcome === 'failed' && !command.failureReason?.trim())) throw new Error('Manual handoff outcome and evidence are required.')
  const next = structuredClone(state)
  const exception = state.recipientExceptions.filter((item) => item.packageId === distribution.id && item.audience === command.audience).at(-1)
  next.distributionAttempts.push({ id: command.id, packageId: distribution.id, publicationReference: distribution.publicationReference, audience: command.audience, recipientIdentity: exception?.replacementRecipient ?? command.audience, channel: 'manual handoff', outcome: command.outcome, evidenceReference: command.evidenceReference.trim(), failureReason: command.failureReason?.trim() ?? null, retryOf: command.retryOf, attemptedBy: command.attemptedBy.trim(), attemptedOn: command.attemptedOn, immutable: true })
  next.revision += 1
  return next
}
export function acknowledgeDistributionReceipt(state: ReportingCalendarState, command: { id: string; expectedRevision: number; role: ReportingControlRole; attemptId: string; reference: string; acknowledgedBy: string; acknowledgedOn: string }) {
  if (state.distributionReceipts.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before acknowledgement.')
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can record receipt evidence.')
  const attempt = state.distributionAttempts.find((item) => item.id === command.attemptId)
  if (!attempt) throw new Error('A received handoff attempt is required.')
  if (attempt.outcome !== 'received' || state.distributionReceipts.some((item) => item.attemptId === attempt.id)) throw new Error('A received, unacknowledged handoff attempt is required.')
  if (state.publications.find((item) => item.reference === attempt.publicationReference)?.status !== 'current') throw new Error('Superseded publication receipts cannot be acknowledged as current.')
  if (!command.reference.trim() || !command.acknowledgedBy.trim() || command.acknowledgedOn < attempt.attemptedOn) throw new Error('Recipient, receipt reference, and valid business date are required.')
  const next = structuredClone(state)
  next.distributionReceipts.push({ id: command.id, attemptId: attempt.id, packageId: attempt.packageId, publicationReference: attempt.publicationReference, audience: attempt.audience, reference: command.reference.trim(), acknowledgedBy: command.acknowledgedBy.trim(), acknowledgedOn: command.acknowledgedOn, immutable: true })
  next.revision += 1
  return next
}

interface PrepareDistributionPackage { id: string; expectedRevision: number; role: ReportingControlRole; publicationReference: string; preparedBy: string; preparedOn: string }
export function prepareReportingDistributionPackage(state: ReportingCalendarState, command: PrepareDistributionPackage) {
  if (state.distributionPackages.some((item) => item.id === command.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting calendar changed. Refresh before preparing distribution.')
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can prepare a governed distribution package.')
  const publication = state.publications.find((item) => item.reference === command.publicationReference)
  if (!publication || publication.status === 'planned') throw new Error('A published statement revision is required for distribution.')
  const period = state.periods.find((item) => item.periodId === publication.periodId)
  const delivered = publication.amendmentId ? state.deliveryAttempts.filter((item) => item.publicationReference === publication.reference && item.status === 'delivered').map((item) => item.audience) : period?.deliveredAudiences ?? []
  const acknowledged = state.acknowledgements.filter((item) => item.publicationReference === publication.reference).map((item) => item.audience)
  const next = structuredClone(state)
  next.distributionPackages.push({ id: command.id, publicationReference: publication.reference, periodId: publication.periodId, accountRevision: publication.accountRevision, sourceRevision: state.revision, supersedes: publication.supersedes, amendmentId: publication.amendmentId, requiredAudiences: [...publication.requiredAudiences], deliveredAudiences: [...new Set(delivered)], acknowledgedAudiences: [...new Set(acknowledged)], outstandingAudiences: publication.requiredAudiences.filter((item) => !delivered.includes(item) || (publication.amendmentId && !acknowledged.includes(item))), closureId: state.closures.find((item) => item.replacementReference === publication.reference)?.id ?? null, preparedBy: command.preparedBy, preparedOn: command.preparedOn, immutable: true })
  next.revision += 1
  return next
}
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
  next.publications.push({ id: `publication:${command.proposedReference}`, periodId: period.periodId, accountRevision: period.accountRevision, reference: command.proposedReference, status: 'planned', supersedes: period.currentReference, requiredAudiences: [...period.requiredAudiences], createdOn: command.publicationOn, amendmentId: command.id, immutable: true })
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
  if (command.status === 'delivered' && command.acknowledgement) next.acknowledgements.push({ id: `${command.id}:ack`, publicationReference: command.publicationReference, audience: command.audience, deliveryAttemptId: command.id, evidence: command.acknowledgement, acknowledgedOn: command.attemptedOn, immutable: true })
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
  const priorPublication = next.publications.find((item) => item.reference === amendment.supersededReference)
  const replacementPublication = next.publications.find((item) => item.reference === amendment.proposedReference)
  if (priorPublication) priorPublication.status = 'superseded'
  if (replacementPublication) replacementPublication.status = 'current'
  next.revision += 1
  return next
}

export function getPublicationHistory(state: ReportingCalendarState, periodId: string) { return state.publications.filter((item) => item.periodId === periodId).map((publication) => ({ publication, deliveries: state.deliveryAttempts.filter((item) => item.publicationReference === publication.reference), acknowledgements: state.acknowledgements.filter((item) => item.publicationReference === publication.reference) })) }
export function getOutstandingAudienceDelivery(state: ReportingCalendarState, publicationReference: string) { const publication = state.publications.find((item) => item.reference === publicationReference); if (!publication) return []; const period = state.periods.find((item) => item.periodId === publication.periodId); const existingDelivery = publication.status === 'current' && publication.amendmentId === null ? period?.deliveredAudiences ?? [] : []; return publication.requiredAudiences.filter((audience) => !existingDelivery.includes(audience) && !state.acknowledgements.some((item) => item.publicationReference === publicationReference && item.audience === audience)) }
export function getReportingPublicationView(state: ReportingCalendarState, periodId: string) {
  const history = getPublicationHistory(state, periodId)
  return { periodId, current: history.find((item) => item.publication.status === 'current') ?? null, superseded: history.filter((item) => item.publication.status === 'superseded'), unresolvedAmendments: state.amendments.filter((item) => item.periodId === periodId && item.status !== 'closed'), outstandingAudienceDelivery: history.flatMap((item) => getOutstandingAudienceDelivery(state, item.publication.reference).map((audience) => ({ publicationReference: item.publication.reference, audience }))), history }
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

export interface PublicationLineageFilter { periodId?: string; status?: StatementPublication['status']; audienceState?: 'complete' | 'outstanding'; amendmentState?: ReportingAmendment['status']; query?: string }
export function browsePublicationLineage(state: ReportingCalendarState, filter: PublicationLineageFilter = {}) {
  const needle = filter.query?.trim().toLocaleLowerCase()
  return state.publications.filter((publication) => {
    const amendment = publication.amendmentId ? state.amendments.find((item) => item.id === publication.amendmentId) : null
    const outstanding = getOutstandingAudienceDelivery(state, publication.reference)
    if (filter.periodId && publication.periodId !== filter.periodId) return false
    if (filter.status && publication.status !== filter.status) return false
    if (filter.audienceState === 'complete' && outstanding.length > 0) return false
    if (filter.audienceState === 'outstanding' && outstanding.length === 0) return false
    if (filter.amendmentState && amendment?.status !== filter.amendmentState) return false
    if (needle && ![publication.reference, publication.periodId, publication.supersedes ?? '', ...publication.requiredAudiences].some((value) => value.toLocaleLowerCase().includes(needle))) return false
    return true
  }).map((publication) => ({ publication, amendment: publication.amendmentId ? state.amendments.find((item) => item.id === publication.amendmentId) ?? null : null, outstandingAudiences: getOutstandingAudienceDelivery(state, publication.reference), deliveryAttempts: state.deliveryAttempts.filter((item) => item.publicationReference === publication.reference), acknowledgements: state.acknowledgements.filter((item) => item.publicationReference === publication.reference), supersededBy: state.publications.find((item) => item.supersedes === publication.reference)?.reference ?? null }))
}

export function compareStatementPublications(state: ReportingCalendarState, originalReference: string, correctedReference: string) {
  const original = state.publications.find((item) => item.reference === originalReference)
  const corrected = state.publications.find((item) => item.reference === correctedReference)
  if (!original || !corrected) return null
  if (original.periodId !== corrected.periodId) return null
  const originalDelivered = state.deliveryAttempts.filter((item) => item.publicationReference === originalReference && item.status === 'delivered').map((item) => item.audience)
  const correctedDelivered = state.deliveryAttempts.filter((item) => item.publicationReference === correctedReference && item.status === 'delivered').map((item) => item.audience)
  const amendment = corrected.amendmentId ? state.amendments.find((item) => item.id === corrected.amendmentId) ?? null : null
  return { periodId: original.periodId, original: { reference: original.reference, accountRevision: original.accountRevision, status: original.status, deliveredAudiences: originalDelivered }, corrected: { reference: corrected.reference, accountRevision: corrected.accountRevision, status: corrected.status, deliveredAudiences: correctedDelivered }, amendmentReason: amendment?.reason ?? null, newlyRequiredAudiences: corrected.requiredAudiences.filter((item) => !original.requiredAudiences.includes(item)), outstandingAudienceDelivery: getOutstandingAudienceDelivery(state, corrected.reference), sameAccountRevision: original.accountRevision === corrected.accountRevision }
}

export interface ReportingStateArchive {
  schemaVersion: 1
  id: string
  periodId: string
  sourceRevision: number
  createdOn: string
  period: ReportingPeriod
  records: Pick<ReportingCalendarState, 'publications' | 'amendments' | 'deliveryAttempts' | 'acknowledgements' | 'closures' | 'distributionPackages' | 'distributionAttempts' | 'distributionReceipts' | 'recipientExceptions' | 'manualReceipts' | 'manualReceiptReviews' | 'manualReceiptFollowUps' | 'manualReceiptAssignments'>
}

export function exportReportingState(state: ReportingCalendarState, command: { id: string; periodId: string; role: ReportingControlRole; createdOn: string }): ReportingStateArchive {
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can export governed reporting evidence.')
  const period = state.periods.find((item) => item.periodId === command.periodId)
  if (!period || !command.id.trim() || !/^20\d{2}-\d{2}-\d{2}$/.test(command.createdOn)) throw new Error('Reporting period, archive identity, and business date are required.')
  const publications = state.publications.filter((item) => item.periodId === command.periodId)
  const references = new Set(publications.map((item) => item.reference))
  const amendments = state.amendments.filter((item) => item.periodId === command.periodId)
  const distributionPackages = state.distributionPackages.filter((item) => references.has(item.publicationReference))
  const packageIds = new Set(distributionPackages.map((item) => item.id))
  const distributionAttempts = state.distributionAttempts.filter((item) => packageIds.has(item.packageId))
  const attemptIds = new Set(distributionAttempts.map((item) => item.id))
  const manualReceipts = state.manualReceipts.filter((item) => packageIds.has(item.packageId))
  const manualIds = new Set(manualReceipts.map((item) => item.id))
  const manualReceiptFollowUps = state.manualReceiptFollowUps.filter((item) => packageIds.has(item.packageId))
  const followUpIds = new Set(manualReceiptFollowUps.map((item) => item.id))
  return structuredClone({ schemaVersion: 1, id: command.id.trim(), periodId: command.periodId, sourceRevision: state.revision, createdOn: command.createdOn, period, records: { publications, amendments, deliveryAttempts: state.deliveryAttempts.filter((item) => references.has(item.publicationReference)), acknowledgements: state.acknowledgements.filter((item) => references.has(item.publicationReference)), closures: state.closures.filter((item) => item.periodId === command.periodId), distributionPackages, distributionAttempts, distributionReceipts: state.distributionReceipts.filter((item) => attemptIds.has(item.attemptId)), recipientExceptions: state.recipientExceptions.filter((item) => packageIds.has(item.packageId)), manualReceipts, manualReceiptReviews: state.manualReceiptReviews.filter((item) => manualIds.has(item.manualReceiptId)), manualReceiptFollowUps, manualReceiptAssignments: state.manualReceiptAssignments.filter((item) => followUpIds.has(item.followUpId)) } })
}

export function parseReportingStateArchive(raw: string): ReportingStateArchive {
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object') throw new Error('Reporting archive is invalid.')
  const value = parsed as Record<string, unknown>
  if (value['schemaVersion'] !== 1) throw new Error('Unsupported reporting archive schema.')
  if (typeof value['id'] !== 'string' || typeof value['periodId'] !== 'string' || !Number.isSafeInteger(value['sourceRevision']) || !value['period'] || typeof value['period'] !== 'object' || !value['records'] || typeof value['records'] !== 'object') throw new Error('Reporting archive identity is invalid.')
  if ((value['period'] as Record<string, unknown>)['periodId'] !== value['periodId']) throw new Error('Reporting archive period identity is invalid.')
  const records = value['records'] as Record<string, unknown>
  for (const key of ['publications', 'amendments', 'deliveryAttempts', 'acknowledgements', 'closures', 'distributionPackages', 'distributionAttempts', 'distributionReceipts', 'recipientExceptions', 'manualReceipts', 'manualReceiptReviews', 'manualReceiptFollowUps', 'manualReceiptAssignments']) if (!Array.isArray(records[key]) || !(records[key] as unknown[]).every((item) => item && typeof item === 'object' && typeof (item as Record<string, unknown>)['id'] === 'string')) throw new Error(`Reporting archive ${key} is invalid.`)
  return value as unknown as ReportingStateArchive
}

export function previewReportingStateImport(state: ReportingCalendarState, archive: ReportingStateArchive, periodId: string) {
  const reasons: string[] = []
  const current = state.periods.find((item) => item.periodId === periodId)
  if (archive.periodId !== periodId || current?.accountRevision !== archive.period.accountRevision || current.currentReference !== archive.period.currentReference) reasons.push('Archive period, account revision, or current publication identity does not match.')
  if (archive.sourceRevision !== state.revision) reasons.push('Reporting period changed after this archive; newer publication state cannot be overwritten.')
  const records = archive.records
  const references = new Set(records.publications.map((item) => item.reference))
  if (!references.has(archive.period.currentReference ?? '') || records.publications.some((item) => item.periodId !== periodId || (item.supersedes && !references.has(item.supersedes)))) reasons.push('Publication supersession lineage is incomplete.')
  if (records.distributionPackages.some((item) => !references.has(item.publicationReference) || item.periodId !== periodId) || records.distributionAttempts.some((item) => !records.distributionPackages.some((pkg) => pkg.id === item.packageId)) || records.distributionReceipts.some((item) => !records.distributionAttempts.some((attempt) => attempt.id === item.attemptId && attempt.packageId === item.packageId))) reasons.push('Distribution delivery or receipt source is missing.')
  if (records.acknowledgements.some((item) => !records.deliveryAttempts.some((attempt) => attempt.id === item.deliveryAttemptId && attempt.publicationReference === item.publicationReference)) || records.manualReceiptReviews.some((item) => !records.manualReceipts.some((receipt) => receipt.id === item.manualReceiptId)) || records.manualReceiptAssignments.some((item) => !records.manualReceiptFollowUps.some((followUp) => followUp.id === item.followUpId))) reasons.push('Acknowledgement or manual receipt follow-up lineage is incomplete.')
  if (records.distributionAttempts.some((attempt) => !records.distributionPackages.some((pkg) => pkg.id === attempt.packageId && pkg.publicationReference === attempt.publicationReference))) reasons.push('Distribution attempt does not belong to its archived publication package.')
  if (records.distributionReceipts.some((receipt) => !records.distributionAttempts.some((attempt) => attempt.id === receipt.attemptId && attempt.packageId === receipt.packageId && attempt.publicationReference === receipt.publicationReference && attempt.audience === receipt.audience && attempt.outcome === 'received'))) reasons.push('Distribution receipt requires a received attempt for the exact publication and audience.')
  if (records.acknowledgements.some((receipt) => !records.deliveryAttempts.some((attempt) => attempt.id === receipt.deliveryAttemptId && attempt.publicationReference === receipt.publicationReference && attempt.audience === receipt.audience && attempt.status === 'delivered'))) reasons.push('Audience acknowledgement requires successful delivery to the same audience.')
  const keys = ['publications', 'amendments', 'deliveryAttempts', 'acknowledgements', 'closures', 'distributionPackages', 'distributionAttempts', 'distributionReceipts', 'recipientExceptions', 'manualReceipts', 'manualReceiptReviews', 'manualReceiptFollowUps', 'manualReceiptAssignments'] as const
  for (const key of keys) for (const item of records[key]) {
    const existing = state[key].find((entry) => entry.id === item.id)
    if (existing && JSON.stringify(existing) !== JSON.stringify(item)) reasons.push(`Existing ${key} record ${item.id} conflicts with the archive.`)
  }
  return { ready: reasons.length === 0, reasons, archiveId: archive.id, sourceRevision: archive.sourceRevision, currentRevision: state.revision }
}

export function importReportingState(state: ReportingCalendarState, archive: ReportingStateArchive, command: { id: string; expectedRevision: number; role: ReportingControlRole; periodId: string; importedBy: string; importedOn: string }) {
  if (command.role !== 'Finance Controller') throw new Error('Only the finance controller can import reporting evidence.')
  if (state.archiveImports.some((item) => item.archiveId === archive.id)) return state
  if (state.revision !== command.expectedRevision) throw new Error('Reporting state changed before archive import.')
  const preview = previewReportingStateImport(state, archive, command.periodId)
  if (!preview.ready || !command.id.trim() || !command.importedBy.trim()) throw new Error(preview.reasons.join(' ') || 'Archive import identity and actor are required.')
  const next = structuredClone(state)
  const merge = <T extends { id: string }>(current: T[], saved: T[]) => [...current, ...structuredClone(saved).filter((item) => !current.some((existing) => existing.id === item.id))]
  const keys = ['publications', 'amendments', 'deliveryAttempts', 'acknowledgements', 'closures', 'distributionPackages', 'distributionAttempts', 'distributionReceipts', 'recipientExceptions', 'manualReceipts', 'manualReceiptReviews', 'manualReceiptFollowUps', 'manualReceiptAssignments'] as const
  for (const key of keys) (next as unknown as Record<string, unknown>)[key] = merge(next[key] as unknown as { id: string }[], archive.records[key] as unknown as { id: string }[])
  next.archiveImports.push({ id: command.id, archiveId: archive.id, periodId: command.periodId, sourceRevision: archive.sourceRevision, importedBy: command.importedBy.trim(), importedOn: command.importedOn, immutable: true })
  next.revision += 1
  return next
}

export interface ReportingPersistence { load(): ReportingCalendarState | null; save(state: ReportingCalendarState): void }
export class BrowserReportingPersistence implements ReportingPersistence {
  static key = 'ledgerspring:reporting-amendments:v2'
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'>
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage }
  load() {
    const raw = this.storage.getItem(BrowserReportingPersistence.key)
    if (!raw) return null
    const saved = JSON.parse(raw) as Partial<ReportingCalendarState>
    const amendments = saved.amendments ?? []
    const periods = saved.periods ?? structuredClone(seededReportingCalendar)
    const publications = saved.publications ?? [
      ...seededPublications.map((publication) => ({ ...structuredClone(publication), status: periods.some((period) => period.currentReference === publication.reference) ? 'current' as const : 'superseded' as const })),
      ...amendments.map((amendment) => ({ id: `publication:${amendment.proposedReference}`, periodId: amendment.periodId, accountRevision: periods.find((period) => period.periodId === amendment.periodId)?.accountRevision ?? 0, reference: amendment.proposedReference, status: amendment.status === 'closed' ? 'current' as const : 'planned' as const, supersedes: amendment.supersededReference, requiredAudiences: [...(periods.find((period) => period.periodId === amendment.periodId)?.requiredAudiences ?? amendment.affectedAudiences)], createdOn: amendment.publicationOn, amendmentId: amendment.id, immutable: true as const })),
    ]
    const deliveryAttempts = saved.deliveryAttempts ?? []
    const acknowledgements = saved.acknowledgements ?? deliveryAttempts.filter((attempt) => attempt.status === 'delivered' && attempt.acknowledgement).map((attempt) => ({ id: `${attempt.id}:ack`, publicationReference: attempt.publicationReference, audience: attempt.audience, deliveryAttemptId: attempt.id, evidence: attempt.acknowledgement ?? '', acknowledgedOn: attempt.attemptedOn, immutable: true as const }))
    return { ...(saved as ReportingCalendarState), periods, amendments, deliveryAttempts, publications, acknowledgements, closures: saved.closures ?? [], distributionPackages: saved.distributionPackages ?? [], distributionAttempts: saved.distributionAttempts ?? [], distributionReceipts: saved.distributionReceipts ?? [], recipientExceptions: saved.recipientExceptions ?? [], manualReceipts: saved.manualReceipts ?? [], manualReceiptReviews: saved.manualReceiptReviews ?? [], manualReceiptAssignments: saved.manualReceiptAssignments ?? [], manualReceiptFollowUps: saved.manualReceiptFollowUps ?? (saved.manualReceiptReviews ?? []).filter((review) => review.decision === 'rejected').flatMap((review) => { const receipt = saved.manualReceipts?.find((item) => item.id === review.manualReceiptId); return receipt ? [{ id: `${review.id}:follow-up`, rejectedReceiptId: receipt.id, rejectionReviewId: review.id, packageId: receipt.packageId, publicationReference: receipt.publicationReference, audience: receipt.audience, owner: receipt.recordedBy, dueOn: new Date(Date.parse(review.reviewedOn.slice(0, 10) + 'T00:00:00Z') + 3 * 86_400_000).toISOString().slice(0, 10), missingEvidence: review.reason, immutable: true as const }] : [] }), archiveImports: saved.archiveImports ?? [] }
  }
  save(state: ReportingCalendarState) { this.storage.setItem(BrowserReportingPersistence.key, JSON.stringify(state)) }
}
export class ReportingCalendarRepository {
  private readonly persistence: ReportingPersistence
  constructor(persistence: ReportingPersistence) { this.persistence = persistence }
  read(): ReportingCalendarState { return this.persistence.load() ?? structuredClone(initialReportingCalendarState) }
  dispatch(command: RequestAmendment | RecordAudienceDelivery | CloseStatementAmendment | PrepareDistributionPackage | Parameters<typeof recordDistributionAttempt>[1] | Parameters<typeof acknowledgeDistributionReceipt>[1] | Parameters<typeof reassignDistributionRecipient>[1] | Parameters<typeof recordPolicyManualReceipt>[1] | Parameters<typeof reviewPolicyManualReceipt>[1] | Parameters<typeof reassignManualReceiptFollowUp>[1]) { const current = this.read(); const next = 'followUpId' in command ? reassignManualReceiptFollowUp(current, command) : 'manualReceiptId' in command ? reviewPolicyManualReceipt(current, command) : 'policyBasis' in command ? recordPolicyManualReceipt(current, command) : 'failedAttemptId' in command ? reassignDistributionRecipient(current, command) : 'attemptId' in command ? acknowledgeDistributionReceipt(current, command) : 'packageId' in command ? recordDistributionAttempt(current, command) : 'preparedOn' in command ? prepareReportingDistributionPackage(current, command) : 'approvalReference' in command ? closeStatementAmendment(current, command) : 'audience' in command ? recordAudienceDelivery(current, command) : requestStatementAmendment(current, command); if (next !== current) this.persistence.save(next); return next }
  importArchive(archive: ReportingStateArchive, command: Parameters<typeof importReportingState>[2]) { const current = this.read(); const next = importReportingState(current, archive, command); if (next !== current) this.persistence.save(next); return next }
}
