import{describe,expect,it}from'vitest';import{approveRecovery,assessExposure,initialState,openCase,placeReserve,recoverChargeback,type Role}from'./chargeback-reserve';const m=(id:string,r:number,a:string,role:Role)=>({id,expectedRevision:r,actor:{id:a,role}});describe('chargeback reserve',()=>{it('recovers an independently approved dispute through immutable reserve postings',()=>{let s=openCase(initialState,m('o',0,'analyst','Disputes Analyst'));s=assessExposure(s,{...m('a',1,'risk','Risk Officer'),amount:75000,evidence:'Issuer evidence confirms the full disputed settlement exposure.'});s=placeReserve(s,m('r',2,'maker','Treasury Maker'));s=approveRecovery(s,m('v',3,'checker','Treasury Checker'));s=recoverChargeback(s,m('x',4,'maker','Treasury Maker'));expect(s.payment.status).toBe('recovered');expect(s.account).toMatchObject({available:225000,restricted:0});expect(s.reserve).toMatchObject({available:125000,committed:0});expect(s.postings).toHaveLength(2)});it('rejects reserve placement after an account version conflict',()=>{let s=openCase(initialState,m('o',0,'analyst','Disputes Analyst'));s=assessExposure(s,{...m('a',1,'risk','Risk Officer'),amount:75000,evidence:'Issuer evidence confirms the full disputed settlement exposure.'});s.account.version++;expect(()=>placeReserve(s,m('r',2,'maker','Treasury Maker'))).toThrow('changed')})});

import { activateSettledChargebackPayment, closeChargebackCase, adjudicateLiability, Repository } from './chargeback-reserve';
function reservedCase() { let state = openCase(initialState, m('open', 0, 'analyst', 'Disputes Analyst')); state = assessExposure(state, { ...m('assess', 1, 'risk', 'Risk Officer'), amount: 75000, evidence: 'Issuer confirms an unsettled dispute for the payment.' }); return placeReserve(state, m('reserve', 2, 'maker', 'Treasury Maker')); }
describe('final chargeback liability', () => {
  it('posts partial recovery and releases the remainder without rewriting reserve evidence', () => {
    const reserved = reservedCase(), originalPosting = structuredClone(reserved.postings[0]);
    let state = adjudicateLiability(reserved, { ...m('decision', 3, 'checker', 'Treasury Checker'), recoverableAmount: 45000, evidence: 'Issuer final decision limits merchant liability to 45000 cents.' });
    expect(state.account).toEqual(reserved.account); expect(state.reserve).toEqual(reserved.reserve);
    state = recoverChargeback(state, m('post', 4, 'maker', 'Treasury Maker'));
    expect(state.account).toMatchObject({ available: 255000, restricted: 0 }); expect(state.reserve).toMatchObject({ available: 155000, committed: 0 });
    expect(state.postings[0]).toEqual(originalPosting); expect(state.postings.slice(1)).toMatchObject([{ kind: 'recovery', debit: 45000, credit: 45000 }, { kind: 'reserve-release', debit: 30000, credit: 30000 }]);
    expect(state.liabilityDecisions?.[0]).toMatchObject({ reservedExposure: 75000, recoverableAmount: 45000, releasedAmount: 30000, immutable: true }); expect(reserved.account.restricted).toBe(75000);
  });
  it('dismisses zero liability while restoring both available balances exactly', () => {
    let state = adjudicateLiability(reservedCase(), { ...m('dismiss', 3, 'checker', 'Treasury Checker'), recoverableAmount: 0, evidence: 'Issuer has dismissed the claim after reviewing delivery evidence.' });
    state = recoverChargeback(state, m('post', 4, 'maker', 'Treasury Maker'));
    expect(state.payment.status).toBe('settled'); expect(state.case?.status).toBe('cancelled'); expect(state.account.available).toBe(initialState.account.available); expect(state.reserve.available).toBe(initialState.reserve.available);
    expect(state.postings).toHaveLength(2); expect(state.postings[1]?.kind).toBe('reserve-release');
  });
  it('rejects self approval, insufficient evidence and out-of-range liability atomically', () => {
    const state = reservedCase(), snapshot = structuredClone(state), command = { ...m('decision', 3, 'checker', 'Treasury Checker'), recoverableAmount: 45000, evidence: 'Issuer has supplied final adjudication and evidence.' };
    expect(() => adjudicateLiability(state, { ...command, actor: { id: 'risk', role: 'Treasury Checker' } })).toThrow('independent');
    expect(() => adjudicateLiability(state, { ...command, recoverableAmount: 75001 })).toThrow('reserved exposure');
    expect(() => adjudicateLiability(state, { ...command, evidence: 'missing' })).toThrow('evidence'); expect(state).toEqual(snapshot);
  });
  it('rejects stale balances or missing pinned liability before any funds move', () => {
    const decided = adjudicateLiability(reservedCase(), { ...m('decision', 3, 'checker', 'Treasury Checker'), recoverableAmount: 45000, evidence: 'Issuer final decision confirms the partial liability.' });
    const stale = structuredClone(decided); stale.account.version++;
    expect(() => recoverChargeback(stale, m('post', 4, 'maker', 'Treasury Maker'))).toThrow('changed');
    const missing = structuredClone(decided); missing.liabilityDecisions = []; const snapshot = structuredClone(missing);
    expect(() => recoverChargeback(missing, m('post', 4, 'maker', 'Treasury Maker'))).toThrow('Pinned liability'); expect(missing).toEqual(snapshot);
  });
  it('loads legacy reserves without inventing a liability decision', () => {
    const legacy = reservedCase(); delete legacy.liabilityDecisions;
    const repository = new Repository({ getItem: () => JSON.stringify(legacy), setItem: () => undefined });
    expect(repository.read().liabilityDecisions).toEqual([]); expect(repository.read().case?.status).toBe('reserved');
  });
});

