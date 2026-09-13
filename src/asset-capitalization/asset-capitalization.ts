export type AssetRole = 'Fixed Asset Accountant' | 'Procurement Auditor' | 'Finance Controller' | 'Asset Custodian' | 'GL Accountant';

export interface AssetCapitalizationState {
  revision: number;
  invoice: {
    id: string;
    version: number;
    status: 'paid';
    amountCents: number;
    account: 'equipment-clearing';
  };
  receipt: {
    id: string;
    version: number;
    status: 'accepted';
    quantity: number;
    description: string;
  };
  period: { id: string; version: number; status: 'open' };
  capitalization: null | {
    id: string;
    status: 'proposed' | 'verified' | 'approved' | 'registered' | 'posted' | 'scheduled';
    invoiceVersion: number;
    receiptVersion: number;
    periodVersion: number;
    usefulLifeMonths: number;
    residualCents: number;
    depreciableCents: number;
    monthlyDepreciationCents: number;
    owner: string;
    auditor?: string;
    approver?: string;
    assetId?: string;
  };
  assets: {
    id: string;
    serial: string;
    status: 'in-service';
    costCents: number;
    accumulatedDepreciationCents: number;
    custodian: string;
  }[];
  postings: {
    id: string;
    account: 'equipment-clearing' | 'plant-equipment';
    direction: 'debit' | 'credit';
    amountCents: number;
    reference: string;
    immutable: true;
  }[];
  schedule: {
    id: string;
    assetId: string;
    months: number;
    monthlyCents: number;
    finalCents: number;
    immutable: true;
  }[];
  events: { id: string; action: string; actor: string; detail: string }[];
}

export const initialAssetCapitalizationState: AssetCapitalizationState = {
  revision: 0,
  invoice: { id: 'INV-EQUIP-88', version: 4, status: 'paid', amountCents: 360000, account: 'equipment-clearing' },
  receipt: { id: 'GRN-EQUIP-88', version: 3, status: 'accepted', quantity: 1, description: 'Warehouse scanning station' },
  period: { id: '2026-09', version: 9, status: 'open' },
  capitalization: null,
  assets: [],
  postings: [],
  schedule: [],
  events: [],
};

interface Meta {
  id: string;
  expectedRevision: number;
  actor: { id: string; role: AssetRole };
}

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function begin(state: AssetCapitalizationState, command: Meta) {
  assert(state.revision === command.expectedRevision, 'Asset capitalization changed. Refresh before retrying.');
  assert(!state.events.some((event) => event.id === command.id), 'Command already applied.');
  return structuredClone(state);
}

function finish(state: AssetCapitalizationState, command: Meta, action: string, detail: string) {
  state.revision += 1;
  state.events.push({ id: command.id, action, actor: command.actor.id, detail });
  return state;
}

function current(state: AssetCapitalizationState) {
  assert(state.capitalization, 'No asset capitalization exists.');
  return state.capitalization;
}

function assertCurrent(state: AssetCapitalizationState) {
  const item = current(state);
  assert(item.invoiceVersion === state.invoice.version, 'Source invoice changed after capitalization proposal.');
  assert(item.receiptVersion === state.receipt.version, 'Goods receipt changed after capitalization proposal.');
  assert(item.periodVersion === state.period.version, 'Accounting period changed after capitalization proposal.');
}

export function proposeAssetCapitalization(state: AssetCapitalizationState, command: Meta & { usefulLifeMonths: number; residualCents: number }) {
  assert(command.actor.role === 'Fixed Asset Accountant', 'Only fixed asset accountants can propose capitalization.');
  const next = begin(state, command);
  assert(!next.capitalization && next.assets.length === 0, 'Uncapitalized source transaction is required.');
  assert(Number.isInteger(command.usefulLifeMonths) && command.usefulLifeMonths >= 24 && command.usefulLifeMonths <= 60, 'Useful life is outside policy.');
  assert(Number.isInteger(command.residualCents) && command.residualCents >= 0 && command.residualCents < next.invoice.amountCents / 5, 'Residual value is outside policy.');
  const depreciableCents = next.invoice.amountCents - command.residualCents;
  next.capitalization = {
    id: `${command.id}-capitalization`,
    status: 'proposed',
    invoiceVersion: next.invoice.version,
    receiptVersion: next.receipt.version,
    periodVersion: next.period.version,
    usefulLifeMonths: command.usefulLifeMonths,
    residualCents: command.residualCents,
    depreciableCents,
    monthlyDepreciationCents: Math.floor(depreciableCents / command.usefulLifeMonths),
    owner: command.actor.id,
  };
  return finish(next, command, 'asset-capitalization-proposed', String(depreciableCents));
}

