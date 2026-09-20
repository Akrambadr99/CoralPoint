import type { BeneficiaryState } from '../beneficiary-control/beneficiary-control';
export type PaymentRunRole = 'Payments Maker' | 'Beneficiary Reviewer' | 'Payments Approver' | 'Bank Operator' | 'Reconciliation Analyst';

export interface PaymentRunState {
  revision: number;
  account: { id: string; availableBalance: number; reservedBalance: number; version: number };
  invoices: { id: string; beneficiaryId: string; amount: number; dueOn: string; version: number; status: 'approved' | 'selected' | 'paid' | 'payment-failed' }[];
  beneficiaries: { id: string; accountLast4: string; version: number; controlVersion?: number; status: 'verified' | 'blocked' }[];
  run: null | { id: string; status: 'draft' | 'beneficiaries-verified' | 'approved' | 'submitted' | 'partially-rejected' | 'recovered' | 'reconciled'; invoiceIds: string[]; total: number; accountVersion: number; invoiceVersions: Record<string, number>; beneficiaryVersions: Record<string, number>; maker: string; reviewer?: string; approver?: string; bankReference?: string };
  payments: { id: string; invoiceId: string; amount: number; status: 'submitted' | 'settled' | 'rejected' | 'recovery-approved'; bankCode?: string; correctionReference?: string }[];
  postings: { id: string; invoiceId: string; debit: string; credit: string; amount: number; immutable: true }[];
  events: { id: string; action: string; actor: string; detail: string }[];
}

export const initialPaymentRunState: PaymentRunState = {
  revision: 0,
  account: { id: 'OPERATING-USD', availableBalance: 420000, reservedBalance: 0, version: 12 },
  invoices: [
    { id: 'INV-401', beneficiaryId: 'BEN-ALPHA', amount: 85000, dueOn: '2026-10-15', version: 5, status: 'approved' },
    { id: 'INV-402', beneficiaryId: 'BEN-BETA', amount: 64000, dueOn: '2026-10-16', version: 8, status: 'approved' },
    { id: 'INV-403', beneficiaryId: 'BEN-GAMMA', amount: 21000, dueOn: '2026-11-20', version: 3, status: 'approved' },
  ],
  beneficiaries: [
    { id: 'BEN-ALPHA', accountLast4: '8012', version: 7, status: 'verified' },
    { id: 'BEN-BETA', accountLast4: '1149', version: 9, controlVersion: 2, status: 'verified' },
    { id: 'BEN-GAMMA', accountLast4: '7720', version: 4, status: 'verified' },
  ],
  run: null,
  payments: [],
  postings: [],
  events: [],
};

interface Meta { id: string; expectedRevision: number; actor: { id: string; role: PaymentRunRole } }
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function begin(state: PaymentRunState, command: Meta) { assert(state.revision === command.expectedRevision, 'Payment run changed. Refresh before retrying.'); assert(!state.events.some((event) => event.id === command.id), 'Command already applied.'); return structuredClone(state); }
function finish(state: PaymentRunState, command: Meta, action: string, detail: string) { state.revision += 1; state.events.push({ id: command.id, action, actor: command.actor.id, detail }); return state; }
function currentRun(state: PaymentRunState) { assert(state.run, 'No payment run exists.'); return state.run; }
function invoice(state: PaymentRunState, id: string) { const item = state.invoices.find((candidate) => candidate.id === id); assert(item, `Invoice ${id} was not found.`); return item; }
function beneficiary(state: PaymentRunState, id: string) { const item = state.beneficiaries.find((candidate) => candidate.id === id); assert(item, `Beneficiary ${id} was not found.`); return item; }
function assertEvidenceCurrent(state: PaymentRunState) { const run = currentRun(state); assert(run.accountVersion === state.account.version, 'Funding account changed after payment-run creation.'); for (const id of run.invoiceIds) { const item = invoice(state, id); assert(run.invoiceVersions[id] === item.version, `${id} changed after payment-run creation.`); const payee = beneficiary(state, item.beneficiaryId); assert(run.beneficiaryVersions[payee.id] === payee.version, `${payee.id} changed after payment-run creation.`); } }

export function createPaymentRun(state: PaymentRunState, command: Meta & { throughDate: string }) {
  assert(command.actor.role === 'Payments Maker', 'Only payment makers can create runs.');
  const next = begin(state, command);
  assert(!next.run, 'An active payment run already exists.');
  const eligible = next.invoices.filter((item) => item.status === 'approved' && item.dueOn <= command.throughDate);
  assert(eligible.length > 0, 'No approved invoices are due for payment.');
  const total = eligible.reduce((sum, item) => sum + item.amount, 0);
  assert(total <= next.account.availableBalance - next.account.reservedBalance, 'Payment run exceeds available liquidity.');
  for (const item of eligible) { item.status = 'selected'; }
  next.run = { id: `${command.id}-run`, status: 'draft', invoiceIds: eligible.map((item) => item.id), total, accountVersion: next.account.version, invoiceVersions: Object.fromEntries(eligible.map((item) => [item.id, item.version])), beneficiaryVersions: Object.fromEntries(eligible.map((item) => { const payee = beneficiary(next, item.beneficiaryId); return [payee.id, payee.version]; })), maker: command.actor.id };
  return finish(next, command, 'payment-run-created', String(total));
}

