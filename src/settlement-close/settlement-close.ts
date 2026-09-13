export type SettlementRole = 'Controller' | 'Reconciliation Analyst' | 'Approver' | 'Treasury Operator';

export interface SettlementState {
  revision: number;
  period: { id: string; status: 'open' | 'closed' | 'recovery-open'; version: number };
  account: { id: string; available: number; version: number };
  batch: {
    id: string;
    status: 'released' | 'settled' | 'partially-returned' | 'recovered';
    version: number;
    payments: { id: string; amount: number; status: 'released' | 'settled' | 'returned' | 'recovered' }[];
  };
  dossier: {
    id: string;
    owner: string;
    status: 'prepared' | 'reconciled' | 'certified' | 'settled' | 'recovery-pending' | 'recovered';
    periodVersion: number;
    accountVersion: number;
    batchVersion: number;
    expectedTotal: number;
    statementTotal: number;
    analyst?: string;
    approver?: string;
  } | null;
  postings: { id: string; type: 'settlement' | 'reversal' | 'recovery'; amount: number; paymentId?: string; reverses?: string }[];
  events: { id: string; action: string; actor: string; detail: string }[];
}

export const initialSettlementState: SettlementState = {
  revision: 0,
  period: { id: '2026-09-13', status: 'open', version: 6 },
  account: { id: 'operating-clearing', available: 500_000, version: 4 },
  batch: {
    id: 'BATCH-913',
    status: 'released',
    version: 8,
    payments: [
      { id: 'PAY-101', amount: 120_000, status: 'released' },
      { id: 'PAY-102', amount: 80_000, status: 'released' },
    ],
  },
  dossier: null,
  postings: [],
  events: [],
};

interface Meta {
  id: string;
  expectedRevision: number;
  actor: { id: string; role: SettlementRole };
}

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function begin(state: SettlementState, command: Meta) {
  assert(state.revision === command.expectedRevision, 'Settlement close changed. Refresh before retrying.');
  assert(!state.events.some((event) => event.id === command.id), 'Command already applied.');
  return structuredClone(state);
}

function finish(state: SettlementState, command: Meta, action: string, detail: string) {
  state.revision += 1;
  state.events.push({ id: command.id, action, actor: command.actor.id, detail });
  return state;
}

function dossier(state: SettlementState) {
  const current = state.dossier;
  assert(current, 'Settlement dossier does not exist.');
  return current;
}

function batchTotal(state: SettlementState) {
  return state.batch.payments.reduce((sum, payment) => sum + payment.amount, 0);
}

function assertPinned(state: SettlementState) {
  const current = dossier(state);
  assert(current.periodVersion === state.period.version, 'Period changed. Rebuild close evidence.');
  assert(current.accountVersion === state.account.version, 'Settlement account changed. Reconcile again.');
  assert(current.batchVersion === state.batch.version, 'Payment batch changed. Rebuild close evidence.');
}

export function prepareSettlementClose(state: SettlementState, command: Meta) {
  assert(command.actor.role === 'Controller', 'Only controllers can prepare settlement close.');
  const next = begin(state, command);
  assert(next.period.status === 'open', 'Accounting period is not open.');
  assert(next.batch.status === 'released', 'Released payment batch is required.');
  assert(next.batch.payments.every((payment) => payment.status === 'released'), 'Every payment must be released.');
  assert(!next.dossier || ['settled', 'recovered'].includes(next.dossier.status), 'An active settlement dossier exists.');
  const expectedTotal = batchTotal(next);
  assert(next.account.available >= expectedTotal, 'Settlement account has insufficient funds.');
  next.dossier = {
    id: `${command.id}-dossier`,
    owner: command.actor.id,
    status: 'prepared',
    periodVersion: next.period.version,
    accountVersion: next.account.version,
    batchVersion: next.batch.version,
    expectedTotal,
    statementTotal: 0,
  };
  return finish(next, command, 'settlement-close-prepared', String(expectedTotal));
}

export function reconcileSettlement(
  state: SettlementState,
  command: Meta & { statementTotal: number; evidence: string },
) {
  assert(command.actor.role === 'Reconciliation Analyst', 'Only reconciliation analysts can reconcile settlement.');
  const next = begin(state, command);
  const current = dossier(next);
  assert(current.status === 'prepared', 'Prepared settlement close is required.');
  assertPinned(next);
  assert(command.actor.id !== current.owner, 'Reconciliation must be independent from preparation.');
  assert(command.evidence.trim().length >= 20, 'Reconciliation evidence must contain at least 20 characters.');
  assert(command.statementTotal === current.expectedTotal, 'Statement total does not match the released batch.');
  current.statementTotal = command.statementTotal;
  current.analyst = command.actor.id;
  current.status = 'reconciled';
  return finish(next, command, 'settlement-reconciled', String(command.statementTotal));
}

