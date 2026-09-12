import type { LedgerEntry, StatementLine } from './ledger';
import { matchCandidates } from './matching';
export function ReconciliationBoard({ entries, lines }: {
    entries: LedgerEntry[];
    lines: StatementLine[];
}) {
    const candidates = matchCandidates(entries, lines);
    return <div className="reconciliation-board"><section><header>BANK STATEMENT</header>{lines.map((line) => <article key={line.id}><strong>{line.reference}</strong><span>{line.amount}</span><small>{line.id}</small></article>)}</section><div className="match-links"><span>matching engine</span>{candidates.map((candidate) => <div key={`${candidate.ledgerId}-${candidate.statementId}`}><b>{candidate.score}%</b><i>→</i></div>)}</div><section><header>IMMUTABLE LEDGER</header>{entries.filter((entry) => candidates.some((candidate) => candidate.ledgerId === entry.id)).map((entry) => <article key={entry.id}><strong>{entry.reference}</strong><span>{entry.amount}</span><small>{entry.id}</small></article>)}</section></div>;
}