export function verifyRunBeneficiaries(state: PaymentRunState, command: Meta) {
  assert(command.actor.role === 'Beneficiary Reviewer', 'Only beneficiary reviewers can validate runs.');
  const next = begin(state, command), run = currentRun(next);
  assert(run.status === 'draft' && command.actor.id !== run.maker, 'Independent beneficiary review is required.');
  assertEvidenceCurrent(next);
  for (const id of run.invoiceIds) assert(beneficiary(next, invoice(next, id).beneficiaryId).status === 'verified', `${id} has an unverified beneficiary.`);
  run.status = 'beneficiaries-verified'; run.reviewer = command.actor.id;
  return finish(next, command, 'payment-beneficiaries-verified', String(run.invoiceIds.length));
}

export function approvePaymentRun(state: PaymentRunState, command: Meta) {
  assert(command.actor.role === 'Payments Approver', 'Only payment approvers can approve runs.');
  const next = begin(state, command), run = currentRun(next);
  assert(run.status === 'beneficiaries-verified', 'Beneficiary-verified run is required.');
  assert(command.actor.id !== run.maker && command.actor.id !== run.reviewer, 'Payment approval must be independent.');
  assertEvidenceCurrent(next);
  assert(run.total <= next.account.availableBalance - next.account.reservedBalance, 'Funding account no longer covers the payment run.');
  next.account.reservedBalance += run.total; next.account.version += 1; run.accountVersion = next.account.version; run.status = 'approved'; run.approver = command.actor.id;
  return finish(next, command, 'payment-run-approved', run.id);
}

export function synchronizeActivatedBeneficiary(state: PaymentRunState, beneficiaryControl: BeneficiaryState, command: Meta) {
  assert(command.actor.role === 'Beneficiary Reviewer', 'Only beneficiary reviewers can synchronize controlled beneficiary changes.');
  const next = begin(state, command), payee = beneficiary(next, 'BEN-BETA'), request = beneficiaryControl.request;
  assert(request?.status === 'activated' && beneficiaryControl.beneficiary.status === 'active', 'Activated beneficiary control is required.');
  assert((payee.controlVersion ?? 0) < beneficiaryControl.beneficiary.version, 'Beneficiary control is already synchronized.');
  assert(!next.run || !['submitted', 'partially-rejected', 'recovered', 'reconciled'].includes(next.run.status), 'Submitted payment execution requires its dedicated recovery workflow.');
  const digits = beneficiaryControl.beneficiary.account.replace(/\D/g, ''); assert(digits.length >= 4, 'Controlled beneficiary account is invalid.');
  if (next.run?.status === 'approved') { next.account.reservedBalance -= next.run.total; next.account.version += 1; next.run.accountVersion = next.account.version; }
  payee.accountLast4 = digits.slice(-4); payee.version += 1; payee.controlVersion = beneficiaryControl.beneficiary.version;
  if (next.run) { next.run.status = 'draft'; next.run.beneficiaryVersions[payee.id] = payee.version; delete next.run.reviewer; delete next.run.approver; }
  return finish(next, command, 'activated-beneficiary-synchronized', `${payee.id}:${payee.accountLast4}`);
}

export function submitPaymentRun(state: PaymentRunState, command: Meta & { bankReference: string }) {
  assert(command.actor.role === 'Bank Operator', 'Only bank operators can submit payment runs.');
  const next = begin(state, command), run = currentRun(next);
  assert(run.status === 'approved', 'Approved payment run is required.');
  assertEvidenceCurrent(next);
  assert(/^BANK-[A-Z0-9]{8}$/.test(command.bankReference), 'Valid bank submission reference is required.');
  assert(!next.payments.some((payment) => run.invoiceIds.includes(payment.invoiceId)), 'Payment run was already submitted.');
  next.payments = run.invoiceIds.map((id) => ({ id: `${command.id}-${id}`, invoiceId: id, amount: invoice(next, id).amount, status: 'submitted' }));
  run.status = 'submitted'; run.bankReference = command.bankReference;
  return finish(next, command, 'payment-run-submitted', command.bankReference);
}

export function applyBankResults(state: PaymentRunState, command: Meta & { results: Record<string, 'settled' | 'rejected'> }) {
  assert(command.actor.role === 'Bank Operator', 'Only bank operators can apply bank results.');
  const next = begin(state, command), run = currentRun(next);
  assert(run.status === 'submitted', 'Submitted payment run is required.');
  assert(run.invoiceIds.every((id) => command.results[id]), 'Every submitted invoice requires a bank result.');
  for (const payment of next.payments) { const result = command.results[payment.invoiceId]; assert(result, 'Payment result is missing.'); payment.status = result; if (result === 'rejected') payment.bankCode = 'ACCOUNT-CLOSED'; invoice(next, payment.invoiceId).status = result === 'settled' ? 'paid' : 'payment-failed'; }
  run.status = next.payments.some((payment) => payment.status === 'rejected') ? 'partially-rejected' : 'recovered';
  return finish(next, command, 'bank-results-applied', run.status);
}

