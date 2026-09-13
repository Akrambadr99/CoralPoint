import { describe, expect, it } from 'vitest';
import { certifySettlement, executeSettlement, initialSettlementState, prepareSettlementClose, reconcileSettlement, recordSettlementReturn, recoverReturnedPayment } from './settlement-close';

const meta = (id: string, revision: number, actor: string, role: 'Controller' | 'Reconciliation Analyst' | 'Approver' | 'Treasury Operator') => ({ id, expectedRevision: revision, actor: { id: actor, role } });

function settle() {
  let state = prepareSettlementClose(initialSettlementState, meta('prepare', 0, 'controller', 'Controller'));
  state = reconcileSettlement(state, { ...meta('reconcile', 1, 'analyst', 'Reconciliation Analyst'), statementTotal: 200_000, evidence: 'Bank statement total matches both released payment instructions.' });
  state = certifySettlement(state, meta('certify', 2, 'approver', 'Approver'));
  return executeSettlement(state, meta('execute', 3, 'treasury', 'Treasury Operator'));
}

describe('settlement close dossier', () => {
  it('atomically settles payments and closes the accounting period', () => {
    const state = settle();
    expect(state.account).toMatchObject({ available: 300_000, version: 5 });
    expect(state.batch.payments.every((payment) => payment.status === 'settled')).toBe(true);
    expect(state.period.status).toBe('closed');
    expect(state.postings).toEqual([{ id: 'execute-posting', type: 'settlement', amount: 200_000 }]);
  });

  it('preserves immutable reversal and recovery postings for a returned payment', () => {
    let state = settle();
    state = recordSettlementReturn(state, { ...meta('return', 4, 'treasury', 'Treasury Operator'), paymentId: 'PAY-102', reason: 'Receiving institution returned the transfer after account closure.' });
    state = recoverReturnedPayment(state, { ...meta('recover', 5, 'controller', 'Controller'), paymentId: 'PAY-102' });
    expect(state.account.available).toBe(300_000);
    expect(state.period.status).toBe('closed');
    expect(state.postings.map((posting) => posting.type)).toEqual(['settlement', 'reversal', 'recovery']);
    expect(state.postings[1]?.reverses).toBe('execute-posting');
  });

  it('rejects a duplicate return without adding another reversal', () => {
    let state = settle();
    state = recordSettlementReturn(state, { ...meta('return', 4, 'treasury', 'Treasury Operator'), paymentId: 'PAY-102', reason: 'Receiving institution returned the transfer after account closure.' });
    expect(() => recordSettlementReturn(state, { ...meta('return-again', 5, 'treasury', 'Treasury Operator'), paymentId: 'PAY-102', reason: 'Receiving institution returned the same transfer a second time.' })).toThrow('already returned');
    expect(state.postings.filter((posting) => posting.type === 'reversal')).toHaveLength(1);
  });
});
