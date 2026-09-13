export type CollectionsRole = 'Collections Analyst' | 'Bank Data Analyst' | 'Collections Checker' | 'GL Accountant';
export type InvoiceFilter = 'all' | 'overdue' | 'unallocated';

export interface CollectionsState {
  revision: number;
  queueVersion: number;
  bankFeedVersion: number;
  filter: InvoiceFilter;
  selectedIds: string[];
  invoices: { id: string; customerId: string; dueDate: string; outstanding: number; version: number; status: 'open' | 'partial' | 'paid' }[];
  receipts: { id: string; customerId: string; amount: number; unallocated: number; version: number; status: 'unmatched' | 'allocated' }[];
  batch: null | { id: string; status: 'draft' | 'approved' | 'posted'; maker: string; checker: string | null; receiptId: string; allocations: { invoiceId: string; amount: number; expectedVersion: number }[] };
  balances: { accountsReceivable: number; unappliedReceipts: number };
  postings: { id: string; account: string; debit: number; credit: number; immutable: true }[];
  events: { id: string; action: string; actor: string; immutable: true }[];
}

export const initialCollectionsState: CollectionsState = {
  revision: 0,
  queueVersion: 14,
  bankFeedVersion: 6,
  filter: 'all',
  selectedIds: [],
  invoices: [
    { id: 'INV-410', customerId: 'CUSTOMER-41', dueDate: '2026-08-15', outstanding: 80000, version: 4, status: 'open' },
    { id: 'INV-411', customerId: 'CUSTOMER-41', dueDate: '2026-08-29', outstanding: 100000, version: 7, status: 'open' },
    { id: 'INV-412', customerId: 'CUSTOMER-42', dueDate: '2026-10-01', outstanding: 60000, version: 2, status: 'open' },
  ],
  receipts: [{ id: 'RECEIPT-770', customerId: 'CUSTOMER-41', amount: 120000, unallocated: 120000, version: 3, status: 'unmatched' }],
  batch: null,
  balances: { accountsReceivable: 240000, unappliedReceipts: 120000 },
  postings: [],
  events: [],
};