it('rejects balanced but negative or fractional persisted liability before posting funds', () => {
  const decided = adjudicateLiability(reservedCase(), { ...m('decision', 3, 'checker', 'Treasury Checker'), recoverableAmount: 45000, evidence: 'Issuer evidence records final merchant liability for this payment.' });
  for (const [recoverableAmount, releasedAmount] of [[-1, 75001], [45000.5, 29999.5]]) {
    const malformed = structuredClone(decided), decision = malformed.liabilityDecisions?.[0]; if (!decision) throw new Error('Expected pinned decision.');
    decision.recoverableAmount = recoverableAmount ?? 0; decision.releasedAmount = releasedAmount ?? 0; const snapshot = structuredClone(malformed);
    expect(() => recoverChargeback(malformed, m('post', 4, 'maker', 'Treasury Maker'))).toThrow('Pinned liability'); expect(malformed).toEqual(snapshot);
  }
  const duplicate = structuredClone(decided), decision = duplicate.liabilityDecisions?.[0]; if (!decision) throw new Error('Expected pinned decision.'); duplicate.liabilityDecisions?.push(structuredClone(decision));
  expect(() => recoverChargeback(duplicate, m('post', 4, 'maker', 'Treasury Maker'))).toThrow('Pinned liability');
  expect(() => adjudicateLiability(reservedCase(), { ...m('blank', 3, '', 'Treasury Checker'), recoverableAmount: 45000, evidence: 'A review must identify the independent authorizing checker.' })).toThrow('independent');
});

import type { LiabilityDecision } from './chargeback-reserve';
it('ignores unpinned orphan decision data when executing an existing full-liability approval', () => {
  const approved = approveRecovery(reservedCase(), m('approve', 3, 'checker', 'Treasury Checker'));
  approved.liabilityDecisions = [{ id: undefined, caseId: approved.case?.id, reservedExposure: 75000, recoverableAmount: 0, releasedAmount: 75000, evidence: 'Unrelated damaged legacy receipt must never authorize fund release.', decidedBy: 'checker', immutable: true } as unknown as LiabilityDecision];
  const posted = recoverChargeback(approved, m('post', 4, 'maker', 'Treasury Maker'));
  expect(posted.account).toMatchObject({ available: 225000, restricted: 0 }); expect(posted.reserve).toMatchObject({ available: 125000, committed: 0 }); expect(posted.postings[1]).toMatchObject({ kind: 'recovery', debit: 75000 }); expect(posted.liabilityDecisions).toEqual(approved.liabilityDecisions);
});

