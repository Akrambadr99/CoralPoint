export type CustomerCreditRole = 'Credit Analyst' | 'Customer' | 'Collections Manager' | 'Finance Controller' | 'GL Accountant';

export interface CustomerCreditState {
  revision: number;
  account: { id: string; version: number; customerId: string; status: 'active' | 'held'; creditLimit: number; exposure: number };
  invoice: { id: string; version: number; status: 'open' | 'disputed' | 'adjusted'; outstanding: number };
  case: null | { id: string; status: 'assessed' | 'disputed' | 'reviewed' | 'approved' | 'posted' | 'closed'; analyst: string; customer: string | null; reviewer: string | null; proposedCredit: number; accountVersion: number; invoiceVersion: number };
  postings: { id: string; debitAccount: string; creditAccount: string; amount: number; reference: string; immutable: true }[];
  decisions: { id: string; action: string; actor: string; immutable: true }[];
}

export const initialCustomerCreditState: CustomerCreditState = {
  revision: 0,
  account: { id: 'ACCOUNT-210', version: 4, customerId: 'CUSTOMER-210', status: 'active', creditLimit: 100_000, exposure: 120_000 },
  invoice: { id: 'INV-210', version: 3, status: 'open', outstanding: 30_000 },
  case: null,
  postings: [],
  decisions: [],
};

interface Meta { id: string; expectedRevision: number; actor: { id: string; role: CustomerCreditRole } }
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function begin(state: CustomerCreditState, command: Meta) {
  assert(state.revision === command.expectedRevision, 'Customer credit state changed. Refresh before retrying.');
  assert(!state.decisions.some((entry) => entry.id === command.id), 'Credit-control command already applied.');
  return structuredClone(state);
}
function current(state: CustomerCreditState) { assert(state.case, 'No credit-control case exists.'); return state.case; }
function assertCurrent(state: CustomerCreditState) {
  const creditCase = current(state);
  assert(creditCase.accountVersion === state.account.version, 'Customer account changed after credit review began.');
  assert(creditCase.invoiceVersion === state.invoice.version, 'Invoice changed after credit review began.');
}
function sync(state: CustomerCreditState) { const creditCase = current(state); creditCase.accountVersion = state.account.version; creditCase.invoiceVersion = state.invoice.version; }
function finish(state: CustomerCreditState, command: Meta, action: string) { state.revision += 1; state.decisions.push({ id: command.id, action, actor: command.actor.id, immutable: true }); return state; }

export function assessCreditExposure(state: CustomerCreditState, command: Meta) {
  assert(command.actor.role === 'Credit Analyst', 'Only credit analysts can assess customer exposure.');
  const next = begin(state, command);
  assert(!next.case && next.account.status === 'active' && next.account.exposure > next.account.creditLimit, 'An active over-limit account is required.');
  next.account.status = 'held'; next.account.version += 1;
  next.case = { id: 'CREDIT-CASE-210', status: 'assessed', analyst: command.actor.id, customer: null, reviewer: null, proposedCredit: 0, accountVersion: next.account.version, invoiceVersion: next.invoice.version };
  return finish(next, command, 'credit-exposure-assessed');
}

export function submitInvoiceDispute(state: CustomerCreditState, command: Meta & { amount: number; reason: string }) {
  assert(command.actor.role === 'Customer' && command.actor.id === state.account.customerId, 'Only the account customer can submit this dispute.');
  const next = begin(state, command), creditCase = current(next);
  assert(creditCase.status === 'assessed' && next.account.status === 'held', 'An assessed held account is required.'); assertCurrent(next);
  assert(command.amount === 20_000 && command.amount <= next.invoice.outstanding, 'Disputed amount must match the supported service shortfall.');
  assert(command.reason.trim().length >= 20, 'A documented dispute reason is required.');
  next.invoice.status = 'disputed'; next.invoice.version += 1;
  creditCase.status = 'disputed'; creditCase.customer = command.actor.id; creditCase.proposedCredit = command.amount; sync(next);
  return finish(next, command, 'customer-invoice-disputed');
}

export function reviewCreditDispute(state: CustomerCreditState, command: Meta) {
  assert(command.actor.role === 'Collections Manager', 'Only collections managers can review credit disputes.');
  const next = begin(state, command), creditCase = current(next);
  assert(creditCase.status === 'disputed' && command.actor.id !== creditCase.analyst && command.actor.id !== creditCase.customer, 'An independently reviewed customer dispute is required.'); assertCurrent(next);
  creditCase.status = 'reviewed'; creditCase.reviewer = command.actor.id;
  return finish(next, command, 'credit-dispute-reviewed');
}

export function approveCustomerCredit(state: CustomerCreditState, command: Meta) {
  assert(command.actor.role === 'Finance Controller', 'Only finance controllers can approve customer credits.');
  const next = begin(state, command), creditCase = current(next);
  assert(creditCase.status === 'reviewed' && creditCase.reviewer, 'A reviewed credit dispute is required.'); assertCurrent(next);
  assert(creditCase.proposedCredit === next.account.exposure - next.account.creditLimit, 'Credit must reduce exposure exactly to the approved limit.');
  creditCase.status = 'approved';
  return finish(next, command, 'customer-credit-approved');
}

export function postCustomerCredit(state: CustomerCreditState, command: Meta & { reference: string }) {
  assert(command.actor.role === 'GL Accountant', 'Only GL accountants can post customer credits.');
  const next = begin(state, command), creditCase = current(next);
  assert(creditCase.status === 'approved', 'An approved customer credit is required.'); assertCurrent(next);
  assert(command.reference === 'CN-210', 'A verified credit-note reference is required.');
  next.invoice.outstanding -= creditCase.proposedCredit; next.invoice.status = 'adjusted'; next.invoice.version += 1;
  next.account.exposure -= creditCase.proposedCredit; next.account.version += 1;
  next.postings.push({ id: `${command.id}-posting`, debitAccount: 'sales-adjustments', creditAccount: 'accounts-receivable', amount: creditCase.proposedCredit, reference: command.reference, immutable: true });
  creditCase.status = 'posted'; sync(next);
  return finish(next, command, 'customer-credit-posted');
}

export function reopenCustomerAccount(state: CustomerCreditState, command: Meta) {
  assert(command.actor.role === 'Credit Analyst', 'Only credit analysts can reopen customer accounts.');
  const next = begin(state, command), creditCase = current(next);
  assert(creditCase.status === 'posted' && next.postings.length === 1, 'Posted immutable credit evidence is required.'); assertCurrent(next);
  assert(next.account.exposure <= next.account.creditLimit, 'Customer exposure remains above the approved credit limit.');
  next.account.status = 'active'; next.account.version += 1; creditCase.status = 'closed'; sync(next);
  return finish(next, command, 'customer-account-reopened');
}

export class CustomerCreditRepository {
  static key = 'ledgerspring:customer-credit:v1'; private storage: Pick<Storage, 'getItem' | 'setItem'>;
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; }
  read() { const raw = this.storage.getItem(CustomerCreditRepository.key); return raw ? JSON.parse(raw) as CustomerCreditState : structuredClone(initialCustomerCreditState); }
  commit(expectedRevision: number, operation: (state: CustomerCreditState) => CustomerCreditState) { const state = this.read(); assert(state.revision === expectedRevision, 'Another session changed customer credit control. Refresh before retrying.'); const next = operation(state); this.storage.setItem(CustomerCreditRepository.key, JSON.stringify(next)); return next; }
}
