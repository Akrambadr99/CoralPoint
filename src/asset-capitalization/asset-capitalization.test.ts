import { describe, expect, it } from 'vitest';
import { approveCapitalizationPolicy, initialAssetCapitalizationState, postAssetCapitalization, proposeAssetCapitalization, registerCapitalAsset, scheduleAssetDepreciation, verifyCapitalizationReceipt, type AssetRole } from './asset-capitalization';

const meta = (id: string, revision: number, actor: string, role: AssetRole) => ({ id, expectedRevision: revision, actor: { id: actor, role } });

function approved() {
  let state = proposeAssetCapitalization(initialAssetCapitalizationState, { ...meta('propose', 0, 'asset-accountant', 'Fixed Asset Accountant'), usefulLifeMonths: 36, residualCents: 0 });
  state = verifyCapitalizationReceipt(state, meta('verify', 1, 'auditor', 'Procurement Auditor'));
  return approveCapitalizationPolicy(state, meta('approve', 2, 'controller', 'Finance Controller'));
}

describe('asset capitalization', () => {
  it('registers, posts and exactly schedules the capital asset', () => {
    let state = registerCapitalAsset(approved(), { ...meta('register', 3, 'custodian', 'Asset Custodian'), serial: 'SCN-004481' });
    state = postAssetCapitalization(state, meta('post', 4, 'gl', 'GL Accountant'));
    state = scheduleAssetDepreciation(state, meta('schedule', 5, 'asset-accountant', 'Fixed Asset Accountant'));
    expect(state.capitalization?.status).toBe('scheduled');
    expect(state.assets).toMatchObject([{ status: 'in-service', costCents: 360000 }]);
    expect(state.postings).toHaveLength(2);
    expect(state.schedule).toMatchObject([{ months: 36, monthlyCents: 10000, finalCents: 10000 }]);
  });

  it('rejects a useful life outside fixed-asset policy', () => {
    expect(() => proposeAssetCapitalization(initialAssetCapitalizationState, { ...meta('propose', 0, 'asset-accountant', 'Fixed Asset Accountant'), usefulLifeMonths: 12, residualCents: 0 })).toThrow('Useful life');
  });

  it('protects receipt verification from changed procurement evidence', () => {
    const state = proposeAssetCapitalization(initialAssetCapitalizationState, { ...meta('propose', 0, 'asset-accountant', 'Fixed Asset Accountant'), usefulLifeMonths: 36, residualCents: 0 });
    state.receipt.version += 1;
    expect(() => verifyCapitalizationReceipt(state, meta('verify', 1, 'auditor', 'Procurement Auditor'))).toThrow('Goods receipt changed');
  });
});
