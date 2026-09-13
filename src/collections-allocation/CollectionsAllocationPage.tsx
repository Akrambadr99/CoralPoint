import { useRef, useState } from 'react';
import { applyBankReceiptRefresh, approveAllocationBatch, changeInvoiceFilter, CollectionsRepository, createAllocationBatch, postAllocationBatch, toggleInvoiceSelection, visibleInvoices, type CollectionsRole, type CollectionsState, type InvoiceFilter } from './collections-allocation';

const actors: Record<CollectionsRole, string> = { 'Collections Analyst': 'maker-a', 'Bank Data Analyst': 'bank-a', 'Collections Checker': 'checker-a', 'GL Accountant': 'accountant-a' };

export function CollectionsAllocationPage() {
  const [repository] = useState(() => new CollectionsRepository(localStorage));
  const [state, setState] = useState<CollectionsState>(() => repository.read());
  const [role, setRole] = useState<CollectionsRole>('Collections Analyst');
  const [message, setMessage] = useState('');
  const feedback = useRef<HTMLParagraphElement>(null);
  const meta = () => ({ id: crypto.randomUUID(), expectedRevision: state.revision, actor: { id: actors[role], role } });
  const run = (operation: (current: CollectionsState) => CollectionsState, success: string) => {
    try { setState(repository.commit(state.revision, operation)); setMessage(success); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Collections action failed.'); }
    queueMicrotask(() => feedback.current?.focus());
  };

  return <main className="page">
    <header className="page-title"><p>Accounts receivable</p><h1>Collections allocation queue</h1><p>Match one fresh bank receipt across selected overdue invoices with independent approval and atomic posting.</p></header>
    <section className="workspace-toolbar">
      <label>Collections role<select value={role} onChange={(event) => { setRole(event.target.value as CollectionsRole); }}>{Object.keys(actors).map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Invoice filter<select value={state.filter} onChange={(event) => { const filter = event.target.value as InvoiceFilter; run((current) => changeInvoiceFilter(current, { ...meta(), filter }), `Invoice filter changed to ${filter}.`); }}><option value="all">All invoices</option><option value="overdue">Overdue invoices</option><option value="unallocated">Unallocated invoices</option></select></label>
      <button disabled={role !== 'Bank Data Analyst'} onClick={() => { const capturedQueueVersion = state.queueVersion; run((current) => applyBankReceiptRefresh(current, { ...meta(), capturedQueueVersion, responseVersion: 7, receiptVersion: 3 }), 'Bank receipts refreshed with invoice selection preserved.'); }}>Refresh bank receipts</button>
    </section>
    {message && <p ref={feedback} tabIndex={-1} role="status">{message}</p>}
    <section className="suite-table-wrap" aria-label="Invoice results"><table><caption>{visibleInvoices(state).length} visible invoices · {state.selectedIds.length} selected</caption><thead><tr><th>Select</th><th>Invoice</th><th>Customer</th><th>Due</th><th>Outstanding</th><th>Status</th></tr></thead><tbody>{visibleInvoices(state).map((invoice) => <tr key={invoice.id}><td><input type="checkbox" aria-label={`Select ${invoice.id}`} checked={state.selectedIds.includes(invoice.id)} onChange={() => { run((current) => toggleInvoiceSelection(current, { ...meta(), invoiceId: invoice.id }), `${invoice.id} selection updated.`); }} /></td><td>{invoice.id}</td><td>{invoice.customerId}</td><td>{invoice.dueDate}</td><td>{invoice.outstanding}</td><td>{invoice.status}</td></tr>)}</tbody></table></section>
    <section className="card" aria-label="Receipt allocation"><h2>{state.batch?.id ?? 'Receipt allocation'} · {state.batch?.status ?? 'not created'}</h2><p>Receipt {state.receipts[0]?.id} · unallocated {state.receipts[0]?.unallocated}</p><p>Bank feed {state.bankFeedVersion} · selected invoices {state.selectedIds.length}</p><p>Accounts receivable {state.balances.accountsReceivable} · unapplied receipts {state.balances.unappliedReceipts}</p><p>Immutable postings {state.postings.length}</p>
      <button disabled={role !== 'Collections Analyst' || state.selectedIds.length !== 2 || Boolean(state.batch)} onClick={() => { const expectedInvoiceVersions = Object.fromEntries(state.invoices.filter((invoice) => state.selectedIds.includes(invoice.id)).map((invoice) => [invoice.id, invoice.version])); run((current) => createAllocationBatch(current, { ...meta(), receiptId: 'RECEIPT-770', expectedInvoiceVersions }), 'Multi-invoice allocation created.'); }}>Create allocation batch</button>
      <button disabled={role !== 'Collections Checker' || state.batch?.status !== 'draft'} onClick={() => { run((current) => approveAllocationBatch(current, meta()), 'Allocation batch independently approved.'); }}>Approve allocation batch</button>
      <button disabled={role !== 'GL Accountant' || state.batch?.status !== 'approved'} onClick={() => { run((current) => postAllocationBatch(current, meta()), 'Allocation batch posted atomically.'); }}>Post allocation batch</button>
    </section>
    <section className="card" aria-label="Collections history"><h2>Immutable collections activity</h2>{state.events.map((event) => <p key={event.id}>{event.action}</p>)}</section>
  </main>;
}
