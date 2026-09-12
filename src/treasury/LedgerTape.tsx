import type { LedgerEntry } from './ledger';
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export function LedgerTape({ entries, onReverse }: {
    entries: LedgerEntry[];
    onReverse: (id: string) => void;
}) {
    return <div className="ledger-tape"><div className="tape-head"><span>BOOK DATE</span><span>REFERENCE</span><span>ENTRY TYPE</span><span>AMOUNT</span><span>ACTION</span></div>{entries.map((entry) => <article key={entry.id}><time>{entry.bookedAt}</time><div><strong>{entry.reference}</strong><small>{entry.id}</small></div><span className={entry.kind}>{entry.kind}</span><b className={entry.amount < 0 ? 'negative' : ''}>{usd.format(entry.amount)}</b><button disabled={entry.kind === 'reversal'} onClick={() => { onReverse(entry.id); }}>Post reversal</button></article>)}</div>;
}
