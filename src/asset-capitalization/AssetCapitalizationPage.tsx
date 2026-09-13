import { useRef, useState } from 'react';
import { approveCapitalizationPolicy, AssetCapitalizationRepository, postAssetCapitalization, proposeAssetCapitalization, registerCapitalAsset, scheduleAssetDepreciation, verifyCapitalizationReceipt, type AssetCapitalizationState, type AssetRole } from './asset-capitalization';

const actors: Record<AssetRole, string> = { 'Fixed Asset Accountant': 'asset-accountant', 'Procurement Auditor': 'procurement-auditor', 'Finance Controller': 'controller', 'Asset Custodian': 'custodian', 'GL Accountant': 'gl-accountant' };

export function AssetCapitalizationPage() {
  const [repository] = useState(() => new AssetCapitalizationRepository(localStorage));
  const [state, setState] = useState<AssetCapitalizationState>(() => repository.read());
  const [role, setRole] = useState<AssetRole>('Fixed Asset Accountant');
  const [message, setMessage] = useState('');
  const feedback = useRef<HTMLParagraphElement>(null);
  const meta = () => ({ id: crypto.randomUUID(), expectedRevision: state.revision, actor: { id: actors[role], role } });
  const run = (operation: (value: AssetCapitalizationState) => AssetCapitalizationState, success: string) => {
    try { setState(repository.commit(state.revision, operation)); setMessage(success); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Asset capitalization action failed.'); }
    queueMicrotask(() => feedback.current?.focus());
  };
  return <main className="page">
    <header className="page-title"><p>Fixed assets</p><h1>Asset capitalization</h1><p>Verify procurement provenance, post balanced reclassification and schedule exact depreciation.</p></header>
    <section className="workspace-toolbar"><label>Asset role<select value={role} onChange={(event) => { setRole(event.target.value as AssetRole); }}>{Object.keys(actors).map((item) => <option key={item}>{item}</option>)}</select></label><button onClick={() => { setState(repository.read()); setMessage('Asset capitalization refreshed.'); }}>Refresh capitalization</button></section>
    {message && <p ref={feedback} tabIndex={-1} role="status">{message}</p>}
    <section className="card">
      <h2>{state.invoice.id} · {state.capitalization?.status ?? 'not proposed'}</h2>
      <p>Invoice {state.invoice.amountCents} · receipt {state.receipt.status} · period {state.period.id}</p>
      <p>Assets {state.assets.length} · postings {state.postings.length} · schedules {state.schedule.length}</p>
      <p>Monthly depreciation {state.capitalization?.monthlyDepreciationCents ?? 0} · final {state.schedule[0]?.finalCents ?? 0}</p>
      <button disabled={role !== 'Fixed Asset Accountant' || Boolean(state.capitalization)} onClick={() => { run((value) => proposeAssetCapitalization(value, { ...meta(), usefulLifeMonths: 36, residualCents: 0 }), 'Asset capitalization proposed.'); }}>Propose asset capitalization</button>
      <button disabled={role !== 'Procurement Auditor' || state.capitalization?.status !== 'proposed'} onClick={() => { run((value) => verifyCapitalizationReceipt(value, meta()), 'Capitalization receipt verified.'); }}>Verify capitalization receipt</button>
      <button disabled={role !== 'Finance Controller' || state.capitalization?.status !== 'verified'} onClick={() => { run((value) => approveCapitalizationPolicy(value, meta()), 'Capitalization policy approved.'); }}>Approve capitalization policy</button>
      <button disabled={role !== 'Asset Custodian' || state.capitalization?.status !== 'approved'} onClick={() => { run((value) => registerCapitalAsset(value, { ...meta(), serial: 'SCN-004481' }), 'Capital asset registered.'); }}>Register capital asset</button>
      <button disabled={role !== 'GL Accountant' || state.capitalization?.status !== 'registered'} onClick={() => { run((value) => postAssetCapitalization(value, meta()), 'Asset capitalization posted.'); }}>Post asset capitalization</button>
      <button disabled={role !== 'Fixed Asset Accountant' || state.capitalization?.status !== 'posted'} onClick={() => { run((value) => scheduleAssetDepreciation(value, meta()), 'Asset depreciation scheduled.'); }}>Schedule asset depreciation</button>
    </section>
    <section className="card" aria-label="Asset capitalization history"><h2>Capitalization history</h2>{state.events.map((event) => <p key={event.id}>{event.action} · {event.detail}</p>)}</section>
  </main>;
}
