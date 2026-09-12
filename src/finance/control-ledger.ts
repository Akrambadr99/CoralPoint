export type FinanceRole = 'Controller' | 'Payment Maker' | 'Approver' | 'Auditor';
export interface FinanceActor { id: string; role: FinanceRole }
export interface AccountControl { id: string; balance: number; currency: 'USD' | 'EUR'; restriction: 'none' | 'pending' | 'blocked'; restrictionReason?: string; restrictionRequester?: string }
export interface JournalLine { accountId: string; direction: 'debit' | 'credit'; amount: number }
export interface JournalBatch { id: string; reference: string; maker: string; status: 'draft' | 'submitted' | 'approved' | 'posted' | 'cancelled'; lines: JournalLine[]; checker?: string; revision: number }
export interface PaymentDispute { id: string; paymentId: string; accountId: string; amount: number; openedBy: string; status: 'open' | 'approved' | 'rejected' | 'recovered'; rationale: string; decision?: string; revision: number }
export interface FinanceEvent { id: string; action: string; actor: string; entityId: string; at: string; detail: string }
export interface ControlLedgerState { revision: number; period: 'open' | 'closed'; accounts: AccountControl[]; journals: JournalBatch[]; disputes: PaymentDispute[]; events: FinanceEvent[] }
export const initialControlLedger: ControlLedgerState = { revision: 0, period: 'open', accounts: [
    { id: 'account-operating', balance: 500_000, currency: 'USD', restriction: 'none' },
    { id: 'account-reserve', balance: 250_000, currency: 'USD', restriction: 'none' },
], journals: [], disputes: [], events: [] };
interface Meta { id: string; expectedRevision: number; actor: FinanceActor; at: string }
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
const rationale = (value: string) => { const clean = value.trim(); assert(clean.length >= 20, 'Provide at least 20 characters of rationale.'); return clean; };
function begin(state: ControlLedgerState, meta: Meta) { assert(state.revision === meta.expectedRevision, 'Ledger changed. Refresh before retrying.'); assert(!state.events.some(item => item.id === meta.id), 'Command identifier was already used.'); return structuredClone(state); }
function finish(state: ControlLedgerState, meta: Meta, action: string, entityId: string, detail: string) { state.revision++; state.events.push({ id: meta.id, action, actor: meta.actor.id, entityId, at: meta.at, detail }); return state; }
const account = (state: ControlLedgerState, id: string) => { const item = state.accounts.find(candidate => candidate.id === id); assert(item, 'Account was not found.'); return item; };

