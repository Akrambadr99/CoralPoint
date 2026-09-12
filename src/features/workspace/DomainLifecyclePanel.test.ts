import { describe, expect, it } from 'vitest';
import type { Entity } from '../../workspace/types';
import { settlementRecovery } from './DomainLifecyclePanel';
const entity = (id: string, kind: string, status: string, fields: Entity['fields'] = {}): Entity => ({ id, kind, status, fields, title: id, revision: 1 });
describe('settlementRecovery', () => {
    it('requires settled state and a posted entry for reversal', () => expect(settlementRecovery(entity('b', 'batch', 'released'), [], 'reverse').blockers).toHaveLength(2));
    it('allows immutable reversal with matching posted evidence', () => expect(settlementRecovery(entity('b', 'batch', 'settled'), [entity('e', 'entry', 'posted', { reference: 'PAY-b' })], 'reverse').ready).toBe(true));
});

import { product } from '../../product/definition';
import { execute, fresh } from '../../workspace/engine';
import type { Snapshot, Value } from '../../workspace/types';
const run = (state: Snapshot, id: string, target: string, operation: string, actorId = 'actor-0', input: Record<string, Value> = {}) => execute(state, { id, entityId: target, operation, actorId, input, expectedRevision: state.revision, type: 'operate' }, product, '2026-09-12T10:00:00Z');
const settlement = () => run(run(run(fresh(product), 'approve', 'batch-1', 'approve', 'actor-2'), 'release', 'batch-1', 'release'), 'settle', 'batch-1', 'settle');
const requested = () => run(settlement(), 'request', 'batch-1', 'request-recovery', 'actor-1', { beneficiary: 'fp:acme:corrected', reason: 'Correct the supplier bank destination.' });
describe('atomic settlement recovery', () => {
    it('preserves original evidence and creates one reversal and approved replacement', () => {
        let state = run(requested(), 'approve-recovery', 'request-1', 'approve-recovery', 'actor-2');
        const original = structuredClone(state.entities.find(item => item.id === 'release-1'));
        state = run(state, 'recover', 'request-1', 'execute-recovery');
        expect(state.entities.find(item => item.id === 'release-1')).toEqual(original);
        expect(state.entities.find(item => item.id === 'batch-1')?.status).toBe('reversed');
        expect(state.entities.find(item => item.id === 'recover-2')).toMatchObject({ status: 'approved', fields: { amount: 450000, maker: 'Omar Saleh', beneficiary: 'fp:acme:corrected' } });
        expect(state.entities.filter(item => item.kind === 'entry')).toHaveLength(2);
        expect(() => run(state, 'again', 'request-1', 'execute-recovery')).toThrow('no longer available');
        state = run(state, 'release-replacement', 'recover-2', 'release');
        expect(state.entities.filter(item => item.kind === 'entry')).toHaveLength(3);
    });
    it('blocks unauthorized approval, direct bypass and duplicate requests', () => {
        const state = requested();
        expect(() => run(state, 'self', 'request-1', 'approve-recovery', 'actor-1')).toThrow('role');
        expect(() => run(state, 'bypass', 'release-1', 'reverse')).toThrow('approved settlement recovery');
        expect(() => run(state, 'duplicate', 'batch-1', 'request-recovery', 'actor-1', { beneficiary: 'fp:acme:corrected', reason: 'Correct the supplier bank destination.' })).toThrow('already exists');
    });
    it('does not post any partial changes when related state becomes invalid', () => {
        let state = run(requested(), 'approve-recovery', 'request-1', 'approve-recovery', 'actor-2');
        const account = state.entities.find(item => item.id === 'account-1');
        if (!account) throw new Error('Missing fixture account');
        account.status = 'closed';
        const before = structuredClone(state);
        expect(() => run(state, 'recover', 'request-1', 'execute-recovery')).toThrow('closed');
        expect(state).toEqual(before);
        state = run(state, 'cancel', 'request-1', 'cancel-recovery', 'actor-1');
        expect(state.entities.filter(item => item.kind === 'entry')).toHaveLength(1);
    });
    it('requires a new approval after a settlement revision changes', () => {
        const state = requested();
        const batch = state.entities.find(item => item.id === 'batch-1');
        if (!batch) throw new Error('Missing fixture batch');
        batch.revision += 1;
        expect(() => run(state, 'stale', 'request-1', 'approve-recovery', 'actor-2')).toThrow('Settlement changed');
    });
});

describe('deterministic statement import', () => {
    it('auto-matches exactly one eligible entry and rejects a duplicate reference', () => {
        let state = run(run(fresh(product), 'approve', 'batch-1', 'approve', 'actor-2'), 'release', 'batch-1', 'release');
        state = run(state, 'import', 'account-1', 'import-statement', 'actor-0', {amount:450000, direction:'debit', reference:'BANK-SEP-001'});
        expect(state.entities.find(item => item.id === 'import-1')).toMatchObject({status:'matched', fields:{matchedEntry:'release-1', reference:'BANK-SEP-001'}});
        const before=structuredClone(state);
        expect(() => run(state, 'duplicate', 'account-1', 'import-statement', 'actor-0', {amount:450000, direction:'debit', reference:'BANK-SEP-001'})).toThrow('already imported');
        expect(state).toEqual(before);
    });
    it('rejects ambiguous matches atomically and preserves unmatched imports', () => {
        let state = fresh(product);
        state.entities.push(entity('entry-a','entry','posted',{account:'account-1',amount:12000,direction:'credit',reference:'CREDIT-A'}));
        state.entities.push(entity('entry-b','entry','posted',{account:'account-1',amount:12000,direction:'credit',reference:'CREDIT-B'}));
        const before=structuredClone(state);
        expect(() => run(state,'ambiguous','account-1','import-statement','actor-0',{amount:12000,direction:'credit',reference:'BANK-CREDIT'})).toThrow('Multiple eligible');
        expect(state).toEqual(before);
        state=run(state,'unmatched','account-1','import-statement','actor-0',{amount:9000,direction:'debit',reference:'BANK-UNKNOWN'});
        expect(state.entities.find(item => item.id === 'unmatched-1')?.status).toBe('unmatched');
    });
});
