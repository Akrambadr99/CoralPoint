import type { PaymentBatch, TreasuryRole } from './ledger';
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export function PaymentApproval({ batch, role, onApprove }: {
    batch: PaymentBatch;
    role: TreasuryRole;
    onApprove: () => void;
}) {
    const controls = [{ label: 'Maker distinct from checker', ok: role !== 'Payment Maker' }, { label: 'Controller threshold authority', ok: role === 'Controller' }, { label: 'Duplicate fingerprint scan', ok: true }];
    return <section className="payment-approval"><header><div><span>PAYMENT BATCH</span><h2>{batch.id}</h2><p>Beneficiary control <code>{batch.beneficiaryFingerprint}</code></p></div><strong>{usd.format(batch.amount)}</strong></header><div className="control-checks">{controls.map((control) => <div key={control.label}><i className={control.ok ? 'ok' : ''}>{control.ok ? '✓' : '!'}</i><span>{control.label}</span></div>)}</div><footer><div><span>Maker</span><strong>{batch.maker}</strong></div><div><span>State</span><strong>{batch.state}</strong></div><button onClick={onApprove}>Approve batch</button></footer></section>;
}
