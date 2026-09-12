/* eslint-disable @typescript-eslint/no-non-null-assertion */
import type { Product, Kind, Field, Operation, Entity } from '../workspace/types';
import { entity, find, rows, total, text, number, requireThat, money } from '../workspace/values';
const txt = (key: string, label: string): Field => ({ key, label, type: 'text', required: true });
const num = (key: string, label: string, initial = 0, min = 0, max = Number.MAX_SAFE_INTEGER): Field => ({ key, label, type: 'number', required: true, integer: true, initial, min, max });
const date = (key: string, label: string): Field => ({ key, label, type: 'date', required: true, initial: '2026-09-12' });
const ref = (key: string, label: string, reference: string): Field => ({ key, label, type: 'reference', reference, required: true });
const choice = (key: string, label: string, options: string[]): Field => ({ key, label, type: 'select', options, required: true, initial: options[0] ?? '' });
const kind = (key: string, label: string, states: string[], editors: string[], fields: Field[]): Kind => ({ key, label, states, editors, fields, initial: states[0] ?? 'draft' });
const linked = (entities: Entity[], kind: string, key: string, id: string) => rows(entities, kind).filter(item => item.fields[key] === id);
void txt;
void num;
void date;
void ref;
void choice;
void kind;
void linked;
void entity;
void find;
void rows;
void total;
void text;
void number;
void requireThat;
void money;
const roles = ['Controller', 'Payment Maker', 'Approver', 'Auditor'];
const kinds = [kind('account', 'Cash accounts', ['open', 'closed'], [roles[0]!], [choice('currency', 'Currency', ['USD', 'EUR']), num('opening', 'Opening balance (cents)', 1000000)]), kind('batch', 'Payment batches', ['pending', 'approved', 'released', 'settled', 'reversed'], [roles[1]!], [ref('account', 'Cash account', 'account'), num('amount', 'Payment amount (cents)', 10000, 1), txt('beneficiary', 'Beneficiary fingerprint'), txt('maker', 'Maker identity')]), kind('entry', 'Ledger entries', ['posted', 'reversed'], [], [ref('account', 'Cash account', 'account'), num('amount', 'Absolute amount (cents)', 1, 1), choice('direction', 'Direction', ['debit', 'credit']), txt('reference', 'External reference')]), kind('statement', 'Bank statement lines', ['unmatched', 'matched'], [roles[0]!], [ref('account', 'Cash account', 'account'), num('amount', 'Absolute amount (cents)', 1, 1), choice('direction', 'Direction', ['debit', 'credit']), txt('reference', 'Bank reference')])];
const operations: Operation[] = [{ key: 'approve', label: 'Approve payment', kind: 'batch', from: ['pending'], roles: [roles[2]!, roles[0]!], run: ({ state, entity, actor }) => { requireThat(text(entity.fields, 'maker') !== actor.name, 'Maker/checker control prevents self-approval.'); requireThat(!rows(state.entities, 'batch').some(row => row.id !== entity.id && row.fields['beneficiary'] === entity.fields['beneficiary'] && row.fields['amount'] === entity.fields['amount'] && ['approved', 'released', 'settled'].includes(row.status)), 'Possible duplicate payment already exists.'); requireThat(number(entity.fields, 'amount') <= 1000000 || actor.role === 'Controller', 'Controller approval is required above the threshold.'); entity.status = 'approved'; return 'Payment approved with maker/checker and duplicate controls.'; } }, { key: 'release', label: 'Release and post payment', kind: 'batch', from: ['approved'], roles: [roles[0]!], run: ({ state, entity, add }) => { const account = find(state.entities, text(entity.fields, 'account')); const debits = total(rows(state.entities, 'entry').filter(row => row.fields['account'] === account.id && row.fields['direction'] === 'debit'), 'amount'); const credits = total(rows(state.entities, 'entry').filter(row => row.fields['account'] === account.id && row.fields['direction'] === 'credit'), 'amount'); requireThat(number(account.fields, 'opening') + credits - debits >= number(entity.fields, 'amount'), 'Payment exceeds available cash.'); entity.status = 'released'; add('entry', 'Payment · ' + entity.title, { account: account.id, amount: number(entity.fields, 'amount'), direction: 'debit', reference: 'PAY-' + entity.id }); return 'Payment released and posted to the ledger.'; } }, { key: 'settle', label: 'Settle payment', kind: 'batch', from: ['released'], roles: [roles[0]!], run: ({ entity }) => { entity.status = 'settled'; return 'Bank settlement recorded.'; } }, { key: 'match', label: 'Match statement line', kind: 'statement', from: ['unmatched'], roles: [roles[0]!], run: ({ state, entity }) => { const match = rows(state.entities, 'entry').find(row => row.fields['account'] === entity.fields['account'] && row.fields['amount'] === entity.fields['amount'] && row.fields['direction'] === entity.fields['direction'] && row.fields['reference'] === entity.fields['reference'] && row.status === 'posted'); requireThat(match, 'No unmatched ledger entry has the same amount, direction and reference.'); entity.status = 'matched'; return 'Statement line reconciled to ' + match.id + '.'; } }, { key: 'reverse', label: 'Post compensating reversal', kind: 'entry', from: ['posted'], roles: [roles[0]!], run: ({ entity, add }) => { entity.status = 'reversed'; add('entry', 'Reversal · ' + entity.title, { ...entity.fields, direction: text(entity.fields, 'direction') === 'debit' ? 'credit' : 'debit', reference: 'REV-' + text(entity.fields, 'reference') }); return 'Original entry retained and compensating reversal posted.'; } }];
const seed = [entity('account-1', 'account', 'Operating account', 'open', { currency: 'USD', opening: 2500000 }), entity('batch-1', 'batch', 'September supplier run', 'pending', { account: 'account-1', amount: 450000, beneficiary: 'fp:acme:4821', maker: 'Omar Saleh' })];
const validate: Product['validate'] = entities => {
    for (const entry of rows(entities, 'entry'))
        requireThat(number(entry.fields, 'amount') > 0, 'Ledger entries use positive amounts plus explicit direction.');
};
const metrics: Product['metrics'] = entities => { const entries = rows(entities, 'entry'); return [{ label: 'Posted balance', value: money(total(entries.filter(row => row.fields['direction'] === 'credit'), 'amount') - total(entries.filter(row => row.fields['direction'] === 'debit'), 'amount')) }, { label: 'Pending approvals', value: String(rows(entities, 'batch').filter(row => row.status === 'pending').length) }, { label: 'Unmatched lines', value: String(rows(entities, 'statement').filter(row => row.status === 'unmatched').length) }]; };
export const product: Product = { name: 'LedgerSpring', description: 'Controlled payments, immutable ledger entries and reconciliation', accent: '#166534', actors: roles.map((role, index) => ({ id: 'actor-' + String(index), name: ['Maya Hassan', 'Omar Saleh', 'Lina Farouk', 'Nadia Ali'][index] ?? role, role })), kinds, operations, seed, validate, metrics };
