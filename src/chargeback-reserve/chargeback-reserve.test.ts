import{describe,expect,it}from'vitest';import{approveRecovery,assessExposure,initialState,openCase,placeReserve,recoverChargeback,type Role}from'./chargeback-reserve';const m=(id:string,r:number,a:string,role:Role)=>({id,expectedRevision:r,actor:{id:a,role}});describe('chargeback reserve',()=>{it('recovers an independently approved dispute through immutable reserve postings',()=>{let s=openCase(initialState,m('o',0,'analyst','Disputes Analyst'));s=assessExposure(s,{...m('a',1,'risk','Risk Officer'),amount:75000,evidence:'Issuer evidence confirms the full disputed settlement exposure.'});s=placeReserve(s,m('r',2,'maker','Treasury Maker'));s=approveRecovery(s,m('v',3,'checker','Treasury Checker'));s=recoverChargeback(s,m('x',4,'maker','Treasury Maker'));expect(s.payment.status).toBe('recovered');expect(s.account).toMatchObject({available:225000,restricted:0});expect(s.reserve).toMatchObject({available:125000,committed:0});expect(s.postings).toHaveLength(2)});it('rejects reserve placement after an account version conflict',()=>{let s=openCase(initialState,m('o',0,'analyst','Disputes Analyst'));s=assessExposure(s,{...m('a',1,'risk','Risk Officer'),amount:75000,evidence:'Issuer evidence confirms the full disputed settlement exposure.'});s.account.version++;expect(()=>placeReserve(s,m('r',2,'maker','Treasury Maker'))).toThrow('changed')})});

import { adjudicateLiability, Repository } from './chargeback-reserve';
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
