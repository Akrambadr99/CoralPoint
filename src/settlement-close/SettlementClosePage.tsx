import { useRef, useState } from 'react';
import { certifySettlement, executeSettlement, prepareSettlementClose, reconcileSettlement, recordSettlementReturn, recoverReturnedPayment, SettlementCloseRepository, type SettlementRole, type SettlementState } from './settlement-close';

const actorIds: Record<SettlementRole, string> = { Controller: 'controller', 'Reconciliation Analyst': 'analyst', Approver: 'approver', 'Treasury Operator': 'treasury' };

export function SettlementClosePage() {
  const [repository] = useState(() => new SettlementCloseRepository(localStorage));
  const [state, setState] = useState<SettlementState>(() => repository.read());
  const [role, setRole] = useState<SettlementRole>('Controller');
  const [message, setMessage] = useState('');
  const feedback = useRef<HTMLParagraphElement>(null);
  const command = () => ({ id: crypto.randomUUID(), expectedRevision: state.revision, actor: { id: actorIds[role], role } });
  const run = (change: (value: SettlementState) => SettlementState, success: string) => {
    try {
      setState(repository.commit(state.revision, change));
      setMessage(success);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Settlement action failed.');
    }
    queueMicrotask(() => feedback.current?.focus());
  };

  return <main className="page">
    <header className="page-title"><p>Financial close assurance</p><h1>Settlement close dossier</h1><p>Released payments, statement reconciliation, independent certification and immutable recovery postings share one close record.</p></header>
    <section className="workspace-toolbar"><label>Settlement role<select value={role} onChange={(event) => { setRole(event.target.value as SettlementRole); }}>{Object.keys(actorIds).map((item) => <option key={item}>{item}</option>)}</select></label><button onClick={() => { setState(repository.read()); }}>Refresh settlement close</button></section>
    {message && <p ref={feedback} tabIndex={-1} role="status">{message}</p>}
    <div className="cards">
      <section className="card"><h2>Batch {state.batch.id}</h2><p>{state.batch.status} · period {state.period.status} · account {state.account.available}</p><p>Dossier {state.dossier?.status ?? 'not prepared'}</p>
        <button disabled={role !== 'Controller' || Boolean(state.dossier)} onClick={() => { run((value) => prepareSettlementClose(value, command()), 'Settlement close prepared.'); }}>Prepare settlement close</button>
        <button disabled={role !== 'Reconciliation Analyst' || state.dossier?.status !== 'prepared'} onClick={() => { run((value) => reconcileSettlement(value, { ...command(), statementTotal: 200_000, evidence: 'Bank statement total matches both released payment instructions.' }), 'Settlement reconciled.'); }}>Reconcile settlement statement</button>
        <button disabled={role !== 'Approver' || state.dossier?.status !== 'reconciled'} onClick={() => { run((value) => certifySettlement(value, command()), 'Settlement certified.'); }}>Certify settlement close</button>
        <button disabled={role !== 'Treasury Operator' || state.dossier?.status !== 'certified'} onClick={() => { run((value) => executeSettlement(value, command()), 'Settlement executed and period closed.'); }}>Execute settlement</button>
      </section>
      <section className="card"><h2>Return recovery</h2><p>{state.batch.payments.map((payment) => payment.id + ' ' + payment.status).join(' · ')}</p><p>{state.postings.length} immutable postings</p>
        <button disabled={role !== 'Treasury Operator' || state.dossier?.status !== 'settled'} onClick={() => { run((value) => recordSettlementReturn(value, { ...command(), paymentId: 'PAY-102', reason: 'Receiving institution returned the transfer after account closure.' }), 'Settlement return recorded.') }}>Record returned payment</button>
        <button disabled={role !== 'Controller' || state.dossier?.status !== 'recovery-pending'} onClick={() => { run((value) => recoverReturnedPayment(value, { ...command(), paymentId: 'PAY-102' }), 'Returned payment recovered.') }}>Recover returned payment</button>
      </section>
    </div>
    <section aria-label="Settlement close history"><h2>Settlement close history</h2><ol>{state.events.toReversed().map((event) => <li key={event.id}>{event.action} · {event.actor} · {event.detail}</li>)}</ol></section>
  </main>;
}
