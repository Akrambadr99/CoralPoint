import { describe, expect, it } from 'vitest';
import { approveHedge, confirmCounterparty, draftHedge, executeDeal, initialFxExposureState, settleHedge, type FxRole } from './fx-exposure';

const meta = (id: string, revision: number, actor: string, role: FxRole) => ({ id, expectedRevision: revision, now: '2026-10-05T12:00:00.000Z', actor: { id: actor, role } });

function approvedHedge() {
  let state = draftHedge(initialFxExposureState, { ...meta('draft', 0, 'analyst', 'Exposure Analyst'), amount: 240000 });
  state = executeDeal(state, meta('deal', 1, 'dealer', 'Treasury Dealer'));
  return approveHedge(state, meta('approve', 2, 'risk', 'Risk Approver'));
}

describe('FX exposure control', () => {
  it('confirms and posts both legs of a fully hedged exposure', () => {
    let state = confirmCounterparty(approvedHedge(), { ...meta('confirm', 3, 'settlement', 'Settlement Officer'), reference: 'CONF-A1B2C3' });
    state = settleHedge(state, meta('settle', 4, 'settlement', 'Settlement Officer'));
    expect(state.exposure.status).toBe('hedged');
    expect(state.position.hedgedAmount).toBe(240000);
    expect(state.postings).toHaveLength(2);
    expect(state.postings.reduce((total, posting) => total + Math.abs(posting.amount), 0)).toBe(499200);
  });

  it('rejects a dealer who also prepared the exposure', () => {
    const state = draftHedge(initialFxExposureState, { ...meta('draft', 0, 'same', 'Exposure Analyst'), amount: 240000 });
    expect(() => executeDeal(state, meta('deal', 1, 'same', 'Treasury Dealer'))).toThrow('independent');
  });

  it('rejects a stale market quote before deal execution', () => {
    const state = draftHedge(initialFxExposureState, { ...meta('draft', 0, 'analyst', 'Exposure Analyst'), amount: 240000 });
    state.quote.version += 1;
    expect(() => executeDeal(state, meta('deal', 1, 'dealer', 'Treasury Dealer'))).toThrow('quote changed');
  });

  it('rejects settlement without a valid counterparty reference', () => {
    expect(() => confirmCounterparty(approvedHedge(), { ...meta('confirm', 3, 'settlement', 'Settlement Officer'), reference: 'bad' })).toThrow('valid counterparty');
  });
});