interface Meta { id: string; expectedRevision: number; actor: { id: string; role: CollectionsRole } }
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function begin(state: CollectionsState, command: Meta) {
  assert(state.revision === command.expectedRevision, 'Collections queue changed. Refresh before retrying.');
  assert(!state.events.some((event) => event.id === command.id), 'Collections command already applied.');
  return structuredClone(state);
}
function finish(state: CollectionsState, command: Meta, action: string) {
  state.revision += 1;
  state.queueVersion += 1;
  state.events.push({ id: command.id, action, actor: command.actor.id, immutable: true });
  return state;
}
export function visibleInvoices(state: CollectionsState) {
  if (state.filter === 'overdue') return state.invoices.filter((invoice) => invoice.dueDate < '2026-09-14' && invoice.status !== 'paid');
  if (state.filter === 'unallocated') return state.invoices.filter((invoice) => !state.batch?.allocations.some((allocation) => allocation.invoiceId === invoice.id));
  return state.invoices;
}
export function changeInvoiceFilter(state: CollectionsState, command: Meta & { filter: InvoiceFilter }) {
  const next = begin(state, command);
  next.filter = command.filter;
  const visible = new Set(visibleInvoices(next).map((invoice) => invoice.id));
  next.selectedIds = next.selectedIds.filter((id) => visible.has(id));
  return finish(next, command, 'invoice-filter-changed');
}
export function toggleInvoiceSelection(state: CollectionsState, command: Meta & { invoiceId: string }) {
  assert(command.actor.role === 'Collections Analyst', 'Only collections analysts can select invoices.');
  const next = begin(state, command);
  assert(visibleInvoices(next).some((invoice) => invoice.id === command.invoiceId), 'Only visible invoices can be selected.');
  next.selectedIds = next.selectedIds.includes(command.invoiceId) ? next.selectedIds.filter((id) => id !== command.invoiceId) : [...next.selectedIds, command.invoiceId];
  return finish(next, command, 'invoice-selection-changed');
}
export function applyBankReceiptRefresh(state: CollectionsState, command: Meta & { capturedQueueVersion: number; responseVersion: number; receiptVersion: number }) {
  assert(command.actor.role === 'Bank Data Analyst', 'Only bank data analysts can refresh receipts.');
  const next = begin(state, command);
  assert(command.capturedQueueVersion === state.queueVersion, 'Collections queue changed while bank data was loading. Retry refresh.');
  assert(command.responseVersion > next.bankFeedVersion, 'Stale bank receipt response ignored.');
  const receipt = next.receipts[0];
  assert(receipt, 'Seed bank receipt is missing.');
  assert(receipt.version === command.receiptVersion, 'Receipt changed before bank refresh.');
  next.bankFeedVersion = command.responseVersion;
  return finish(next, command, 'bank-receipts-refreshed');
}
export function createAllocationBatch(state: CollectionsState, command: Meta & { receiptId: string; expectedInvoiceVersions: Record<string, number> }) {
  assert(command.actor.role === 'Collections Analyst', 'Only collections analysts can create allocation batches.');
  const next = begin(state, command);
  assert(!next.batch && next.bankFeedVersion === 7, 'Fresh bank data without an active batch is required.');
  assert(next.selectedIds.length === 2, 'Select exactly two invoices for this receipt.');
  const selected = next.selectedIds.map((id) => next.invoices.find((invoice) => invoice.id === id));
  assert(selected.every((invoice) => invoice), 'A selected invoice no longer exists.');
  const invoices = selected as CollectionsState['invoices'];
  const receipt = next.receipts.find((item) => item.id === command.receiptId);
  assert(receipt?.status === 'unmatched', 'An unmatched receipt is required.');
  assert(invoices.every((invoice) => invoice.customerId === receipt.customerId && invoice.status !== 'paid'), 'Invoices must be open for the receipt customer.');
  for (const invoice of invoices) assert(command.expectedInvoiceVersions[invoice.id] === invoice.version, `Invoice ${invoice.id} changed before allocation.`);
  let remaining = receipt.unallocated;
  const allocations = invoices.map((invoice) => { const amount = Math.min(invoice.outstanding, remaining); remaining -= amount; return { invoiceId: invoice.id, amount, expectedVersion: invoice.version }; });
  assert(remaining === 0 && allocations.every((allocation) => allocation.amount > 0), 'Receipt must be allocated completely across selected invoices.');
  next.batch = { id: 'ALLOCATION-770', status: 'draft', maker: command.actor.id, checker: null, receiptId: receipt.id, allocations };
  return finish(next, command, 'allocation-batch-created');
}
export function approveAllocationBatch(state: CollectionsState, command: Meta) {
  assert(command.actor.role === 'Collections Checker', 'Only collections checkers can approve allocations.');
  const next = begin(state, command);
  assert(next.batch?.status === 'draft' && next.batch.maker !== command.actor.id, 'Independent approval of a draft allocation is required.');
  for (const allocation of next.batch.allocations) {
    const invoice = next.invoices.find((item) => item.id === allocation.invoiceId);
    assert(invoice?.version === allocation.expectedVersion, `Invoice ${allocation.invoiceId} became stale before approval.`);
  }
  next.batch.status = 'approved';
  next.batch.checker = command.actor.id;
  return finish(next, command, 'allocation-batch-approved');
}
export function postAllocationBatch(state: CollectionsState, command: Meta) {
  assert(command.actor.role === 'GL Accountant', 'Only GL accountants can post allocations.');
  const next = begin(state, command);
  assert(next.batch?.status === 'approved' && next.batch.checker, 'An independently approved allocation is required.');
  const receipt = next.receipts.find((item) => item.id === next.batch?.receiptId);
  assert(receipt?.status === 'unmatched', 'Receipt was already posted or removed.');
  const total = next.batch.allocations.reduce((sum, allocation) => sum + allocation.amount, 0);
  assert(total === receipt.unallocated, 'Allocation total no longer matches the receipt.');
  for (const allocation of next.batch.allocations) {
    const invoice = next.invoices.find((item) => item.id === allocation.invoiceId);
    assert(invoice?.version === allocation.expectedVersion, `Invoice ${allocation.invoiceId} became stale before posting.`);
    invoice.outstanding -= allocation.amount;
    invoice.status = invoice.outstanding === 0 ? 'paid' : 'partial';
    invoice.version += 1;
  }
  receipt.unallocated = 0;
  receipt.status = 'allocated';
  receipt.version += 1;
  next.balances.accountsReceivable -= total;
  next.balances.unappliedReceipts -= total;
  next.postings.push(
    { id: `${command.id}-debit`, account: 'Unapplied receipts', debit: total, credit: 0, immutable: true },
    { id: `${command.id}-credit`, account: 'Accounts receivable', debit: 0, credit: total, immutable: true },
  );
  next.batch.status = 'posted';
  next.selectedIds = [];
  return finish(next, command, 'allocation-batch-posted');
}

export class CollectionsRepository {
  static key = 'ledgerspring:collections-allocation:v1';
  private storage: Pick<Storage, 'getItem' | 'setItem'>;
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; }
  read() { const raw = this.storage.getItem(CollectionsRepository.key); return raw ? JSON.parse(raw) as CollectionsState : structuredClone(initialCollectionsState); }
  commit(expectedRevision: number, operation: (state: CollectionsState) => CollectionsState) { const state = this.read(); assert(state.revision === expectedRevision, 'Another session changed collections. Refresh before retrying.'); const next = operation(state); this.storage.setItem(CollectionsRepository.key, JSON.stringify(next)); return next; }
}
