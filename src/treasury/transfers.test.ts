import { describe, expect, it } from 'vitest';
import { product } from '../product/definition';
import { execute, fresh } from '../workspace/engine';
import { accountCash, validateTransfers } from './transfers';
import type { Snapshot, Value } from '../workspace/types';
const at = '2026-09-13T12:00:00Z';
function setup() {
    return execute(fresh(product), { id: 'receiving', expectedRevision: 0, actorId: 'actor-0', type: 'create', kind: 'account',
        title: 'Payroll account', input: { currency: 'USD', opening: 0 } }, product, at);
}
function act(state: Snapshot, operation: string, entityId: string, actorId: string, input: Record<string, Value> = {}) {
    return execute(state, { id: 'c-' + String(state.revision), expectedRevision: state.revision, actorId, type: 'operate', operation, entityId, input }, product, at);
}
function request() { return act(setup(), 'transfer-request', 'account-1', 'actor-1', { target: 'receiving', amount: 100000, reference: 'PAYROLL-01' }); }
describe('paired account transfers', () => {
    it('posts balanced immutable entries after independent approval', () => {
        const state = act(act(request(), 'transfer-approve', 'c-1-1', 'actor-2'), 'transfer-post', 'c-1-1', 'actor-0');
        expect(state.entities.filter(item => item.kind === 'entry')).toHaveLength(2);
        expect(accountCash(state.entities, state.entities.find(item => item.id === 'account-1')!)).toBe(2400000);
        expect(accountCash(state.entities, state.entities.find(item => item.id === 'receiving')!)).toBe(100000);
        expect(() => act(state, 'transfer-post', 'c-1-1', 'actor-0')).toThrow(/current state/);
        const entry = state.entities.find(item => item.kind === 'entry')!;
        expect(() => act(state, 'reverse', entry.id, 'actor-0')).toThrow(/individually/);
    });
    it('rejects self-approval and duplicate references', () => {
        const state = request();
        expect(() => act(state, 'transfer-approve', 'c-1-1', 'actor-1')).toThrow(/role/);
        expect(() => act(state, 'transfer-request', 'account-1', 'actor-1', { target: 'receiving', amount: 100, reference: 'PAYROLL-01' })).toThrow(/already in use/);
    });
    it('rechecks available cash before either ledger leg is posted', () => {
        const state = act(request(), 'transfer-approve', 'c-1-1', 'actor-2');
        state.entities.push({ id: 'spent', kind: 'entry', title: 'Earlier payment', status: 'posted', revision: 1,
            fields: { account: 'account-1', amount: 2450000, direction: 'debit', reference: 'OTHER-PAYMENT' } });
        const before = JSON.stringify(state);
        expect(() => act(state, 'transfer-post', 'c-1-1', 'actor-0')).toThrow(/Available cash changed/);
        expect(JSON.stringify(state)).toBe(before);
    });
    it('rejects stale account configuration and permits cancellation', () => {
        const state = request();state.entities.find(item => item.id === 'receiving')!.revision++;
        expect(() => act(state, 'transfer-approve', 'c-1-1', 'actor-2')).toThrow(/configuration changed/);
        expect(act(state, 'transfer-cancel', 'c-1-1', 'actor-1', { reason: 'Receiving account configuration requires a new request.' }).entities.find(item => item.id === 'c-1-1')?.status).toBe('cancelled');
    });
    it('rejects missing or unbalanced posted ledger legs', () => {
        const state = act(act(request(), 'transfer-approve', 'c-1-1', 'actor-2'), 'transfer-post', 'c-1-1', 'actor-0');
        const entries = state.entities.filter(item => item.kind === 'entry');
        entries[0]!.fields['amount'] = 1;
        expect(() => validateTransfers(state.entities)).toThrow(/intact balanced/);
    });
    it('rejects same-account and cross-currency transfers', () => {
        const state = setup();
        expect(() => act(state, 'transfer-request', 'account-1', 'actor-1', { target: 'account-1', amount: 1, reference: 'SAME-01' })).toThrow(/different open account/);
        state.entities.find(item => item.id === 'receiving')!.fields['currency'] = 'EUR';
        expect(() => act(state, 'transfer-request', 'account-1', 'actor-1', { target: 'receiving', amount: 1, reference: 'EURO-01' })).toThrow(/same currency/);
    });
});