import { reassessExposure } from './chargeback-reserve';
it('reassesses changed authoritative sources without moving funds or replacing prior evidence', () => {
  let state = openCase(initialState, m('open-reassess', 0, 'analyst', 'Disputes Analyst')); state = assessExposure(state, { ...m('risk-initial', 1, 'risk', 'Risk Officer'), amount: 75000, evidence: 'Initial issuer evidence supports full payment exposure.' });
  const originalEvidence = structuredClone(state.exposureAssessments); state.account.version++; state.reserve.version++; const account = structuredClone(state.account), reserve = structuredClone(state.reserve);
  expect(() => placeReserve(state, m('blocked-placement', 2, 'maker', 'Treasury Maker'))).toThrow('changed');
  const reviewed = reassessExposure(state, { ...m('reassess', 2, 'risk', 'Risk Officer'), amount: 50000, evidence: 'Updated issuer evidence supports only the outstanding contested items.', expectedPaymentVersion: state.payment.version, expectedAccountVersion: state.account.version, expectedReserveVersion: state.reserve.version });
  expect(reviewed.account).toEqual(account); expect(reviewed.reserve).toEqual(reserve); expect(reviewed.exposureAssessments?.[0]).toEqual(originalEvidence?.[0]); expect(reviewed.exposureAssessments?.[1]).toMatchObject({ previousAssessmentId: 'risk-initial', previousExposure: 75000, exposure: 50000 });
  const reserved = placeReserve(reviewed, m('place-reviewed', 3, 'maker', 'Treasury Maker')); expect(reserved.account).toMatchObject({ available: 250000, restricted: 50000 }); expect(reserved.reserve.committed).toBe(50000);
});
it('rejects stale, reused, unauthorized or post-reserve reassessment without changing balances', () => {
  let state = openCase(initialState, m('open', 0, 'analyst', 'Disputes Analyst')); state = assessExposure(state, { ...m('initial', 1, 'risk', 'Risk Officer'), amount: 75000, evidence: 'Initial issuer evidence supports full payment exposure.' });
  const command = { ...m('review', 2, 'risk', 'Risk Officer'), amount: 50000, evidence: 'Independent updated evidence supports a revised exposure.', expectedPaymentVersion: state.payment.version, expectedAccountVersion: state.account.version, expectedReserveVersion: state.reserve.version }, snapshot = structuredClone(state);
  expect(() => reassessExposure(state, { ...command, expectedAccountVersion: 1 })).toThrow('sources changed'); expect(() => reassessExposure(state, { ...command, evidence: state.exposureAssessments?.[0]?.evidence ?? '' })).toThrow('new evidence'); expect(() => reassessExposure(state, { ...command, actor: { id: 'analyst', role: 'Risk Officer' } })).toThrow('Independent'); expect(state).toEqual(snapshot);
  const reserved = placeReserve(state, m('reserve', 2, 'maker', 'Treasury Maker')); expect(() => reassessExposure(reserved, { ...command, expectedRevision: 3 })).toThrow('before reserve');
});
it('reassesses legacy exposure without inventing missing original assessment evidence', () => {
  const legacy = assessExposure(openCase(initialState, m('legacy-open', 0, 'analyst', 'Disputes Analyst')), { ...m('legacy-assess', 1, 'risk', 'Risk Officer'), amount: 75000, evidence: 'Legacy issuer assessment supports the disputed payment amount.' }); delete legacy.case!.assessmentId; delete legacy.exposureAssessments;
  const reviewed = reassessExposure(legacy, { ...m('legacy-review', 2, 'risk', 'Risk Officer'), amount: 50000, evidence: 'Current risk evidence supports explicit reassessment of this legacy case.', expectedPaymentVersion: legacy.payment.version, expectedAccountVersion: legacy.account.version, expectedReserveVersion: legacy.reserve.version });
  expect(reviewed.exposureAssessments).toHaveLength(1); expect(reviewed.exposureAssessments?.[0]).toMatchObject({ previousAssessmentId: null, previousExposure: 75000 });
});

