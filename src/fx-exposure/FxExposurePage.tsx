import { useRef, useState } from 'react';
import { approveHedge, confirmCounterparty, draftHedge, executeDeal, FxExposureRepository, settleHedge, type FxExposureState, type FxRole } from './fx-exposure';

const actors: Record<FxRole, string> = {
  'Exposure Analyst': 'exposure-analyst',
  'Treasury Dealer': 'treasury-dealer',
  'Risk Approver': 'risk-approver',
  'Settlement Officer': 'settlement-officer',
};

export function FxExposurePage() {
  const [repository] = useState(() => new FxExposureRepository(localStorage));
  const [state, setState] = useState<FxExposureState>(() => repository.read());
  const [role, setRole] = useState<FxRole>('Exposure Analyst');
  const [message, setMessage] = useState('');
  const feedback = useRef<HTMLParagraphElement>(null);
  const meta = () => ({ id: crypto.randomUUID(), expectedRevision: state.revision, now: '2026-10-05T12:00:00.000Z', actor: { id: actors[role], role } });
  const run = (operation: (value: FxExposureState) => FxExposureState, success: string) => {
    try {
      setState(repository.commit(state.revision, operation));
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'FX action failed.');
    }
    queueMicrotask(() => feedback.current?.focus());
  };
  return <main className="page"><header className="page-title"><p>Treasury risk</p><h1>FX exposure control</h1><p>Size, deal, approve, confirm and settle a version-pinned currency hedge.</p></header><section className="workspace-toolbar"><label>FX role<select value={role} onChange={(event) => { setRole(event.target.value as FxRole); }}>{Object.keys(actors).map((item) => <option key={item}>{item}</option>)}</select></label><button onClick={() => { setState(repository.read()); setMessage('FX exposure refreshed.'); }}>Refresh exposure</button></section>{message && <p ref={feedback} tabIndex={-1} role="status">{message}</p>}<div className="cards"><section className="card"><h2>{state.exposure.id}</h2><p>EUR {state.exposure.amount.toLocaleString()} due {state.exposure.dueOn}</p><p>Hedged EUR {state.position.hedgedAmount.toLocaleString()} · status {state.exposure.status}</p><p>Hedge {state.hedge?.status ?? 'not created'} · USD {state.hedge?.baseAmount.toLocaleString() ?? '—'}</p><button disabled={role !== 'Exposure Analyst' || Boolean(state.hedge)} onClick={() => { run((value) => draftHedge(value, { ...meta(), amount: 240000 }), 'FX hedge drafted.'); }}>Draft full hedge</button><button disabled={role !== 'Treasury Dealer' || state.hedge?.status !== 'draft'} onClick={() => { run((value) => executeDeal(value, meta()), 'FX deal executed.'); }}>Execute FX deal</button><button disabled={role !== 'Risk Approver' || state.hedge?.status !== 'dealt'} onClick={() => { run((value) => approveHedge(value, meta()), 'FX hedge approved.'); }}>Approve FX hedge</button><button disabled={role !== 'Settlement Officer' || state.hedge?.status !== 'approved'} onClick={() => { run((value) => confirmCounterparty(value, { ...meta(), reference: 'CONF-A1B2C3' }), 'Counterparty confirmed.'); }}>Confirm counterparty</button><button disabled={role !== 'Settlement Officer' || state.hedge?.status !== 'confirmed'} onClick={() => { run((value) => settleHedge(value, meta()), 'FX hedge settled.'); }}>Settle FX hedge</button></section><section className="card"><h2>Immutable postings</h2>{state.postings.length === 0 ? <p>No settlement postings.</p> : state.postings.map((posting) => <p key={posting.id}>{posting.account} · {posting.currency} {posting.amount.toLocaleString()}</p>)}</section></div><section aria-label="FX history"><h2>FX history</h2><ol>{state.events.toReversed().map((event) => <li key={event.id}>{event.action} · {event.actor} · {event.detail}</li>)}</ol></section></main>;
}
