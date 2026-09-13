export type FxRole =
  | 'Exposure Analyst'
  | 'Treasury Dealer'
  | 'Risk Approver'
  | 'Settlement Officer';

export interface FxExposureState {
  revision: number;
  exposure: {
    id: string;
    currency: 'EUR';
    amount: number;
    dueOn: string;
    invoiceVersion: number;
    status: 'open' | 'hedged' | 'settled';
  };
  quote: {
    id: string;
    rate: number;
    expiresAt: string;
    version: number;
  };
  position: {
    currency: 'EUR';
    hedgedAmount: number;
    version: number;
  };
  hedge: null | {
    id: string;
    amount: number;
    baseAmount: number;
    status: 'draft' | 'dealt' | 'approved' | 'confirmed' | 'settled';
    exposureVersion: number;
    quoteVersion: number;
    positionVersion: number;
    analyst: string;
    dealer?: string;
    approver?: string;
    confirmationReference?: string;
  };
  postings: {
    id: string;
    account: string;
    amount: number;
    currency: string;
  }[];
  events: {
    id: string;
    action: string;
    actor: string;
    detail: string;
  }[];
}

export const initialFxExposureState: FxExposureState = {
  revision: 0,
  exposure: {
    id: 'AP-EUR-908',
    currency: 'EUR',
    amount: 240000,
    dueOn: '2026-11-20',
    invoiceVersion: 8,
    status: 'open',
  },
  quote: {
    id: 'QUOTE-EUR-22',
    rate: 1.08,
    expiresAt: '2026-10-05T17:00:00.000Z',
    version: 4,
  },
  position: {
    currency: 'EUR',
    hedgedAmount: 0,
    version: 6,
  },
  hedge: null,
  postings: [],
  events: [],
};

interface CommandMeta {
  id: string;
  expectedRevision: number;
  now: string;
  actor: { id: string; role: FxRole };
}

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function begin(state: FxExposureState, command: CommandMeta) {
  assert(state.revision === command.expectedRevision, 'FX exposure changed. Refresh before retrying.');
  assert(!state.events.some((event) => event.id === command.id), 'Command already applied.');
  return structuredClone(state);
}

function finish(state: FxExposureState, command: CommandMeta, action: string, detail: string) {
  state.revision += 1;
  state.events.push({ id: command.id, action, actor: command.actor.id, detail });
  return state;
}

function currentHedge(state: FxExposureState) {
  assert(state.hedge, 'No FX hedge exists.');
  return state.hedge;
}

function assertCurrentEvidence(state: FxExposureState) {
  const hedge = currentHedge(state);
  assert(hedge.exposureVersion === state.exposure.invoiceVersion, 'Exposure invoice changed after hedge creation.');
  assert(hedge.quoteVersion === state.quote.version, 'Market quote changed after hedge creation.');
  assert(hedge.positionVersion === state.position.version, 'Currency position changed after hedge creation.');
}

export function draftHedge(
  state: FxExposureState,
  command: CommandMeta & { amount: number },
) {
  assert(command.actor.role === 'Exposure Analyst', 'Only exposure analysts can draft hedges.');
  const next = begin(state, command);
  assert(!next.hedge, 'An active hedge already exists.');
  assert(next.exposure.status === 'open', 'Only open exposure can be hedged.');
  const unhedged = next.exposure.amount - next.position.hedgedAmount;
  assert(command.amount > 0 && command.amount <= unhedged, 'Hedge amount exceeds the open exposure.');
  assert(command.amount >= next.exposure.amount * 0.5, 'Hedge must cover at least half of the exposure.');
  next.hedge = {
    id: `${command.id}-hedge`,
    amount: command.amount,
    baseAmount: Math.round(command.amount * next.quote.rate * 100) / 100,
    status: 'draft',
    exposureVersion: next.exposure.invoiceVersion,
    quoteVersion: next.quote.version,
    positionVersion: next.position.version,
    analyst: command.actor.id,
  };
  return finish(next, command, 'fx-hedge-drafted', String(command.amount));
}

