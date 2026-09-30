export type Role = 'Disputes Analyst' | 'Risk Officer' | 'Treasury Maker' | 'Treasury Checker';
export interface LiabilityDecision { id: string; caseId: string; reservedExposure: number; recoverableAmount: number; releasedAmount: number; evidence: string; decidedBy: string; immutable: true }
export interface ExposureAssessment { id: string; caseId: string; previousAssessmentId: string | null; previousExposure: number | null; exposure: number; evidence: string; assessedBy: string; paymentVersion: number; accountVersion: number; reserveVersion: number; immutable: true }
export interface ReserveAdjustment { id: string; caseId: string; previousExposure: number; targetExposure: number; evidence: string; proposedBy: string; paymentVersion: number; accountVersion: number; reserveVersion: number; immutable: true }
export interface ReserveAdjustmentAction { id: string; adjustmentId: string; action: 'approved' | 'rejected' | 'withdrawn' | 'applied'; actor: string; evidence: string; immutable: true }
export interface State {
  revision: number;
  settledPayments?: { id: string; version: number; status: 'settled'; amount: number; accountId: string; settlementReference: string; settledOn: string }[];
  completedCases?: { id: string; case: NonNullable<State['case']>; payment: State['payment']; accountId: string; assessmentIds: string[]; liabilityDecisionIds: string[]; adjustmentIds: string[]; postingIds: string[]; closingEvidence: string; closedBy: string; closedOn: string; immutable: true }[];
  payment: { accountId?: string; settlementReference?: string; settledOn?: string; id: string; version: number; status: 'settled' | 'disputed' | 'recovered'; amount: number };
  account: { id: string; version: number; available: number; restricted: number };
  reserve: { version: number; available: number; committed: number };
  case: null | { id: string; status: 'opened' | 'assessed' | 'reserved' | 'approved' | 'recovered' | 'cancelled'; owner: string; paymentVersion: number; accountVersion: number; reserveVersion: number; exposure?: number; maker?: string; assessor?: string; liabilityDecisionId?: string; assessmentId?: string };
  reserveAdjustments?: ReserveAdjustment[];
  reserveAdjustmentActions?: ReserveAdjustmentAction[];
  liabilityDecisions?: LiabilityDecision[];
  exposureAssessments?: ExposureAssessment[];
  postings: { caseId?: string; id: string; kind: 'reserve' | 'reserve-increase' | 'recovery' | 'reserve-release'; debit: number; credit: number; immutable: true }[];
  events: { id: string; action: string; actor: string }[];
}
export const initialState: State = { revision: 0, settledPayments: [{ id: 'PAY-441', version: 1, status: 'settled', amount: 50000, accountId: 'MERCHANT-8', settlementReference: 'MERCHANT-8-SETTLEMENT-441', settledOn: '2026-11-01' }, { id: 'PAY-442', version: 1, status: 'settled', amount: 40000, accountId: 'MERCHANT-8', settlementReference: 'MERCHANT-8-SETTLEMENT-442', settledOn: '2026-11-02' }], completedCases: [], payment: { id: 'PAY-440', version: 6, status: 'settled', amount: 75000 }, account: { id: 'MERCHANT-8', version: 9, available: 300000, restricted: 0 }, reserve: { version: 4, available: 200000, committed: 0 }, case: null, liabilityDecisions: [], exposureAssessments: [], postings: [], events: [] };
interface Meta { id: string; expectedRevision: number; actor: { id: string; role: Role } }
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function begin(state: State, command: Meta) { assert(state.revision === command.expectedRevision, 'Chargeback case changed. Refresh before retrying.'); assert(!state.events.some((event) => event.id === command.id), 'Command already applied.'); return structuredClone(state); }
function done(state: State, command: Meta, action: string) { state.revision++; state.events.push({ id: command.id, action, actor: command.actor.id }); return state; }
function active(state: State) { assert(state.case, 'No chargeback case exists.'); return state.case; }
export function openCase(state: State, command: Meta) {
  assert(command.actor.role === 'Disputes Analyst', 'Only disputes analysts can open chargebacks.'); const next = begin(state, command);
  assert(!next.completedCases?.some(item => item.payment.id === next.payment.id), 'A closed payment must not create a duplicate chargeback case.');
  assert(next.payment.status === 'settled' && !next.case, 'Settled payment without an open case is required.');
  next.case = { id: command.id + '-case', status: 'opened', owner: command.actor.id, paymentVersion: next.payment.version, accountVersion: next.account.version, reserveVersion: next.reserve.version }; next.payment.status = 'disputed';
  return done(next, command, 'chargeback-opened');
}
export function assessExposure(state: State, command: Meta & { amount: number; evidence: string }) {
  assert(command.actor.role === 'Risk Officer', 'Only risk officers can assess exposure.'); const next = begin(state, command), current = active(next);
  assert(current.status === 'opened' && command.actor.id !== current.owner, 'Independent risk assessment is required.');
  assert(command.evidence.trim().length >= 20, 'Risk evidence must contain at least 20 characters.');
  assert(Number.isInteger(command.amount) && command.amount > 0 && command.amount <= next.payment.amount, 'Exposure must be within the payment amount.');
  assert(current.paymentVersion === next.payment.version, 'Payment version changed.');
  next.exposureAssessments ??= [];
  next.exposureAssessments.push({ id: command.id, caseId: current.id, previousAssessmentId: null, previousExposure: null, exposure: command.amount, evidence: command.evidence.trim(), assessedBy: command.actor.id, paymentVersion: next.payment.version, accountVersion: next.account.version, reserveVersion: next.reserve.version, immutable: true });
  current.status = 'assessed'; current.exposure = command.amount; current.assessor = command.actor.id; current.assessmentId = command.id; current.accountVersion = next.account.version; current.reserveVersion = next.reserve.version;
  return done(next, command, 'chargeback-exposure-assessed');
}
export function reassessExposure(state: State, command: Meta & { amount: number; evidence: string; expectedPaymentVersion: number; expectedAccountVersion: number; expectedReserveVersion: number }) {
  assert(command.actor.role === 'Risk Officer', 'Only risk officers can reassess chargeback exposure.'); const next = begin(state, command), current = active(next);
  assert(current.status === 'assessed' && next.payment.status === 'disputed' && command.actor.id.trim().length > 0 && command.actor.id !== current.owner, 'Independent reassessment is available only before reserve placement.');
  assert(command.expectedPaymentVersion === next.payment.version && command.expectedAccountVersion === next.account.version && command.expectedReserveVersion === next.reserve.version, 'Reviewed payment, account or reserve sources changed. Refresh before reassessment.');
  assert(Number.isSafeInteger(command.amount) && command.amount > 0 && command.amount <= next.payment.amount && command.evidence.trim().length >= 20, 'Reassessment requires positive exposure within the payment and at least 20 characters of new risk evidence.');
  const previous = next.exposureAssessments?.find((item) => item.id === current.assessmentId);
  assert(!current.assessmentId || previous?.caseId === current.id, 'Previous exposure evidence is missing; restore it before reassessment.');
  assert(command.evidence.trim() !== previous?.evidence, 'Reassessment must include new evidence rather than reusing the prior assessment.');
  next.exposureAssessments ??= [];
  next.exposureAssessments.push({ id: command.id, caseId: current.id, previousAssessmentId: current.assessmentId ?? null, previousExposure: current.exposure ?? null, exposure: command.amount, evidence: command.evidence.trim(), assessedBy: command.actor.id, paymentVersion: next.payment.version, accountVersion: next.account.version, reserveVersion: next.reserve.version, immutable: true });
  current.exposure = command.amount; current.assessor = command.actor.id; current.assessmentId = command.id; current.paymentVersion = next.payment.version; current.accountVersion = next.account.version; current.reserveVersion = next.reserve.version;
  return done(next, command, 'chargeback-exposure-reassessed');
}
export function placeReserve(state: State, command: Meta) {
  assert(command.actor.role === 'Treasury Maker', 'Only treasury makers can place reserves.'); const next = begin(state, command), current = active(next);
  assert(current.status === 'assessed' && current.exposure, 'Assessed exposure is required.');
  assert(current.paymentVersion === next.payment.version && current.reserveVersion === next.reserve.version && current.accountVersion === next.account.version, 'Payment, reserve or account changed before placement.');
  assert(next.reserve.available >= current.exposure && next.account.available >= current.exposure, 'Available funds cannot cover exposure.');
  next.reserve.available -= current.exposure; next.reserve.committed += current.exposure; next.reserve.version++; next.account.available -= current.exposure; next.account.restricted += current.exposure; next.account.version++;
  current.reserveVersion = next.reserve.version; current.accountVersion = next.account.version; current.maker = command.actor.id; current.status = 'reserved';
  next.postings.push({ caseId: current.id, id: command.id, kind: 'reserve', debit: current.exposure, credit: current.exposure, immutable: true }); return done(next, command, 'chargeback-reserve-placed');
}
export function approveRecovery(state: State, command: Meta) {
  assert(command.actor.role === 'Treasury Checker', 'Only treasury checkers can approve recovery.'); const next = begin(state, command), current = active(next);
  assert(!pendingReserveAdjustment(next), 'Resolve the pending reserve adjustment before liability approval.');
  assert(current.status === 'reserved' && command.actor.id !== current.maker && command.actor.id !== current.owner, 'Independent checker approval is required.');
  assert(current.accountVersion === next.account.version && current.reserveVersion === next.reserve.version, 'Reserved balances changed before approval.'); current.status = 'approved'; return done(next, command, 'chargeback-recovery-approved');
}
export function adjudicateLiability(state: State, command: Meta & { recoverableAmount: number; evidence: string }) {
  assert(command.actor.role === 'Treasury Checker', 'Only treasury checkers can decide chargeback liability.'); const next = begin(state, command), current = active(next);
  assert(!pendingReserveAdjustment(next), 'Resolve the pending reserve adjustment before liability approval.');
  assert(current.status === 'reserved' && current.exposure && command.actor.id.trim().length > 0 && ![current.owner, current.maker, current.assessor].includes(command.actor.id), 'An independent checker must decide a reserved case.');
  assert(current.paymentVersion === next.payment.version && current.accountVersion === next.account.version && current.reserveVersion === next.reserve.version, 'Payment or reserved balances changed before liability review.');
  assert(Number.isSafeInteger(command.recoverableAmount) && command.recoverableAmount >= 0 && command.recoverableAmount <= current.exposure, 'Recoverable liability must be between zero and reserved exposure.');
  assert(command.evidence.trim().length >= 20, 'Final liability evidence must contain at least 20 characters.');
  next.liabilityDecisions ??= [];
  next.liabilityDecisions.push({ id: command.id, caseId: current.id, reservedExposure: current.exposure, recoverableAmount: command.recoverableAmount, releasedAmount: current.exposure - command.recoverableAmount, evidence: command.evidence.trim(), decidedBy: command.actor.id, immutable: true });
  current.liabilityDecisionId = command.id; current.status = 'approved'; return done(next, command, 'chargeback-liability-decided');
}
export function recoverChargeback(state: State, command: Meta) {
  assert(command.actor.role === 'Treasury Maker', 'Only treasury makers can recover chargebacks.'); const next = begin(state, command), current = active(next);
  assert(current.status === 'approved' && current.exposure && command.actor.id === current.maker, 'Approved case must be recovered by its maker.');
  assert(current.paymentVersion === next.payment.version && current.accountVersion === next.account.version && current.reserveVersion === next.reserve.version, 'Balances changed before recovery.');
  const decisions = current.liabilityDecisionId ? next.liabilityDecisions?.filter((item) => item.id === current.liabilityDecisionId) ?? [] : [], decision = decisions[0];
  assert(!current.liabilityDecisionId || (decisions.length === 1 && decision?.caseId === current.id && decision.reservedExposure === current.exposure && Number.isSafeInteger(decision.recoverableAmount) && Number.isSafeInteger(decision.releasedAmount) && decision.recoverableAmount >= 0 && decision.releasedAmount >= 0 && decision.recoverableAmount + decision.releasedAmount === current.exposure), 'Pinned liability decision is missing or does not reconcile.');
  const recoverable = decision?.recoverableAmount ?? current.exposure, released = current.exposure - recoverable;
  assert(next.account.restricted >= current.exposure && next.reserve.committed >= current.exposure, 'Reserved funds cannot cover the approved disposition.');
  next.account.restricted -= current.exposure; next.account.available += released; next.account.version++; next.reserve.committed -= current.exposure; next.reserve.available += released; next.reserve.version++;
  next.payment.status = recoverable > 0 ? 'recovered' : 'settled'; next.payment.version++; current.status = recoverable > 0 ? 'recovered' : 'cancelled';
  if (recoverable > 0) next.postings.push({ caseId: current.id, id: command.id, kind: 'recovery', debit: recoverable, credit: recoverable, immutable: true });
  if (released > 0) next.postings.push({ caseId: current.id, id: command.id + '-release', kind: 'reserve-release', debit: released, credit: released, immutable: true });
  return done(next, command, recoverable > 0 ? 'chargeback-recovered' : 'chargeback-dismissed-reserve-released');
}
export function closeChargebackCase(state: State, command: Meta & { closingEvidence: string; closedOn: string }) {
  assert(command.actor.role === 'Treasury Checker' && command.actor.id.trim(), 'An identified treasury checker must close a chargeback case.');
  const next = begin(state, command), current = active(next);
  assert(['recovered', 'cancelled'].includes(current.status) && ![current.owner, current.maker, current.assessor].includes(command.actor.id), 'An independently reviewed terminal case is required.');
  assert(next.payment.status !== 'disputed' && next.account.restricted === 0 && next.reserve.committed === 0 && !pendingReserveAdjustment(next), 'All held funds and pending reserve adjustments must be resolved before closure.');
  assert(command.closingEvidence.trim().length >= 20 && /^20\d{2}-\d{2}-\d{2}$/.test(command.closedOn) && !Number.isNaN(Date.parse(command.closedOn)) && new Date(command.closedOn).toISOString().slice(0, 10) === command.closedOn, 'Substantive closing evidence and a valid business date are required.');
  assert(!next.payment.settledOn || command.closedOn >= next.payment.settledOn, 'Case closure cannot precede its settlement date.');
  next.completedCases ??= [];
  assert(!next.completedCases.some(item => item.case.id === current.id || item.payment.id === next.payment.id), 'This payment or case was already closed.');
  const postings = next.postings.filter(item => item.caseId === current.id || (!item.caseId && next.completedCases?.length === 0));
  assert(postings.length > 0 && postings.every(item => (item as { immutable: unknown }).immutable === true && Number.isSafeInteger(item.debit) && item.debit >= 0 && item.debit === item.credit), 'Closure requires intact balanced case posting evidence.');
  const reservePlaced = postings.filter(item => ['reserve', 'reserve-increase'].includes(item.kind)).reduce((sum, item) => sum + item.debit, 0);
  const disposed = postings.filter(item => ['recovery', 'reserve-release'].includes(item.kind)).reduce((sum, item) => sum + item.debit, 0);
  assert(reservePlaced > 0 && reservePlaced === disposed, 'Case reserve placements must equal recovery plus released funds.');
  const adjustments = next.reserveAdjustments?.filter(item => item.caseId === current.id) ?? [];
  next.completedCases.push({ id: command.id, case: structuredClone(current), payment: structuredClone(next.payment), accountId: next.account.id, assessmentIds: (next.exposureAssessments ?? []).filter(item => item.caseId === current.id).map(item => item.id), liabilityDecisionIds: (next.liabilityDecisions ?? []).filter(item => item.caseId === current.id).map(item => item.id), adjustmentIds: adjustments.map(item => item.id), postingIds: postings.map(item => item.id), closingEvidence: command.closingEvidence.trim(), closedBy: command.actor.id, closedOn: command.closedOn, immutable: true });
  next.case = null;
  return done(next, command, 'chargeback-case-closed');
}
export function activateSettledChargebackPayment(state: State, command: Meta & { paymentId: string; expectedPaymentVersion: number }) {
  assert(command.actor.role === 'Disputes Analyst' && command.actor.id.trim(), 'An identified disputes analyst must select a settled payment.');
  const next = begin(state, command);
  assert(!next.case && next.completedCases?.some(item => item.payment.id === next.payment.id), 'Close the current case before selecting another settled payment.');
  assert(next.account.restricted === 0 && next.reserve.committed === 0, 'Unresolved held funds prevent a new chargeback payment.');
  const matches = next.settledPayments?.filter(item => item.id === command.paymentId) ?? [], payment = matches[0];
  assert(matches.length === 1 && payment?.version === command.expectedPaymentVersion && (payment as { status: unknown }).status === 'settled' && payment.accountId === next.account.id && Number.isSafeInteger(payment.amount) && payment.amount > 0 && payment.settlementReference.trim().length >= 8 && /^20\d{2}-\d{2}-\d{2}$/.test(payment.settledOn) && !Number.isNaN(Date.parse(payment.settledOn)) && new Date(payment.settledOn).toISOString().slice(0, 10) === payment.settledOn, 'The selected authoritative merchant settlement is missing, stale or inconsistent.');
  assert(!next.completedCases?.some(item => item.payment.id === payment.id), 'A previously closed payment cannot be selected again.');
  next.payment = payment;
  next.settledPayments = (next.settledPayments ?? []).filter(item => item.id !== payment.id);
  return done(next, command, 'settled-chargeback-payment-selected');
}
export class Repository {
  static key = 'ledgerspring:chargeback-reserve:v1'; private storage: Pick<Storage, 'getItem' | 'setItem'>;
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; }
  read() { const raw = this.storage.getItem(Repository.key); const state = raw ? JSON.parse(raw) as State : structuredClone(initialState); state.liabilityDecisions ??= []; state.exposureAssessments ??= []; state.reserveAdjustments ??= []; state.reserveAdjustmentActions ??= []; state.settledPayments ??= []; state.completedCases ??= []; return state; }
  commit(expected: number, operation: (state: State) => State) { const current = this.read(); assert(current.revision === expected, 'Another session changed chargeback recovery. Refresh before retrying.'); const next = operation(current); this.storage.setItem(Repository.key, JSON.stringify(next)); return next; }
}