export function verifyCapitalizationReceipt(state: AssetCapitalizationState, command: Meta) {
  assert(command.actor.role === 'Procurement Auditor', 'Only procurement auditors can verify capitalization receipts.');
  const next = begin(state, command), item = current(next);
  assert(item.status === 'proposed' && command.actor.id !== item.owner, 'Independent proposed capitalization is required.');
  assertCurrent(next);
  assert(next.receipt.quantity === 1 && next.receipt.description.trim().length >= 10, 'Accepted identifiable equipment receipt is required.');
  item.status = 'verified';
  item.auditor = command.actor.id;
  return finish(next, command, 'capitalization-receipt-verified', next.receipt.id);
}

export function approveCapitalizationPolicy(state: AssetCapitalizationState, command: Meta) {
  assert(command.actor.role === 'Finance Controller', 'Only finance controllers can approve capitalization policy.');
  const next = begin(state, command), item = current(next);
  assert(item.status === 'verified' && command.actor.id !== item.owner && command.actor.id !== item.auditor, 'Independent verified capitalization is required.');
  assertCurrent(next);
  assert(next.invoice.amountCents >= 100000, 'Invoice does not meet the capitalization threshold.');
  item.status = 'approved';
  item.approver = command.actor.id;
  return finish(next, command, 'capitalization-policy-approved', next.invoice.id);
}

export function registerCapitalAsset(state: AssetCapitalizationState, command: Meta & { serial: string }) {
  assert(command.actor.role === 'Asset Custodian', 'Only asset custodians can register assets.');
  const next = begin(state, command), item = current(next);
  assert(item.status === 'approved', 'Approved capitalization is required.');
  assertCurrent(next);
  assert(/^[A-Z]{3}-\d{6}$/.test(command.serial), 'Asset serial must use AAA-000000 format.');
  assert(!next.assets.some((asset) => asset.serial === command.serial), 'Asset serial already exists.');
  const assetId = `ASSET-${next.period.id}-001`;
  next.assets.push({ id: assetId, serial: command.serial, status: 'in-service', costCents: next.invoice.amountCents, accumulatedDepreciationCents: 0, custodian: command.actor.id });
  item.assetId = assetId;
  item.status = 'registered';
  return finish(next, command, 'capital-asset-registered', assetId);
}

export function postAssetCapitalization(state: AssetCapitalizationState, command: Meta) {
  assert(command.actor.role === 'GL Accountant', 'Only GL accountants can post capitalization.');
  const next = begin(state, command), item = current(next);
  assert(item.status === 'registered' && item.assetId, 'Registered capital asset is required.');
  assertCurrent(next);
  assert(next.postings.length === 0, 'Capitalization posting already exists.');
  next.postings.push(
    { id: `${command.id}-debit`, account: 'plant-equipment', direction: 'debit', amountCents: next.invoice.amountCents, reference: item.assetId, immutable: true },
    { id: `${command.id}-credit`, account: 'equipment-clearing', direction: 'credit', amountCents: next.invoice.amountCents, reference: item.assetId, immutable: true },
  );
  item.status = 'posted';
  return finish(next, command, 'asset-capitalization-posted', item.assetId);
}

export function scheduleAssetDepreciation(state: AssetCapitalizationState, command: Meta) {
  assert(command.actor.role === 'Fixed Asset Accountant', 'Only fixed asset accountants can schedule depreciation.');
  const next = begin(state, command), item = current(next);
  assert(item.status === 'posted' && item.assetId && command.actor.id === item.owner, 'Capitalization owner must schedule the posted asset.');
  assertCurrent(next);
  assert(next.postings.reduce((sum, posting) => sum + (posting.direction === 'debit' ? posting.amountCents : -posting.amountCents), 0) === 0, 'Capitalization posting is not balanced.');
  assert(next.schedule.length === 0, 'Depreciation schedule already exists.');
  const regularTotal = item.monthlyDepreciationCents * (item.usefulLifeMonths - 1);
  const finalCents = item.depreciableCents - regularTotal;
  next.schedule.push({ id: `${command.id}-schedule`, assetId: item.assetId, months: item.usefulLifeMonths, monthlyCents: item.monthlyDepreciationCents, finalCents, immutable: true });
  item.status = 'scheduled';
  return finish(next, command, 'asset-depreciation-scheduled', String(item.usefulLifeMonths));
}

export class AssetCapitalizationRepository {
  static key = 'ledgerspring:asset-capitalization:v1';
  private storage: Pick<Storage, 'getItem' | 'setItem'>;
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage; }
  read() { const raw = this.storage.getItem(AssetCapitalizationRepository.key); return raw ? JSON.parse(raw) as AssetCapitalizationState : structuredClone(initialAssetCapitalizationState); }
  commit(expectedRevision: number, operation: (state: AssetCapitalizationState) => AssetCapitalizationState) { const state = this.read(); assert(state.revision === expectedRevision, 'Another session changed asset capitalization. Refresh before retrying.'); const next = operation(state); this.storage.setItem(AssetCapitalizationRepository.key, JSON.stringify(next)); return next; }
}
