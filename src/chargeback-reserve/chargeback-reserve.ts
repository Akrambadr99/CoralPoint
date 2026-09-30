export type Role = 'Disputes Analyst' | 'Risk Officer' | 'Treasury Maker' | 'Treasury Checker';
export interface LiabilityDecision { id: string; caseId: string; reservedExposure: number; recoverableAmount: number; releasedAmount: number; evidence: string; decidedBy: string; immutable: true }
export interface ExposureAssessment { id: string; caseId: string; previousAssessmentId: string | null; previousExposure: number | null; exposure: number; evidence: string; assessedBy: string; paymentVersion: number; accountVersion: number; reserveVersion: number; immutable: true }
export interface State {
  revision: number;
  payment: { id: string; version: number; status: 'settled' | 'disputed' | 'recovered'; amount: number };
  account: { id: string; version: number; available: number; restricted: number };
  reserve: { version: number; available: number; committed: number };
  case: null | { id: string; status: 'opened' | 'assessed' | 'reserved' | 'approved' | 'recovered' | 'cancelled'; owner: string; paymentVersion: number; accountVersion: number; reserveVersion: number; exposure?: number; maker?: string; assessor?: string; liabilityDecisionId?: string; assessmentId?: string };
  liabilityDecisions?: LiabilityDecision[];
  exposureAssessments?: ExposureAssessment[];
  postings: { id: string; kind: 'reserve' | 'recovery' | 'reserve-release'; debit: number; credit: number; immutable: true }[];
  events: { id: string; action: string; actor: string }[];
}
export const initialState: State = { revision: 0, payment: { id: 'PAY-440', version: 6, status: 'settled', amount: 75000 }, account: { id: 'MERCHANT-8', version: 9, available: 300000, restricted: 0 }, reserve: { version: 4, available: 200000, committed: 0 }, case: null, liabilityDecisions: [], exposureAssessments: [], postings: [], events: [] };
interface Meta { id: string; expectedRevision: number; actor: { id: string; role: Role } }
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function begin(state: State, command: Meta) { assert(state.revision === command.expectedRevision, 'Chargeback case changed. Refresh before retrying.'); assert(!state.events.some((event) => event.id === command.id), 'Command already applied.'); return structuredClone(state); }
function done(state: State, command: Meta, action: string) { state.revision++; state.events.push({ id: command.id, action, actor: command.actor.id }); return state; }
function active(state: State) { assert(state.case, 'No chargeback case exists.'); return state.case; }
export function openCase(state: State, command: Meta) {
  assert(command.actor.role === 'Disputes Analyst', 'Only disputes analysts can open chargebacks.'); const next = begin(state, command);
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
  next.postings.push({ id: command.id, kind: 'reserve', debit: current.exposure, credit: current.exposure, immutable: true }); return done(next, command, 'chargeback-reserve-placed');
}
export function approveRecovery(state: State, command: Meta) {
  assert(command.actor.role === 'Treasury Checker', 'Only treasury checkers can approve recovery.'); const next = begin(state, command), current = active(next);
  assert(current.status === 'reserved' && command.actor.id !== current.maker && command.actor.id !== current.owner, 'Independent checker approval is required.');
  assert(current.accountVersion === next.account.version && current.reserveVersion === next.reserve.version, 'Reserved balances changed before approval.'); current.status = 'approved'; return done(next, command, 'chargeback-recovery-approved');
}
export function adjudicateLiability(state: State, command: Meta & { recoverableAmount: number; evidence: string }) {
  assert(command.actor.role === 'Treasury Checker', 'Only treasury checkers can decide chargeback liability.'); const next = begin(state, command), current = active(next);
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
  if (recoverable > 0) next.postings.push({ id: command.id, kind: 'recovery', debit: recoverable, credit: recoverable, immutable: true });
  if (released > 0) next.postings.push({ id: command.id + '-release', kind: 'reserve-release', debit: released, credit: released, immutable: true });
  return done(next, command, recoverable > 0 ? 'chargeback-recovered' : 'chargeback-dismissed-reserve-released');
}
export class Repository {
  static key = 'ledgerspring:chargeback-reserve:v1'; private storage: Pick<Storage, 'getItem' | 'setItem'>;
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; }
  read() { const raw = this.storage.getItem(Repository.key); const state = raw ? JSON.parse(raw) as State : structuredClone(initialState); state.liabilityDecisions ??= []; state.exposureAssessments ??= []; return state; }
  commit(expected: number, operation: (state: State) => State) { const current = this.read(); assert(current.revision === expected, 'Another session changed chargeback recovery. Refresh before retrying.'); const next = operation(current); this.storage.setItem(Repository.key, JSON.stringify(next)); return next; }
}
