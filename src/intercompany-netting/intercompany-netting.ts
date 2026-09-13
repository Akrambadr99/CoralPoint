export type NettingRole = 'Intercompany Analyst' | 'Balance Analyst' | 'Finance Controller' | 'Treasury Operator' | 'Reconciliation Auditor';
export type ObligationFilter = 'all' | 'due' | 'reciprocal';
export interface NettingState {
  revision: number;
  queueVersion: number;
  balanceFeedVersion: number;
  filter: ObligationFilter;
  selectedIds: string[];
  obligations: { id: string; version: number; debtor: string; creditor: string; amount: number; currency: 'USD' | 'EUR'; dueDate: string; status: 'open' | 'netted' | 'settled' }[];
  entities: { id: string; version: number; cash: number; intercompanyReceivable: number; intercompanyPayable: number }[];
  cycle: null | { id: string; status: 'draft' | 'approved' | 'settled' | 'reconciled'; maker: string; checker: string | null; obligationIds: string[]; expectedVersions: Record<string, number>; balanceFeedVersion: number; payerId: string; payeeId: string; netAmount: number };
  postings: { id: string; entityId: string; account: string; debit: number; credit: number; immutable: true }[];
  statementLinks: { id: string; cycleId: string; amount: number; immutable: true }[];
  events: { id: string; action: string; actor: string; immutable: true }[];
}
export const initialNettingState: NettingState = {
  revision: 0, queueVersion: 17, balanceFeedVersion: 11, filter: 'all', selectedIds: [],
  obligations: [
    { id: 'OBLIGATION-AB-91', version: 5, debtor: 'ENTITY-A', creditor: 'ENTITY-B', amount: 100000, currency: 'USD', dueDate: '2026-09-12', status: 'open' },
    { id: 'OBLIGATION-BA-92', version: 4, debtor: 'ENTITY-B', creditor: 'ENTITY-A', amount: 70000, currency: 'USD', dueDate: '2026-09-13', status: 'open' },
    { id: 'OBLIGATION-AC-93', version: 3, debtor: 'ENTITY-A', creditor: 'ENTITY-C', amount: 45000, currency: 'USD', dueDate: '2026-10-01', status: 'open' },
  ],
  entities: [
    { id: 'ENTITY-A', version: 8, cash: 200000, intercompanyReceivable: 70000, intercompanyPayable: 145000 },
    { id: 'ENTITY-B', version: 6, cash: 100000, intercompanyReceivable: 100000, intercompanyPayable: 70000 },
    { id: 'ENTITY-C', version: 2, cash: 90000, intercompanyReceivable: 45000, intercompanyPayable: 0 },
  ],
  cycle: null, postings: [], statementLinks: [], events: [],
};
interface Meta { id: string; expectedRevision: number; actor: { id: string; role: NettingRole } }
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function begin(state: NettingState, command: Meta) { assert(state.revision === command.expectedRevision, 'Netting queue changed. Refresh before retrying.'); assert(!state.events.some((event) => event.id === command.id), 'Netting command already applied.'); return structuredClone(state); }
function finish(state: NettingState, command: Meta, action: string) { state.revision += 1; state.queueVersion += 1; state.events.push({ id: command.id, action, actor: command.actor.id, immutable: true }); return state; }
export function visibleObligations(state: NettingState) {
  if (state.filter === 'due') return state.obligations.filter((item) => item.dueDate <= '2026-09-14' && item.status === 'open');
  if (state.filter === 'reciprocal') return state.obligations.filter((item) => state.obligations.some((other) => other.debtor === item.creditor && other.creditor === item.debtor && other.status === 'open'));
  return state.obligations;
}
export function changeObligationFilter(state: NettingState, command: Meta & { filter: ObligationFilter }) { const next = begin(state, command); next.filter = command.filter; const visible = new Set(visibleObligations(next).map((item) => item.id)); next.selectedIds = next.selectedIds.filter((id) => visible.has(id)); return finish(next, command, 'obligation-filter-changed'); }
export function toggleNettingObligation(state: NettingState, command: Meta & { obligationId: string }) { assert(command.actor.role === 'Intercompany Analyst', 'Only intercompany analysts can select obligations.'); const next = begin(state, command); assert(visibleObligations(next).some((item) => item.id === command.obligationId), 'Only visible obligations can be selected.'); next.selectedIds = next.selectedIds.includes(command.obligationId) ? next.selectedIds.filter((id) => id !== command.obligationId) : [...next.selectedIds, command.obligationId]; return finish(next, command, 'netting-obligation-selection-changed'); }
export function applyBalanceRefresh(state: NettingState, command: Meta & { capturedQueueVersion: number; responseVersion: number; obligationVersions: Record<string, number>; entityVersions: Record<string, number> }) {
  assert(command.actor.role === 'Balance Analyst', 'Only balance analysts can refresh intercompany balances.'); const next = begin(state, command);
  assert(command.capturedQueueVersion === state.queueVersion, 'Netting queue changed while balances were loading. Retry refresh.'); assert(command.responseVersion > next.balanceFeedVersion, 'Stale balance response ignored.');
  for (const item of next.obligations) assert(command.obligationVersions[item.id] === item.version, `Obligation ${item.id} changed before balance refresh.`);
  for (const entity of next.entities) assert(command.entityVersions[entity.id] === entity.version, `Entity ${entity.id} changed before balance refresh.`);
  next.balanceFeedVersion = command.responseVersion; return finish(next, command, 'intercompany-balances-refreshed');
}
export function createNettingCycle(state: NettingState, command: Meta & { expectedVersions: Record<string, number> }) {
  assert(command.actor.role === 'Intercompany Analyst', 'Only intercompany analysts can create netting cycles.'); const next = begin(state, command);
  assert(!next.cycle && next.balanceFeedVersion === 12, 'Fresh balances without an active cycle are required.'); assert(next.selectedIds.length === 2, 'Select exactly two reciprocal obligations.');
  const obligations = next.selectedIds.map((id) => next.obligations.find((item) => item.id === id)); assert(obligations.every((item) => item), 'A selected obligation no longer exists.'); const selected = obligations as NettingState['obligations']; const first = selected[0]; const second = selected[1]; assert(first && second, 'Two obligations are required.');
  assert(first.status === 'open' && second.status === 'open' && first.currency === second.currency && first.debtor === second.creditor && first.creditor === second.debtor, 'Obligations must be open, same-currency and reciprocal.');
  for (const item of selected) assert(command.expectedVersions[item.id] === item.version, `Obligation ${item.id} changed before netting.`);
  const payerId = first.amount >= second.amount ? first.debtor : second.debtor; const payeeId = payerId === first.debtor ? first.creditor : second.creditor; const netAmount = Math.abs(first.amount - second.amount); assert(netAmount > 0, 'Zero-value netting cycles do not require settlement.');
  for (const item of selected) { item.status = 'netted'; item.version += 1; }
  next.cycle = { id: 'NETTING-AB-12', status: 'draft', maker: command.actor.id, checker: null, obligationIds: next.selectedIds, expectedVersions: Object.fromEntries(selected.map((item) => [item.id, item.version])), balanceFeedVersion: next.balanceFeedVersion, payerId, payeeId, netAmount };
  return finish(next, command, 'intercompany-netting-created');
}
export function approveNettingCycle(state: NettingState, command: Meta) { assert(command.actor.role === 'Finance Controller', 'Only finance controllers can approve netting.'); const next = begin(state, command); assert(next.cycle?.status === 'draft' && next.cycle.maker !== command.actor.id, 'Independent approval of a draft netting cycle is required.'); assert(next.cycle.balanceFeedVersion === next.balanceFeedVersion, 'Intercompany balances became stale before approval.'); next.cycle.checker = command.actor.id; next.cycle.status = 'approved'; return finish(next, command, 'intercompany-netting-approved'); }
export function settleNettingCycle(state: NettingState, command: Meta) {
  assert(command.actor.role === 'Treasury Operator', 'Only treasury operators can settle netting.'); const next = begin(state, command); assert(next.cycle?.status === 'approved' && next.cycle.checker, 'An independently approved netting cycle is required.');
  const payer = next.entities.find((entity) => entity.id === next.cycle?.payerId); const payee = next.entities.find((entity) => entity.id === next.cycle?.payeeId); assert(payer && payee && payer.cash >= next.cycle.netAmount, 'Both settlement entities and sufficient payer cash are required.');
  for (const id of next.cycle.obligationIds) { const item = next.obligations.find((obligation) => obligation.id === id); assert(item, `Obligation ${id} no longer exists.`); assert(item.version === next.cycle.expectedVersions[id] && item.status === 'netted', `Obligation ${id} became stale before settlement.`); item.status = 'settled'; item.version += 1; }
  payer.cash -= next.cycle.netAmount; payee.cash += next.cycle.netAmount; payer.intercompanyPayable -= 100000; payer.intercompanyReceivable -= 70000; payee.intercompanyPayable -= 70000; payee.intercompanyReceivable -= 100000; payer.version += 1; payee.version += 1;
  next.postings.push({ id: `${command.id}-payer`, entityId: payer.id, account: 'Intercompany settlement', debit: next.cycle.netAmount, credit: 0, immutable: true }, { id: `${command.id}-payee`, entityId: payee.id, account: 'Intercompany settlement', debit: 0, credit: next.cycle.netAmount, immutable: true });
  next.cycle.status = 'settled'; return finish(next, command, 'intercompany-netting-settled');
}
export function reconcileNettingCycle(state: NettingState, command: Meta & { statementAmount: number }) { assert(command.actor.role === 'Reconciliation Auditor', 'Only reconciliation auditors can reconcile netting.'); const next = begin(state, command); assert(next.cycle?.status === 'settled' && command.statementAmount === next.cycle.netAmount, 'Settled cycle requires an exact bank statement amount.'); assert(next.postings.reduce((sum, posting) => sum + posting.debit - posting.credit, 0) === 0, 'Netting postings are not balanced.'); next.statementLinks.push({ id: `${command.id}-statement`, cycleId: next.cycle.id, amount: command.statementAmount, immutable: true }); next.cycle.status = 'reconciled'; next.selectedIds = []; return finish(next, command, 'intercompany-netting-reconciled'); }
export class NettingRepository { static key = 'ledgerspring:intercompany-netting:v1'; private storage: Pick<Storage, 'getItem' | 'setItem'>; constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; } read() { const raw = this.storage.getItem(NettingRepository.key); return raw ? JSON.parse(raw) as NettingState : structuredClone(initialNettingState); } commit(expectedRevision: number, operation: (state: NettingState) => NettingState) { const state = this.read(); assert(state.revision === expectedRevision, 'Another session changed intercompany netting. Refresh before retrying.'); const next = operation(state); this.storage.setItem(NettingRepository.key, JSON.stringify(next)); return next; } }
