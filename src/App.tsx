import { useMemo, useReducer, useState } from 'react'
import { cashForecast, minimumLiquidity } from './treasury/forecast'
import { batch, entries as initialEntries, statement } from './treasury/fixtures'
import { approveBatch, balance, postReversal, type LedgerEntry, type TreasuryRole } from './treasury/ledger'
import { LedgerTape } from './treasury/LedgerTape'
import { PaymentApproval } from './treasury/PaymentApproval'
import { ReconciliationBoard } from './treasury/ReconciliationBoard'

type Book = 'position' | 'payments' | 'reconciliation' | 'forecast' | 'audit ledger'
interface LedgerAction { type: 'reverse'; id: string; role: TreasuryRole }
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
function ledgerReducer(entries: LedgerEntry[], action: LedgerAction) { return postReversal(entries, action.id, action.role) }

function App() {
  const [book, setBook] = useState<Book>('position')
  const [entries, dispatch] = useReducer(ledgerReducer, initialEntries)
  const [role, setRole] = useState<TreasuryRole>('Controller')
  const [message, setMessage] = useState('')
  const operatingBalance = balance(entries, 'OPERATING')
  const forecast = useMemo(() => cashForecast(operatingBalance, [{ id: 'AR-901', on: '2027-03-18', amount: 180_000, confidence: .85, kind: 'receivable' }, { id: 'AP-812', on: '2027-03-19', amount: -285_000, confidence: 1, kind: 'payable' }, { id: 'PAYROLL', on: '2027-03-28', amount: -96_000, confidence: 1, kind: 'payable' }], '2027-03-15', '2027-03-31'), [operatingBalance])

  function reverse(id: string) { try { dispatch({ type: 'reverse', id, role }); setMessage('Compensating entry posted. The original financial event remains unchanged.') } catch (error) { setMessage(error instanceof Error ? error.message : 'The reversal could not be posted.') } }
  function approve() { try { approveBatch(batch, role, 'Rami', 100_000); setMessage('Batch approved under Controller authority and maker/checker control.') } catch (error) { setMessage(error instanceof Error ? error.message : 'Approval failed.') } }

  return <div className="treasury-app"><header className="treasury-header"><div className="treasury-brand"><span>LS</span><div><strong>LedgerSpring</strong><small>TREASURY CONTROL</small></div></div><div className="bank-sync"><i />BANK FEEDS RECONCILED 08:42 UTC</div><label>Control role<select aria-label="Treasury role" value={role} onChange={(event) => { setRole(event.target.value as TreasuryRole) }}><option>Payment Maker</option><option>Approver</option><option>Controller</option><option>Auditor</option></select></label></header>
    <div className="treasury-shell"><nav aria-label="Treasury books"><span>MARCH 2027</span>{(['position', 'payments', 'reconciliation', 'forecast', 'audit ledger'] as Book[]).map((item) => <button key={item} aria-current={book === item ? 'page' : undefined} onClick={() => { setBook(item) }}>{item}</button>)}</nav><main>{message && <p className="treasury-message" role="status">{message}</p>}
      {book === 'position' && <><BookHeading code="CASH POSITION" title="Available liquidity" detail="Balances derive only from posted ledger entries and compensating reversals." /><div className="position-hero"><div><span>OPERATING ACCOUNT</span><strong>{usd.format(operatingBalance)}</strong><small>Ledger balance · USD</small></div><div><span>WEIGHTED MONTH-END</span><strong>{usd.format(forecast.weightedClosing)}</strong><small>Confidence adjusted</small></div><div><span>MINIMUM LIQUIDITY</span><strong>{usd.format(minimumLiquidity(forecast))}</strong><small>Forecast low point</small></div></div><LedgerTape entries={entries} onReverse={reverse} /></>}
      {book === 'payments' && <><BookHeading code="MAKER / CHECKER" title="Payment approvals" detail="Role, threshold, duplicate, and liquidity controls gate bank release." /><PaymentApproval batch={batch} role={role} onApprove={approve} /></>}
      {book === 'reconciliation' && <><BookHeading code="BANK MATCHING" title="Reconciliation workbench" detail="Candidates score exact amount, reference, and booking-date proximity." /><ReconciliationBoard entries={entries} lines={statement} /></>}
      {book === 'forecast' && <><BookHeading code="13-WEEK VIEW" title="Cash forecast" detail="Expected cash and probability-weighted cash remain separate scenarios." /><div className="forecast-track"><div className="opening"><span>OPEN</span><strong>{usd.format(forecast.opening)}</strong></div>{forecast.points.map((point) => <article key={point.on}><time>{point.on.slice(5)}</time><strong>{usd.format(point.weighted)}</strong><small>expected {usd.format(point.expected)}</small></article>)}</div></>}
      {book === 'audit ledger' && <><BookHeading code="POSTED RECORD" title="Immutable audit ledger" detail="Corrections use linked reversals instead of destructive editing." /><LedgerTape entries={entries} onReverse={reverse} /></>}
    </main></div></div>
}

function BookHeading({ code, title, detail }: { code: string; title: string; detail: string }) { return <div className="book-heading"><span>{code}</span><h1>{title}</h1><p>{detail}</p></div> }
export default App