export function executeDeal(state: FxExposureState, command: CommandMeta) {
  assert(command.actor.role === 'Treasury Dealer', 'Only treasury dealers can execute deals.');
  const next = begin(state, command);
  const hedge = currentHedge(next);
  assert(hedge.status === 'draft', 'Draft hedge is required.');
  assert(command.actor.id !== hedge.analyst, 'Dealer must be independent from the exposure analyst.');
  assertCurrentEvidence(next);
  assert(new Date(command.now) <= new Date(next.quote.expiresAt), 'FX quote expired before deal execution.');
  hedge.status = 'dealt';
  hedge.dealer = command.actor.id;
  return finish(next, command, 'fx-deal-executed', next.quote.id);
}

export function approveHedge(state: FxExposureState, command: CommandMeta) {
  assert(command.actor.role === 'Risk Approver', 'Only risk approvers can approve hedges.');
  const next = begin(state, command);
  const hedge = currentHedge(next);
  assert(hedge.status === 'dealt', 'Executed FX deal is required.');
  assert(command.actor.id !== hedge.analyst && command.actor.id !== hedge.dealer, 'Hedge approval must be independent.');
  assertCurrentEvidence(next);
  assert(hedge.baseAmount <= 300000, 'Hedge exceeds delegated risk authority.');
  hedge.status = 'approved';
  hedge.approver = command.actor.id;
  return finish(next, command, 'fx-hedge-approved', String(hedge.baseAmount));
}

export function confirmCounterparty(
  state: FxExposureState,
  command: CommandMeta & { reference: string },
) {
  assert(command.actor.role === 'Settlement Officer', 'Only settlement officers can confirm counterparties.');
  const next = begin(state, command);
  const hedge = currentHedge(next);
  assert(hedge.status === 'approved', 'Approved hedge is required.');
  assert(/^CONF-[A-Z0-9]{6}$/.test(command.reference), 'A valid counterparty confirmation is required.');
  assertCurrentEvidence(next);
  hedge.status = 'confirmed';
  hedge.confirmationReference = command.reference;
  return finish(next, command, 'counterparty-confirmed', command.reference);
}

export function settleHedge(state: FxExposureState, command: CommandMeta) {
  assert(command.actor.role === 'Settlement Officer', 'Only settlement officers can settle hedges.');
  const next = begin(state, command);
  const hedge = currentHedge(next);
  assert(hedge.status === 'confirmed' && hedge.confirmationReference, 'Confirmed hedge is required.');
  assertCurrentEvidence(next);
  assert(!next.postings.some((posting) => posting.id.startsWith(hedge.id)), 'FX hedge was already posted.');
  next.postings.push(
    { id: `${hedge.id}-eur`, account: 'EUR hedge receivable', amount: hedge.amount, currency: 'EUR' },
    { id: `${hedge.id}-usd`, account: 'USD hedge payable', amount: -hedge.baseAmount, currency: 'USD' },
  );
  next.position.hedgedAmount += hedge.amount;
  next.position.version += 1;
  next.exposure.status = next.position.hedgedAmount === next.exposure.amount ? 'hedged' : 'open';
  next.exposure.invoiceVersion += 1;
  hedge.positionVersion = next.position.version;
  hedge.exposureVersion = next.exposure.invoiceVersion;
  hedge.status = 'settled';
  return finish(next, command, 'fx-hedge-settled', hedge.confirmationReference);
}

export class FxExposureRepository {
  static key = 'ledgerspring:fx-exposure:v1';
  private storage: Pick<Storage, 'getItem' | 'setItem'>;

  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) {
    this.storage = storage;
  }

  read() {
    const raw = this.storage.getItem(FxExposureRepository.key);
    return raw ? JSON.parse(raw) as FxExposureState : structuredClone(initialFxExposureState);
  }

  commit(expectedRevision: number, operation: (state: FxExposureState) => FxExposureState) {
    const current = this.read();
    assert(current.revision === expectedRevision, 'Another session changed FX exposure. Refresh before retrying.');
    const next = operation(current);
    this.storage.setItem(FxExposureRepository.key, JSON.stringify(next));
    return next;
  }
}
