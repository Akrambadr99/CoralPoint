export type PaymentState = 'pending' | 'approved' | 'released' | 'settled' | 'reversed';
export type TreasuryRole = 'Payment Maker' | 'Approver' | 'Controller' | 'Auditor';
export interface LedgerEntry {
    id: string;
    accountId: string;
    amount: number;
    currency: 'USD' | 'EUR';
    bookedAt: string;
    kind: 'payment' | 'receipt' | 'fee' | 'reversal';
    reference: string;
    reverses?: string;
}
export interface PaymentBatch {
    id: string;
    state: PaymentState;
    amount: number;
    currency: 'USD' | 'EUR';
    maker: string;
    approvals: string[];
    beneficiaryFingerprint: string;
    period: string;
}
export interface StatementLine {
    id: string;
    amount: number;
    bookedAt: string;
    reference: string;
}
export function balance(entries: LedgerEntry[], accountId: string) { return entries.filter(e => e.accountId === accountId).reduce((sum, e) => sum + e.amount, 0); }
export function postReversal(entries: LedgerEntry[], entryId: string, role: TreasuryRole): LedgerEntry[] {
    if (role !== 'Controller')
        throw new Error('Controller authority is required for a reversal.');
    const original = entries.find(e => e.id === entryId);
    if (!original)
        throw new Error('Posted entry was not found.');
    if (entries.some(e => e.reverses === entryId))
        throw new Error('Entry already has a compensating reversal.');
    return [...entries, { ...original, id: 'REV-' + original.id, amount: -original.amount, kind: 'reversal', reference: 'Reversal of ' + original.reference, reverses: original.id }];
}
export function approveBatch(batch: PaymentBatch, role: TreasuryRole, user: string, threshold: number): PaymentBatch {
    if (role !== 'Approver' && role !== 'Controller')
        throw new Error('Payment approval permission is required.');
    if (user === batch.maker)
        throw new Error('Maker/checker control prevents self-approval.');
    if (batch.amount > threshold && role !== 'Controller')
        throw new Error('Controller approval is required above the threshold.');
    if (batch.state !== 'pending')
        throw new Error('Only pending batches can be approved.');
    return { ...batch, state: 'approved', approvals: [...batch.approvals, user] };
}
export function detectDuplicate(batch: PaymentBatch, existing: PaymentBatch[]) { return existing.some(item => item.id !== batch.id && item.beneficiaryFingerprint === batch.beneficiaryFingerprint && item.amount === batch.amount && item.currency === batch.currency && ['approved', 'released', 'settled'].includes(item.state)); }
export function reconcile(entries: LedgerEntry[], lines: StatementLine[]) {
    const matched: string[] = [];
    const unmatched: string[] = [];
    for (const line of lines) {
        const match = entries.find(e => e.amount === line.amount && e.reference === line.reference && !matched.includes(e.id));
        if (match)
            matched.push(match.id);
        else
            unmatched.push(line.id);
    }
    return { matched, unmatched };
}
export function closePeriod(period: string, batches: PaymentBatch[]) {
    if (batches.some(b => b.period === period && ['pending', 'approved', 'released'].includes(b.state)))
        throw new Error('Open payment batches must settle or be cancelled before period close.');
    return { period, closedAt: new Date().toISOString() };
}