export function requestAccountRestriction(state: ControlLedgerState, command: Meta & { accountId: string; reason: string }) {
    assert(command.actor.role === 'Controller', 'Only a controller can request account restriction.'); const next = begin(state, command), target = account(next, command.accountId);
    assert(target.restriction === 'none', 'Account already has a restriction process.'); target.restriction = 'pending'; target.restrictionReason = rationale(command.reason); target.restrictionRequester = command.actor.id;
    return finish(next, command, 'restriction-requested', target.id, target.restrictionReason);
}
export function decideAccountRestriction(state: ControlLedgerState, command: Meta & { accountId: string; approve: boolean; note: string }) {
    assert(command.actor.role === 'Approver', 'Only an approver can decide account restriction.'); const next = begin(state, command), target = account(next, command.accountId);
    assert(target.restriction === 'pending', 'Restriction is no longer pending.'); assert(target.restrictionRequester !== command.actor.id, 'Restriction requires an independent approver.');
    target.restriction = command.approve ? 'blocked' : 'none'; target.restrictionReason = rationale(command.note);
    return finish(next, command, command.approve ? 'restriction-approved' : 'restriction-rejected', target.id, target.restrictionReason);
}
export function liftAccountRestriction(state: ControlLedgerState, command: Meta & { accountId: string; evidence: string }) {
    assert(command.actor.role === 'Controller', 'Only a controller can lift account restriction.'); const next = begin(state, command), target = account(next, command.accountId);
    assert(target.restriction === 'blocked', 'Account is not restricted.'); target.restriction = 'none'; target.restrictionReason = rationale(command.evidence);
    return finish(next, command, 'restriction-lifted', target.id, target.restrictionReason);
}
export function createJournal(state: ControlLedgerState, command: Meta & { reference: string; lines: JournalLine[] }) {
    assert(command.actor.role === 'Payment Maker', 'Only a payment maker can draft journals.'); const next = begin(state, command);
    assert(next.period === 'open', 'Journal period is closed.'); assert(command.reference.trim().length >= 6, 'Journal reference is too short.');
    assert(!next.journals.some(item => item.reference === command.reference.trim() && item.status !== 'cancelled'), 'Journal reference already exists.');
    assert(command.lines.length >= 2 && command.lines.every(line => Number.isSafeInteger(line.amount) && line.amount > 0), 'Journal requires positive whole-cent lines.');
    const debit = command.lines.filter(line => line.direction === 'debit').reduce((sum, line) => sum + line.amount, 0), credit = command.lines.filter(line => line.direction === 'credit').reduce((sum, line) => sum + line.amount, 0);
    assert(debit === credit, 'Journal debits and credits must balance.'); for (const line of command.lines) account(next, line.accountId);
    const journal: JournalBatch = { id: command.id + '-journal', reference: command.reference.trim(), maker: command.actor.id, status: 'draft', lines: structuredClone(command.lines), revision: 1 };
    next.journals.push(journal); return finish(next, command, 'journal-drafted', journal.id, journal.reference);
}
export function submitJournal(state: ControlLedgerState, command: Meta & { journalId: string }) { assert(command.actor.role === 'Payment Maker', 'Only a payment maker can submit journals.'); const next = begin(state, command), item = next.journals.find(row => row.id === command.journalId); assert(item?.status === 'draft', 'Journal is no longer a draft.'); assert(item.maker === command.actor.id, 'Only the journal maker can submit it.'); item.status = 'submitted'; item.revision++; return finish(next, command, 'journal-submitted', item.id, item.reference); }
export function approveJournal(state: ControlLedgerState, command: Meta & { journalId: string; note: string }) { assert(command.actor.role === 'Approver', 'Only an approver can approve journals.'); const next = begin(state, command), item = next.journals.find(row => row.id === command.journalId); assert(item?.status === 'submitted', 'Journal is not awaiting approval.'); assert(item.maker !== command.actor.id, 'Maker cannot approve their journal.'); item.status = 'approved'; item.checker = command.actor.id; item.revision++; return finish(next, command, 'journal-approved', item.id, rationale(command.note)); }
export function postJournal(state: ControlLedgerState, command: Meta & { journalId: string }) {
    assert(command.actor.role === 'Controller', 'Only a controller can post journals.'); const next = begin(state, command), item = next.journals.find(row => row.id === command.journalId);
    assert(item?.status === 'approved', 'Journal is not approved.'); assert(next.period === 'open', 'Journal period is closed.');
    for (const line of item.lines) assert(account(next, line.accountId).restriction === 'none', 'Restricted account blocks journal posting.');
    for (const line of item.lines) { const target = account(next, line.accountId); target.balance += line.direction === 'debit' ? line.amount : -line.amount; assert(target.balance >= 0, 'Journal would overdraw an account.'); }
    item.status = 'posted'; item.revision++; return finish(next, command, 'journal-posted', item.id, item.reference);
}
export function openPaymentDispute(state: ControlLedgerState, command: Meta & { paymentId: string; accountId: string; amount: number; reason: string }) { assert(command.actor.role === 'Payment Maker', 'Only payment operations can open a dispute.'); const next = begin(state, command); account(next, command.accountId); assert(Number.isSafeInteger(command.amount) && command.amount > 0, 'Dispute amount must be positive whole cents.'); assert(!next.disputes.some(item => item.paymentId === command.paymentId && item.status !== 'rejected'), 'Payment already has an active dispute.'); const dispute: PaymentDispute = { id: command.id + '-dispute', paymentId: command.paymentId, accountId: command.accountId, amount: command.amount, openedBy: command.actor.id, status: 'open', rationale: rationale(command.reason), revision: 1 }; next.disputes.push(dispute); return finish(next, command, 'dispute-opened', dispute.id, dispute.rationale); }
export function decidePaymentDispute(state: ControlLedgerState, command: Meta & { disputeId: string; approve: boolean; note: string }) { assert(command.actor.role === 'Approver', 'Only an approver can decide disputes.'); const next = begin(state, command), dispute = next.disputes.find(item => item.id === command.disputeId); assert(dispute?.status === 'open', 'Dispute is no longer open.'); assert(dispute.openedBy !== command.actor.id, 'Dispute requires independent review.'); dispute.status = command.approve ? 'approved' : 'rejected'; dispute.decision = rationale(command.note); dispute.revision++; return finish(next, command, command.approve ? 'dispute-approved' : 'dispute-rejected', dispute.id, dispute.decision); }
export function recoverPaymentDispute(state: ControlLedgerState, command: Meta & { disputeId: string; recoveryReference: string }) { assert(command.actor.role === 'Controller', 'Only a controller can recover disputes.'); const next = begin(state, command), dispute = next.disputes.find(item => item.id === command.disputeId); assert(dispute?.status === 'approved', 'Dispute is not approved for recovery.'); assert(command.recoveryReference.trim().length >= 8, 'Recovery reference is too short.'); account(next, dispute.accountId).balance += dispute.amount; dispute.status = 'recovered'; dispute.revision++; return finish(next, command, 'dispute-recovered', dispute.id, command.recoveryReference.trim()); }

export class ControlLedgerRepository { static readonly key = 'ledgerspring:control-ledger:v1'; private readonly storage: Pick<Storage, 'getItem' | 'setItem'>; constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; } read(): ControlLedgerState { const raw = this.storage.getItem(ControlLedgerRepository.key); return raw ? JSON.parse(raw) as ControlLedgerState : structuredClone(initialControlLedger); } commit(expected: number, change: (state: ControlLedgerState) => ControlLedgerState) { const current = this.read(); assert(current.revision === expected, 'Another session changed the control ledger. Refresh before retrying.'); const next = change(current); this.storage.setItem(ControlLedgerRepository.key, JSON.stringify(next)); return next; } }
