import { describe, expect, it } from 'vitest';
import { cashForecast, minimumLiquidity } from './forecast';
import { entries, statement } from './fixtures';
import { acceptMatch, matchCandidates } from './matching';
import { releaseBatch, settleBatch } from './payments';
import { batch } from './fixtures';
describe('payment release and settlement', () => {
    it('enforces approval, controller release, liquidity, and bank evidence', () => {
        const approved = { ...batch, state: 'approved' as const };
        expect(releaseBatch(approved, 'Controller', 500000, '2027-03-15T09:00:00Z')).toMatchObject({ instructionId: 'BANK-PB-240-2027-03-15', batch: { state: 'released' } });
        expect(() => releaseBatch(batch, 'Controller', 500000, '2027-03-15')).toThrow(/approved/);
        expect(() => releaseBatch(approved, 'Approver', 500000, '2027-03-15')).toThrow(/Controller/);
        expect(() => releaseBatch(approved, 'Controller', 20, '2027-03-15')).toThrow(/cash/);
        const released = { ...batch, state: 'released' as const };
        expect(settleBatch(released, 'BR-90211').state).toBe('settled');
        expect(() => settleBatch(approved, 'BR-90211')).toThrow(/released/);
        expect(() => settleBatch(released, 'bad')).toThrow(/reference/);
    });
});
describe('reconciliation and liquidity forecast', () => {
    it('scores candidates from amount, reference, and booking proximity', () => {
        const candidates = matchCandidates(entries, statement);
        expect(candidates[0]).toMatchObject({ ledgerId: 'L-101', statementId: 'S-1', score: 100 });
        expect(acceptMatch(candidates, 'L-101', 'S-1').score).toBe(100);
        expect(() => acceptMatch(candidates, 'missing', 'S-1')).toThrow(/no longer available/);
        expect(() => acceptMatch([{ ledgerId: 'L', statementId: 'S', score: 60, reasons: ['exact amount'] }], 'L', 'S')).toThrow(/Low-confidence/);
    });
    it('keeps expected and confidence-weighted cash positions separate', () => {
        const forecast = cashForecast(100000, [
            { id: 'r1', on: '2027-03-18', amount: 50000, confidence: .8, kind: 'receivable' },
            { id: 'p1', on: '2027-03-19', amount: -120000, confidence: 1, kind: 'payable' },
            { id: 'later', on: '2027-04-10', amount: 1000000, confidence: .2, kind: 'receivable' },
        ], '2027-03-15', '2027-03-31');
        expect(forecast).toMatchObject({ opening: 100000, closing: 30000, weightedClosing: 20000 });
        expect(minimumLiquidity(forecast)).toBe(20000);
    });
});