export function reserveAdjustmentStatus(state: State, id: string) {
  return state.reserveAdjustmentActions?.filter((action) => action.adjustmentId === id).at(-1)?.action ?? 'pending';
}
export function pendingReserveAdjustment(state: State) {
  return state.reserveAdjustments?.find((item) => item.caseId === state.case?.id && ['pending', 'approved'].includes(reserveAdjustmentStatus(state, item.id)));
}
function adjustmentSources(state: State, adjustment: ReserveAdjustment) {
  const current = active(state);
  assert(current.status === 'reserved' && state.payment.status === 'disputed' && current.id === adjustment.caseId && current.exposure === adjustment.previousExposure, 'The reserved case no longer matches this adjustment.');
  assert(adjustment.paymentVersion === state.payment.version && adjustment.accountVersion === state.account.version && adjustment.reserveVersion === state.reserve.version, 'Reserved payment or balance sources changed. Withdraw this adjustment and review current sources.');
}
export function proposeReserveAdjustment(state: State, command: Meta & { targetExposure: number; evidence: string }) {
  assert(command.actor.role === 'Risk Officer', 'Only risk officers can propose reserve adjustments.');
  const next = begin(state, command), current = active(next);
  assert(current.status === 'reserved' && next.payment.status === 'disputed' && command.actor.id.trim() && ![current.owner, current.maker].includes(command.actor.id), 'Independent risk review of a held reserve is required.');
  assert(!pendingReserveAdjustment(next), 'Resolve the pending reserve adjustment first.');
  assert(typeof current.exposure === 'number' && Number.isSafeInteger(current.exposure) && Number.isSafeInteger(command.targetExposure) && command.targetExposure >= 0 && command.targetExposure <= next.payment.amount && command.targetExposure !== current.exposure && command.evidence.trim().length >= 20, 'A changed reserve amount within the payment and substantive evidence are required.');
  const proposal: ReserveAdjustment = { id: command.id, caseId: current.id, previousExposure: current.exposure, targetExposure: command.targetExposure, evidence: command.evidence.trim(), proposedBy: command.actor.id, paymentVersion: next.payment.version, accountVersion: next.account.version, reserveVersion: next.reserve.version, immutable: true };
  adjustmentSources(next, proposal); next.reserveAdjustments ??= []; next.reserveAdjustments.push(proposal);
  return done(next, command, 'chargeback-reserve-adjustment-proposed');
}
function adjustmentById(state: State, id: string) {
  const matches = state.reserveAdjustments?.filter((item) => item.id === id) ?? [];
  assert(matches.length === 1 && matches[0], 'Reserve adjustment evidence is missing or ambiguous.'); return matches[0];
}
export function reviewReserveAdjustment(state: State, command: Meta & { adjustmentId: string; decision: 'approved' | 'rejected'; evidence: string }) {
  assert(command.actor.role === 'Treasury Checker', 'Only treasury checkers can review reserve adjustments.');
  const next = begin(state, command), current = active(next), proposal = adjustmentById(next, command.adjustmentId);
  assert(reserveAdjustmentStatus(next, proposal.id) === 'pending' && command.actor.id.trim() && ![current.owner, current.maker, current.assessor, proposal.proposedBy].includes(command.actor.id), 'An independent checker must review the pending adjustment.');
  assert(['approved', 'rejected'].includes(command.decision) && command.evidence.trim().length >= 20, 'Adjustment review requires a decision and supporting evidence.');
  adjustmentSources(next, proposal); next.reserveAdjustmentActions ??= []; next.reserveAdjustmentActions.push({ id: command.id, adjustmentId: proposal.id, action: command.decision, actor: command.actor.id, evidence: command.evidence.trim(), immutable: true });
  return done(next, command, `chargeback-reserve-adjustment-${command.decision}`);
}
export function withdrawReserveAdjustment(state: State, command: Meta & { adjustmentId: string; evidence: string }) {
  const next = begin(state, command), proposal = adjustmentById(next, command.adjustmentId);
  assert(command.actor.role === 'Risk Officer' && command.actor.id === proposal.proposedBy && ['pending', 'approved'].includes(reserveAdjustmentStatus(next, proposal.id)), 'Only the proposing risk officer can withdraw an unapplied adjustment.');
  assert(command.evidence.trim().length >= 20, 'Withdrawal requires supporting evidence.');
  next.reserveAdjustmentActions ??= []; next.reserveAdjustmentActions.push({ id: command.id, adjustmentId: proposal.id, action: 'withdrawn', actor: command.actor.id, evidence: command.evidence.trim(), immutable: true });
  return done(next, command, 'chargeback-reserve-adjustment-withdrawn');
}
export function applyReserveAdjustment(state: State, command: Meta & { adjustmentId: string }) {
  assert(command.actor.role === 'Treasury Maker', 'Only treasury makers can adjust held funds.');
  const next = begin(state, command), current = active(next), proposal = adjustmentById(next, command.adjustmentId);
  const reviews = next.reserveAdjustmentActions?.filter((item) => item.adjustmentId === proposal.id && item.action === 'approved') ?? [];
  assert(command.actor.id === current.maker && reserveAdjustmentStatus(next, proposal.id) === 'approved' && reviews.length === 1 && reviews[0]?.immutable === true && ![current.owner, current.maker, current.assessor, proposal.proposedBy].includes(reviews[0].actor) && reviews[0].actor.trim() && reviews[0].evidence.trim().length >= 20, 'The original maker requires an independent approved adjustment.');
  assert((proposal as { immutable: unknown }).immutable === true && Number.isSafeInteger(proposal.previousExposure) && proposal.previousExposure > 0 && Number.isSafeInteger(proposal.targetExposure) && proposal.targetExposure >= 0 && proposal.targetExposure <= next.payment.amount && proposal.targetExposure !== proposal.previousExposure && proposal.evidence.trim().length >= 20, 'Pinned reserve adjustment does not reconcile.');
  adjustmentSources(next, proposal);
  const delta = proposal.targetExposure - proposal.previousExposure;
  assert(next.account.restricted >= proposal.previousExposure && next.reserve.committed >= proposal.previousExposure, 'Held balances cannot cover this adjustment.');
  assert(delta <= 0 || (next.account.available >= delta && next.reserve.available >= delta), 'Available funds cannot cover the reserve increase.');
  next.account.available -= delta; next.account.restricted += delta; next.account.version++; next.reserve.available -= delta; next.reserve.committed += delta; next.reserve.version++;
  current.exposure = proposal.targetExposure; current.paymentVersion = next.payment.version; current.accountVersion = next.account.version; current.reserveVersion = next.reserve.version;
  if (proposal.targetExposure === 0) { current.status = 'cancelled'; next.payment.status = 'settled'; next.payment.version++; current.paymentVersion = next.payment.version; }
  next.postings.push({ caseId: current.id, id: command.id, kind: delta > 0 ? 'reserve-increase' : 'reserve-release', debit: Math.abs(delta), credit: Math.abs(delta), immutable: true });
  next.reserveAdjustmentActions ??= []; next.reserveAdjustmentActions.push({ id: command.id, adjustmentId: proposal.id, action: 'applied', actor: command.actor.id, evidence: proposal.evidence, immutable: true });
  return done(next, command, 'chargeback-reserve-adjustment-applied');
}
