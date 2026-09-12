/* eslint-disable react-refresh/only-export-components, @typescript-eslint/no-confusing-void-expression */
import { useState } from 'react';
import type { Entity, Snapshot } from '../../workspace/types';
export function reconciliationCandidates(line: Entity | undefined, entities: Entity[]) {
    if (line?.kind !== 'statement') return [];
    return entities.filter((entry) => entry.kind === 'entry' && entry.status === 'posted' && entry.fields['account'] === line.fields['account'] && entry.fields['amount'] === line.fields['amount'] && entry.fields['direction'] === line.fields['direction']).map((entry) => ({ entry, exactReference: entry.fields['reference'] === line.fields['reference'] }));
}
export function DomainWorkflowPanel({ snapshot }: { snapshot: Snapshot }) {
    const lines = snapshot.entities.filter((item) => item.kind === 'statement' && item.status === 'unmatched');
    const [lineId, setLineId] = useState(lines[0]?.id ?? '');
    const line = lines.find((item) => item.id === lineId);
    const matches = reconciliationCandidates(line, snapshot.entities);
    return <section className="sub" aria-label="Reconciliation preview"><h3>Reconciliation preview <span>{matches.length}</span></h3><div className="filters"><select aria-label="Statement line" value={lineId} onChange={(event) => setLineId(event.target.value)}>{lines.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></div>{matches.map(({ entry, exactReference }) => <p key={entry.id}><b>{entry.title}</b><small>{exactReference ? 'Exact reference · ready to match' : 'Amount match · reference review required'}</small></p>)}{line && matches.length === 0 && <p className="empty">No posted entry matches account, amount, and direction.</p>}</section>;
}