import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChargebackReservePage } from './ChargebackReservePage';
it('preserves the risk reassessment draft while refreshing a legitimately changed case', async () => {
  localStorage.clear(); const user = userEvent.setup(); render(createElement(ChargebackReservePage)); await user.click(screen.getByRole('button', { name: 'Open chargeback case' })); await user.selectOptions(screen.getByLabelText('Chargeback role'), 'Risk Officer'); await user.click(screen.getByRole('button', { name: 'Assess chargeback exposure' }));
  await user.type(screen.getByLabelText('Updated risk evidence'), 'Fresh issuer schedule supports only the remaining contested items.');
  const sibling = new Repository(localStorage), current = sibling.read(); sibling.commit(current.revision, (value) => reassessExposure(value, { ...m('sibling-review', current.revision, 'risk', 'Risk Officer'), amount: 60000, evidence: 'Another risk session reviewed intermediate issuer evidence.', expectedPaymentVersion: current.payment.version, expectedAccountVersion: current.account.version, expectedReserveVersion: current.reserve.version }));
  await user.click(screen.getByRole('button', { name: 'Reassess chargeback exposure' })); expect(screen.getByRole('status')).toHaveTextContent('Another session changed'); await user.click(screen.getByRole('button', { name: 'Refresh chargeback' }));
  expect(screen.getByLabelText('Reviewed exposure (cents)')).toHaveValue(50000); expect(screen.getByLabelText('Updated risk evidence')).toHaveValue('Fresh issuer schedule supports only the remaining contested items.'); await user.click(screen.getByRole('button', { name: 'Reassess chargeback exposure' }));
  expect(sibling.read().case?.exposure).toBe(50000); expect(sibling.read().exposureAssessments).toHaveLength(3); expect(sibling.read().account.restricted).toBe(0); localStorage.clear();
});