export function certifySettlement(state: SettlementState, command: Meta) {
  assert(command.actor.role === 'Approver', 'Only approvers can certify settlement.');
  const next = begin(state, command);
  const current = dossier(next);
  assert(current.status === 'reconciled', 'Reconciled settlement is required.');
  assertPinned(next);
  assert(command.actor.id !== current.owner && command.actor.id !== current.analyst, 'Certification requires independent approval.');
  current.approver = command.actor.id;
  current.status = 'certified';
  return finish(next, command, 'settlement-certified', current.id);
}

export function executeSettlement(state: SettlementState, command: Meta) {
  assert(command.actor.role === 'Treasury Operator', 'Only treasury operators can execute settlement.');
  const next = begin(state, command);
  const current = dossier(next);
  assert(current.status === 'certified', 'Certified settlement is required.');
  assertPinned(next);
  assert(!next.postings.some((posting) => posting.type === 'settlement'), 'Settlement was already posted.');
  next.account.available -= current.expectedTotal;
  next.account.version += 1;
  next.batch.status = 'settled';
  next.batch.version += 1;
  next.batch.payments.forEach((payment) => { payment.status = 'settled'; });
  next.period.status = 'closed';
  next.period.version += 1;
  next.postings.push({ id: command.id + '-posting', type: 'settlement', amount: current.expectedTotal });
  current.status = 'settled';
  current.accountVersion = next.account.version;
  current.batchVersion = next.batch.version;
  current.periodVersion = next.period.version;
  return finish(next, command, 'settlement-executed', String(current.expectedTotal));
}

export function recordSettlementReturn(
  state: SettlementState,
  command: Meta & { paymentId: string; reason: string },
) {
  assert(command.actor.role === 'Treasury Operator', 'Only treasury operators can record settlement returns.');
  const next = begin(state, command);
  const current = dossier(next);
  assert(!next.postings.some((posting) => posting.type === 'reversal' && posting.paymentId === command.paymentId), 'Payment was already returned.');
  assert(current.status === 'settled', 'Executed settlement is required.');
  assert(command.reason.trim().length >= 20, 'Return reason must contain at least 20 characters.');
  const payment = next.batch.payments.find((item) => item.id === command.paymentId);
  assert(payment?.status === 'settled', 'Settled payment was not found or was already returned.');
  const original = next.postings.find((posting) => posting.type === 'settlement');
  assert(original, 'Original settlement posting was not found.');
  payment.status = 'returned';
  next.batch.status = 'partially-returned';
  next.batch.version += 1;
  next.account.available += payment.amount;
  next.account.version += 1;
  next.period.status = 'recovery-open';
  next.period.version += 1;
  next.postings.push({ id: command.id + '-reversal', type: 'reversal', amount: payment.amount, paymentId: payment.id, reverses: original.id });
  current.status = 'recovery-pending';
  current.accountVersion = next.account.version;
  current.batchVersion = next.batch.version;
  current.periodVersion = next.period.version;
  return finish(next, command, 'settlement-return-recorded', payment.id);
}

export function recoverReturnedPayment(state: SettlementState, command: Meta & { paymentId: string }) {
  assert(command.actor.role === 'Controller', 'Only controllers can authorize returned-payment recovery.');
  const next = begin(state, command);
  const current = dossier(next);
  assert(current.status === 'recovery-pending', 'Returned settlement is not awaiting recovery.');
  assertPinned(next);
  const payment = next.batch.payments.find((item) => item.id === command.paymentId);
  assert(payment?.status === 'returned', 'Returned payment was not found.');
  assert(next.account.available >= payment.amount, 'Settlement account cannot fund recovery.');
  assert(!next.postings.some((posting) => posting.type === 'recovery' && posting.paymentId === payment.id), 'Payment recovery was already posted.');
  next.account.available -= payment.amount;
  next.account.version += 1;
  payment.status = 'recovered';
  next.batch.status = 'recovered';
  next.batch.version += 1;
  next.period.status = 'closed';
  next.period.version += 1;
  next.postings.push({ id: command.id + '-recovery', type: 'recovery', amount: payment.amount, paymentId: payment.id });
  current.status = 'recovered';
  current.accountVersion = next.account.version;
  current.batchVersion = next.batch.version;
  current.periodVersion = next.period.version;
  return finish(next, command, 'returned-payment-recovered', payment.id);
}

export class SettlementCloseRepository {
  static key = 'ledgerspring:settlement-close:v1';
  private storage: Pick<Storage, 'getItem' | 'setItem'>;

  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; }

  read() {
    const raw = this.storage.getItem(SettlementCloseRepository.key);
    return raw ? JSON.parse(raw) as SettlementState : structuredClone(initialSettlementState);
  }

  commit(expectedRevision: number, change: (state: SettlementState) => SettlementState) {
    const current = this.read();
    assert(current.revision === expectedRevision, 'Another session changed settlement close. Refresh before retrying.');
    const next = change(current);
    this.storage.setItem(SettlementCloseRepository.key, JSON.stringify(next));
    return next;
  }
}
