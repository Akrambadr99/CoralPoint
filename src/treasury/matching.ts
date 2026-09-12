import type { LedgerEntry, StatementLine } from './ledger';
export interface MatchCandidate {
    ledgerId: string;
    statementId: string;
    score: number;
    reasons: string[];
}
export function matchCandidates(entries: LedgerEntry[], lines: StatementLine[]): MatchCandidate[] {
    return lines.flatMap((line) => entries.map((entry) => {
        let score = 0;
        const reasons: string[] = [];
        if (entry.amount === line.amount) {
            score += 60;
            reasons.push('exact amount');
        }
        if (entry.reference === line.reference) {
            score += 30;
            reasons.push('exact reference');
        }
        const days = Math.abs(new Date(entry.bookedAt).getTime() - new Date(line.bookedAt).getTime()) / 86400000;
        if (days <= 2) {
            score += 10;
            reasons.push('booking date within 2 days');
        }
        return { ledgerId: entry.id, statementId: line.id, score, reasons };
    })).filter((candidate) => candidate.score >= 60).sort((a, b) => b.score - a.score);
}
export function acceptMatch(candidates: MatchCandidate[], ledgerId: string, statementId: string): MatchCandidate {
    const candidate = candidates.find((item) => item.ledgerId === ledgerId && item.statementId === statementId);
    if (!candidate)
        throw new Error('The reconciliation candidate is no longer available.');
    if (candidate.score < 70)
        throw new Error('Low-confidence matches require a Controller review.');
    return candidate;
}