import { applyReserveAdjustment, pendingReserveAdjustment, proposeReserveAdjustment, reserveAdjustmentStatus, reviewReserveAdjustment, withdrawReserveAdjustment } from './chargeback-reserve';
const reserveEvidence = 'Updated issuer evidence supports the reviewed restricted balance.';
function approvedAdjustment(targetExposure: number) {
  const state = proposeReserveAdjustment(reservedCase(), { ...m('resize', 3, 'risk', 'Risk Officer'), targetExposure, evidence: reserveEvidence });
  return reviewReserveAdjustment(state, { ...m('review-resize', 4, 'checker', 'Treasury Checker'), adjustmentId: 'resize', decision: 'approved', evidence: 'Independent checker reviewed the issuer evidence and reserve exposure.' });
}
it('reduces held funds atomically and preserves original reserve and approved evidence', () => {
  const approved = approvedAdjustment(50000), before = structuredClone(approved);
  const applied = applyReserveAdjustment(approved, { ...m('apply-resize', 5, 'maker', 'Treasury Maker'), adjustmentId: 'resize' });
  expect(applied.account).toMatchObject({ available: 250000, restricted: 50000 }); expect(applied.reserve).toMatchObject({ available: 150000, committed: 50000 }); expect(applied.case?.exposure).toBe(50000);
  expect(applied.account.available + applied.account.restricted).toBe(initialState.account.available); expect(applied.reserve.available + applied.reserve.committed).toBe(initialState.reserve.available);
  expect(applied.postings[0]).toEqual(before.postings[0]); expect(applied.reserveAdjustments).toEqual(before.reserveAdjustments); expect(applied.reserveAdjustmentActions?.slice(0, 1)).toEqual(before.reserveAdjustmentActions); expect(applied.postings[1]).toMatchObject({ kind: 'reserve-release', debit: 25000, credit: 25000 }); expect(approved).toEqual(before);
  const decided = approveRecovery(applied, m('recovery-review', 6, 'checker', 'Treasury Checker')); const recovered = recoverChargeback(decided, m('recover', 7, 'maker', 'Treasury Maker')); expect(recovered.account.restricted).toBe(0); expect(recovered.postings[2]?.debit).toBe(50000);
});
it('increases an independently reviewed reduced hold and refuses insufficient funds atomically', () => {
  let smaller = applyReserveAdjustment(approvedAdjustment(50000), { ...m('reduce', 5, 'maker', 'Treasury Maker'), adjustmentId: 'resize' });
  smaller = proposeReserveAdjustment(smaller, { ...m('increase', 6, 'risk', 'Risk Officer'), targetExposure: 65000, evidence: reserveEvidence }); smaller = reviewReserveAdjustment(smaller, { ...m('review-increase', 7, 'checker', 'Treasury Checker'), adjustmentId: 'increase', decision: 'approved', evidence: reserveEvidence });
  const scarce = structuredClone(smaller); scarce.account.available = 10000; const original = structuredClone(scarce); expect(() => applyReserveAdjustment(scarce, { ...m('apply', 8, 'maker', 'Treasury Maker'), adjustmentId: 'increase' })).toThrow('Available funds'); expect(scarce).toEqual(original);
  const applied = applyReserveAdjustment(smaller, { ...m('apply', 8, 'maker', 'Treasury Maker'), adjustmentId: 'increase' }); expect(applied.account.restricted).toBe(65000); expect(applied.reserve.committed).toBe(65000); expect(applied.postings.at(-1)).toMatchObject({ kind: 'reserve-increase', debit: 15000 });
});
it('releases a zero-target hold and settles the payment without fabricating recovery', () => {
  const state = applyReserveAdjustment(approvedAdjustment(0), { ...m('release', 5, 'maker', 'Treasury Maker'), adjustmentId: 'resize' }); expect(state.payment.status).toBe('settled'); expect(state.case?.status).toBe('cancelled'); expect(state.account.available).toBe(initialState.account.available); expect(state.reserve.available).toBe(initialState.reserve.available); expect(state.postings).toHaveLength(2); expect(state.postings[1]?.kind).toBe('reserve-release');
});
it('requires independent review, blocks competing liability, and allows source-stale withdrawal with immutable approval', () => {
  const pending = proposeReserveAdjustment(reservedCase(), { ...m('resize', 3, 'risk', 'Risk Officer'), targetExposure: 50000, evidence: reserveEvidence }); const snapshot = structuredClone(pending);
  expect(() => approveRecovery(pending, m('competing', 4, 'checker', 'Treasury Checker'))).toThrow('pending reserve'); expect(() => reviewReserveAdjustment(pending, { ...m('self', 4, 'risk', 'Treasury Checker'), adjustmentId: 'resize', decision: 'approved', evidence: reserveEvidence })).toThrow('independent'); expect(pending).toEqual(snapshot);
  const stale = approvedAdjustment(50000); stale.account.version++; const original = structuredClone(stale); expect(() => applyReserveAdjustment(stale, { ...m('apply', 5, 'maker', 'Treasury Maker'), adjustmentId: 'resize' })).toThrow('sources changed'); expect(stale).toEqual(original);
  const withdrawn = withdrawReserveAdjustment(stale, { ...m('withdraw', 5, 'risk', 'Risk Officer'), adjustmentId: 'resize', evidence: 'Withdraw stale approval for a fresh source reconciliation.' }); expect(withdrawn.account).toEqual(stale.account); expect(withdrawn.reserveAdjustmentActions?.[0]).toEqual(stale.reserveAdjustmentActions?.[0]); expect(reserveAdjustmentStatus(withdrawn, 'resize')).toBe('withdrawn'); expect(pendingReserveAdjustment(withdrawn)).toBeUndefined();
});
it('rejects malformed pinned adjustments and loads old saved reserves without invented approvals', () => {
  const malformed = approvedAdjustment(50000); malformed.reserveAdjustments![0]!.targetExposure = -1; const snapshot = structuredClone(malformed); expect(() => applyReserveAdjustment(malformed, { ...m('apply', 5, 'maker', 'Treasury Maker'), adjustmentId: 'resize' })).toThrow('does not reconcile'); expect(malformed).toEqual(snapshot);
  const legacy = reservedCase(), repository = new Repository({ getItem: () => JSON.stringify(legacy), setItem: () => undefined }); expect(repository.read().reserveAdjustments).toEqual([]); expect(repository.read().reserveAdjustmentActions).toEqual([]);
});
it('preserves the adjustment draft after a sibling proposal conflict and restores focus to status', async () => {
  localStorage.clear(); localStorage.setItem(Repository.key, JSON.stringify(reservedCase())); const user = userEvent.setup(); render(createElement(ChargebackReservePage)); await user.selectOptions(screen.getByLabelText('Chargeback role'), 'Risk Officer'); await user.type(screen.getByLabelText('Reserve adjustment evidence'), reserveEvidence);
  const sibling = new Repository(localStorage); sibling.commit(3, (value) => proposeReserveAdjustment(value, { ...m('sibling-resize', 3, 'risk', 'Risk Officer'), targetExposure: 60000, evidence: reserveEvidence }));
  await user.click(screen.getByRole('button', { name: 'Propose reserve adjustment' })); expect(screen.getByRole('status')).toHaveTextContent('Another session changed'); expect(screen.getByRole('status')).toHaveFocus(); expect(screen.getByLabelText('Reserve adjustment evidence')).toHaveValue(reserveEvidence);
  await user.click(screen.getByRole('button', { name: 'Refresh chargeback' })); await user.type(screen.getByLabelText('Reserve review or withdrawal evidence'), 'Withdraw this superseded request before applying the latest issuer findings.'); await user.click(screen.getByRole('button', { name: 'Withdraw reserve adjustment' })); expect(screen.getByLabelText('Revised held exposure (cents)')).toHaveValue(50000); expect(screen.getByLabelText('Reserve adjustment evidence')).toHaveValue(reserveEvidence); expect(sibling.read().account.restricted).toBe(75000); localStorage.clear();
});
describe('successive merchant chargeback cases', () => {
  function terminal() { const decided = adjudicateLiability(reservedCase(), { ...m('decision', 3, 'checker', 'Treasury Checker'), recoverableAmount: 45000, evidence: 'Issuer independently confirms partial merchant liability.' }); return recoverChargeback(decided, m('recover', 4, 'maker', 'Treasury Maker')); }
  const close = { closingEvidence: 'All issuer liability and treasury posting evidence has been reconciled.', closedOn: '2026-11-04' };
  it('closes and selects a second real merchant payment while conserving balances and historical evidence', () => {
    const first = terminal(), closed = closeChargebackCase(first, { ...m('close', first.revision, 'checker', 'Treasury Checker'), ...close });
    expect(closed.account).toEqual(first.account); expect(closed.reserve).toEqual(first.reserve); expect(closed.postings).toEqual(first.postings); expect(closed.case).toBeNull(); expect(closed.completedCases?.[0]?.payment).not.toBe(closed.payment); expect(closed.completedCases?.[0]?.postingIds).toEqual(first.postings.map(item => item.id));
    let next = activateSettledChargebackPayment(closed, { ...m('select', closed.revision, 'analyst', 'Disputes Analyst'), paymentId: 'PAY-441', expectedPaymentVersion: 1 });
    const history = structuredClone(next.completedCases), priorPostings = structuredClone(next.postings);
    expect(next.payment).toMatchObject({ id: 'PAY-441', accountId: 'MERCHANT-8', amount: 50000, settlementReference: 'MERCHANT-8-SETTLEMENT-441' }); expect(next.settledPayments?.map(item => item.id)).toEqual(['PAY-442']);
    next = openCase(next, m('second-open', next.revision, 'analyst', 'Disputes Analyst')); next = assessExposure(next, { ...m('second-assess', next.revision, 'risk', 'Risk Officer'), amount: 50000, evidence: 'Issuer evidence confirms the second disputed merchant payment.' }); next = placeReserve(next, m('second-reserve', next.revision, 'maker', 'Treasury Maker')); next = approveRecovery(next, m('second-approve', next.revision, 'checker', 'Treasury Checker')); next = recoverChargeback(next, m('second-recover', next.revision, 'maker', 'Treasury Maker')); next = closeChargebackCase(next, { ...m('second-close', next.revision, 'checker', 'Treasury Checker'), ...close });
    expect(next.account).toMatchObject({ available: 205000, restricted: 0 }); expect(next.reserve).toMatchObject({ available: 105000, committed: 0 }); expect(next.postings.slice(0, priorPostings.length)).toEqual(priorPostings); expect(next.completedCases?.[0]).toEqual(history?.[0]); expect(next.completedCases?.[1]?.postingIds).toEqual(['second-reserve', 'second-recover']);
  });
  it('blocks unresolved, self-reviewed, malformed, or stale closure with no partial mutation', () => {
    const reserved = reservedCase(); expect(() => closeChargebackCase(reserved, { ...m('close', reserved.revision, 'checker', 'Treasury Checker'), ...close })).toThrow('terminal');
    const first = terminal(), snapshot = structuredClone(first);
    expect(() => closeChargebackCase(first, { ...m('close', first.revision, 'maker', 'Treasury Checker'), ...close })).toThrow('independently');
    const malformed = structuredClone(first); malformed.postings.pop(); expect(() => closeChargebackCase(malformed, { ...m('close', malformed.revision, 'checker', 'Treasury Checker'), ...close })).toThrow('placements');
    expect(() => closeChargebackCase(first, { ...m('close', first.revision - 1, 'checker', 'Treasury Checker'), ...close })).toThrow('changed');
    expect(() => closeChargebackCase(first, { ...m('close', first.revision, 'checker', 'Treasury Checker'), ...close, closedOn: '2026-02-30' })).toThrow('valid business'); expect(first).toEqual(snapshot);
  });
  it('rejects unavailable, wrong-account or duplicate settled sources without fabricating a join', () => {
    const first = terminal(), closed = closeChargebackCase(first, { ...m('close', first.revision, 'checker', 'Treasury Checker'), ...close }), command = { ...m('select', closed.revision, 'analyst', 'Disputes Analyst'), paymentId: 'PAY-441', expectedPaymentVersion: 1 };
    expect(() => activateSettledChargebackPayment(first, { ...command, expectedRevision: first.revision })).toThrow('Close the current');
    expect(() => activateSettledChargebackPayment(closed, { ...command, paymentId: 'PAY-101' })).toThrow('authoritative');
    const other = structuredClone(closed); other.settledPayments![0]!.accountId = 'OPERATING-USD'; expect(() => activateSettledChargebackPayment(other, command)).toThrow('inconsistent');
    const invalidDate = structuredClone(closed); invalidDate.settledPayments![0]!.settledOn = '2026-02-30'; expect(() => activateSettledChargebackPayment(invalidDate, command)).toThrow('inconsistent');
    expect(() => activateSettledChargebackPayment(closed, { ...command, expectedPaymentVersion: 2 })).toThrow('stale');
    expect(() => openCase(closed, m('duplicate', closed.revision, 'analyst', 'Disputes Analyst'))).toThrow('duplicate');
  });
  it('loads a legacy single-case shape with no invented payments and closes its untagged posting evidence', () => {
    const legacy = terminal(); delete legacy.settledPayments; delete legacy.completedCases; for (const posting of legacy.postings) delete posting.caseId;
    const loaded = new Repository({ getItem: () => JSON.stringify(legacy), setItem: () => undefined }).read();
    expect(loaded.settledPayments).toEqual([]); expect(loaded.completedCases).toEqual([]); const closed = closeChargebackCase(loaded, { ...m('close', loaded.revision, 'checker', 'Treasury Checker'), ...close }); expect(closed.completedCases?.[0]?.postingIds).toEqual(legacy.postings.map(item => item.id)); expect(closed.settledPayments).toEqual([]);
  });
});
