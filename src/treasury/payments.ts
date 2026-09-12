import type { PaymentBatch, TreasuryRole } from './ledger';
export interface ReleaseResult {
    batch: PaymentBatch;
    instructionId: string;
    releasedAt: string;
}
export function releaseBatch(batch: PaymentBatch, role: TreasuryRole, availableBalance: number, at: string): ReleaseResult {
    if (role !== 'Controller')
        throw new Error('Only a Controller can release an approved batch to the bank.');
    if (batch.state !== 'approved')
        throw new Error('The batch must be approved before release.');
    if (batch.amount > availableBalance)
        throw new Error('Available cash is below the payment batch total.');
    return { batch: { ...batch, state: 'released' }, instructionId: `BANK-${batch.id}-${at.slice(0, 10)}`, releasedAt: at };
}
export function settleBatch(batch: PaymentBatch, bankReference: string): PaymentBatch {
    if (batch.state !== 'released')
        throw new Error('Only a released batch can be settled.');
    if (bankReference.trim().length < 6)
        throw new Error('A bank settlement reference is required.');
    return { ...batch, state: 'settled' };
}
