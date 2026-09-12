/* eslint-disable react-refresh/only-export-components, @typescript-eslint/no-confusing-void-expression */
import { useState } from 'react';
import type { Entity, Snapshot } from '../../workspace/types';
const numeric = (item: Entity, key: string) => { const value = item.fields[key]; return typeof value === 'number' ? value : 0; };
export function settlementRecovery(batch: Entity | undefined, entries: Entity[], action: string) {
    const blockers: string[] = [];
    if (!batch)
        return { ready: false, blockers: ['Select a payment batch.'], evidence: 0 };
    const matching = entries.filter((item) => item.kind === 'entry' && item.fields['reference'] === `PAY-${batch.id}`);
    if (action === 'retry' && batch.status !== 'released')
        blockers.push('Only a released payment can retry settlement.');
    if (action === 'reverse') {
        if (batch.status !== 'settled')
            blockers.push('Only a settled payment can be reversed.');
        if (!matching.some((item) => item.status === 'posted'))
            blockers.push('A posted payment entry is required for an immutable reversal.');
    }
    if (action === 'escalate' && (!['pending', 'approved'].includes(batch.status) || numeric(batch, 'amount') < 1000000))
        blockers.push('Escalation is reserved for pending high-value payments.');
    return { ready: blockers.length === 0, blockers, evidence: matching.length };
}
export function DomainLifecyclePanel({ snapshot }: { snapshot: Snapshot }) {
    const batches = snapshot.entities.filter((item) => item.kind === 'batch');
    const [batchId, setBatchId] = useState(batches[0]?.id ?? '');
    const [action, setAction] = useState('retry');
    const result = settlementRecovery(batches.find((item) => item.id === batchId), snapshot.entities, action);
    return <section className="sub" aria-label="Settlement recovery planner"><h3>Settlement recovery planner <span>{result.ready ? 'ready' : 'blocked'}</span></h3><div className="filters"><select aria-label="Recovery payment" value={batchId} onChange={(event) => setBatchId(event.target.value)}>{batches.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><select aria-label="Recovery action" value={action} onChange={(event) => setAction(event.target.value)}><option value="retry">retry settlement</option><option value="reverse">post reversal</option><option value="escalate">escalate approval</option></select></div><p><b>{result.evidence} immutable ledger records</b><small>{result.ready ? 'The recovery action has sufficient financial evidence.' : result.blockers.join(' ')}</small></p></section>;
}