export function correctRejectedBeneficiary(state: PaymentRunState, command: Meta & { invoiceId: string; accountLast4: string; reference: string }) {
  assert(command.actor.role === 'Beneficiary Reviewer', 'Only beneficiary reviewers can correct rejected payees.');
  const next = begin(state, command), run = currentRun(next);
  assert(run.status === 'partially-rejected', 'Partially rejected run is required.');
  const payment = next.payments.find((item) => item.invoiceId === command.invoiceId);
  assert(payment?.status === 'rejected' && payment.bankCode === 'ACCOUNT-CLOSED', 'Account-closed rejected payment is required.');
  assert(/^\d{4}$/.test(command.accountLast4) && command.reference.trim().length >= 12, 'Verified beneficiary correction evidence is required.');
  const item = invoice(next, command.invoiceId), payee = beneficiary(next, item.beneficiaryId);
  payee.accountLast4 = command.accountLast4; payee.version += 1; payee.status = 'verified';
  run.beneficiaryVersions[payee.id] = payee.version; payment.correctionReference = command.reference.trim();
  return finish(next, command, 'rejected-beneficiary-corrected', `${payee.id}:${command.accountLast4}`);
}

export function approveRejectedRecovery(state: PaymentRunState, command: Meta & { invoiceId: string }) {
  assert(command.actor.role === 'Payments Approver', 'Only payment approvers can approve recovery.');
  const next = begin(state, command), run = currentRun(next);
  assert(run.status === 'partially-rejected', 'Partially rejected run is required.');
  const payment = next.payments.find((item) => item.invoiceId === command.invoiceId);
  assert(payment?.status === 'rejected', 'Rejected payment is required.');
  assert(payment.bankCode !== 'ACCOUNT-CLOSED' || payment.correctionReference, 'Account-closed rejection requires verified beneficiary correction.');
  const item = invoice(next, command.invoiceId), payee = beneficiary(next, item.beneficiaryId);
  assert(payee.status === 'verified', 'Beneficiary must be reverified before recovery.');
  payment.status = 'recovery-approved'; delete payment.bankCode; item.status = 'selected';
  return finish(next, command, 'payment-recovery-approved', command.invoiceId);
}

export function settleRecovery(state: PaymentRunState, command: Meta & { invoiceId: string }) {
  assert(command.actor.role === 'Bank Operator', 'Only bank operators can settle recovery.');
  const next = begin(state, command), run = currentRun(next);
  const payment = next.payments.find((item) => item.invoiceId === command.invoiceId);
  assert(payment?.status === 'recovery-approved', 'Approved payment recovery is required.');
  payment.status = 'settled'; invoice(next, command.invoiceId).status = 'paid';
  if (next.payments.every((item) => item.status === 'settled')) run.status = 'recovered';
  return finish(next, command, 'payment-recovery-settled', command.invoiceId);
}

export function reconcilePaymentRun(state: PaymentRunState, command: Meta) {
  assert(command.actor.role === 'Reconciliation Analyst', 'Only reconciliation analysts can reconcile runs.');
  const next = begin(state, command), run = currentRun(next);
  assert(run.status === 'recovered' && next.payments.every((payment) => payment.status === 'settled'), 'All payments must settle before reconciliation.');
  assert(!next.postings.some((posting) => run.invoiceIds.includes(posting.invoiceId)), 'Payment run was already reconciled.');
  for (const payment of next.payments) next.postings.push({ id: `${command.id}-${payment.invoiceId}`, invoiceId: payment.invoiceId, debit: 'Accounts payable', credit: next.account.id, amount: payment.amount, immutable: true });
  next.account.availableBalance -= run.total; next.account.reservedBalance -= run.total; next.account.version += 1; run.accountVersion = next.account.version; run.status = 'reconciled';
  return finish(next, command, 'payment-run-reconciled', String(run.total));
}

export class PaymentRunRepository {
  static key = 'ledgerspring:payment-runs:v1'; private storage: Pick<Storage, 'getItem' | 'setItem'>;
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; }
  read() { const raw = this.storage.getItem(PaymentRunRepository.key); return raw ? JSON.parse(raw) as PaymentRunState : structuredClone(initialPaymentRunState); }
  commit(expectedRevision: number, operation: (state: PaymentRunState) => PaymentRunState) { const current = this.read(); assert(current.revision === expectedRevision, 'Another session changed payment runs. Refresh before retrying.'); const next = operation(current); this.storage.setItem(PaymentRunRepository.key, JSON.stringify(next)); return next; }
}
