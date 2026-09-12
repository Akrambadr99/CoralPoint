import type { Context, Entity, Field, Kind, Operation } from '../workspace/types';
import { find, number, requireThat, rows, text } from '../workspace/values';
const fields: Field[] = [
    { key: 'target', label: 'Receiving account', type: 'reference', reference: 'account', required: true },
    { key: 'amount', label: 'Transfer amount (cents)', type: 'number', min: 1, integer: true, required: true },
    { key: 'reference', label: 'Transfer reference', type: 'text', required: true },
];
const reason: Field = { key: 'reason', label: 'Transfer reason', type: 'text', required: true };
export const transferKind: Kind = {
    key: 'transfer', label: 'Account transfers', initial: 'requested', editors: [],
    states: ['requested', 'approved', 'rejected', 'posted', 'cancelled'],
    fields: [...fields,
        { key: 'source', label: 'Sending account', type: 'reference', reference: 'account', required: true },
        { key: 'maker', label: 'Transfer maker', type: 'text', required: true },
        { key: 'sourceVersion', label: 'Source version', type: 'number', min: 1, integer: true, required: true },
        { key: 'targetVersion', label: 'Target version', type: 'number', min: 1, integer: true, required: true },
    ],
};
export function accountCash(entities: Entity[], account: Entity) {
    return rows(entities, 'entry').filter(item => item.fields['account'] === account.id)
        .reduce((cash, item) => cash + number(item.fields, 'amount') * (item.fields['direction'] === 'credit' ? 1 : -1), number(account.fields, 'opening'));
}
function accounts(context: Context) {
    const source = find(context.state.entities, text(context.entity.fields, 'source'), 'account');
    const target = find(context.state.entities, text(context.entity.fields, 'target'), 'account');
    requireThat(source.status === 'open' && target.status === 'open', 'Both transfer accounts must be open.');
    requireThat(source.id !== target.id && source.fields['currency'] === target.fields['currency'], 'Transfers require distinct accounts with the same currency.');
    requireThat(source.revision === context.entity.fields['sourceVersion'] && target.revision === context.entity.fields['targetVersion'],
        'Account configuration changed. Cancel and create a new transfer request.');
    return { source, target };
}
function explanation(context: Context) {
    const note = text(context.input, 'reason').trim();
    requireThat(note.length >= 20, 'Explain the transfer decision in at least 20 characters.');
    return note;
}
export const transferOperations: Operation[] = [
    {
        key: 'transfer-request', label: 'Request account transfer', kind: 'account', from: ['open'], roles: ['Payment Maker'], fields,
        run: context => {
            const target = find(context.state.entities, text(context.input, 'target'), 'account');
            requireThat(target.status === 'open' && target.id !== context.entity.id && target.fields['currency'] === context.entity.fields['currency'],
                'Choose a different open account in the same currency.');
            const reference = text(context.input, 'reference').trim();
            requireThat(reference.length >= 6, 'Transfer reference requires at least six characters.');
            requireThat(!rows(context.state.entities, 'transfer').some(item => item.fields['reference'] === reference && !['cancelled', 'rejected'].includes(item.status)), 'Transfer reference is already in use.');
            requireThat(accountCash(context.state.entities, context.entity) >= number(context.input, 'amount'), 'Transfer exceeds current available cash.');
            context.add('transfer', 'Transfer - ' + reference, { source: context.entity.id, target: target.id,
                sourceVersion: context.entity.revision, targetVersion: target.revision, maker: context.actor.id,
                reference, amount: number(context.input, 'amount') });
            return 'Transfer requested; no cash has moved.';
        },
    },
    {
        key: 'transfer-approve', label: 'Approve account transfer', kind: 'transfer', from: ['requested'], roles: ['Approver'],
        run: context => {
            accounts(context);
            requireThat(context.entity.fields['maker'] !== context.actor.id, 'Transfer requires independent approval.');
            context.entity.status = 'approved';
            return 'Account transfer approved for controlled posting.';
        },
    },
    {
        key: 'transfer-reject', label: 'Reject account transfer', kind: 'transfer', from: ['requested'], roles: ['Approver'], fields: [reason],
        run: context => { const note = explanation(context);context.entity.status = 'rejected';return 'Transfer rejected: ' + note; },
    },
    {
        key: 'transfer-cancel', label: 'Cancel account transfer', kind: 'transfer', from: ['requested', 'approved'], roles: ['Payment Maker'], fields: [reason],
        run: context => {
            requireThat(context.entity.fields['maker'] === context.actor.id, 'Only the transfer maker may cancel it.');
            const note = explanation(context);context.entity.status = 'cancelled';return 'Transfer cancelled before posting: ' + note;
        },
    },
    {
        key: 'transfer-post', label: 'Post approved transfer', kind: 'transfer', from: ['approved'], roles: ['Controller'],
        run: context => {
            const { source, target } = accounts(context);
            const amount = number(context.entity.fields, 'amount');
            requireThat(accountCash(context.state.entities, source) >= amount, 'Available cash changed. Cancel or fund the account before retrying.');
            const prefix = 'XFER-' + context.entity.id;
            requireThat(!rows(context.state.entities, 'entry').some(item => text(item.fields, 'reference').startsWith(prefix + '-')), 'Transfer already has posted ledger entries.');
            context.add('entry', 'Transfer debit - ' + context.entity.title, { account: source.id, amount, direction: 'debit', reference: prefix + '-OUT' });
            context.add('entry', 'Transfer credit - ' + context.entity.title, { account: target.id, amount, direction: 'credit', reference: prefix + '-IN' });
            context.entity.status = 'posted';
            return 'Transfer posted atomically as balanced debit and credit entries.';
        },
    },
];

export function validateTransfers(entities: Entity[]) {
    for (const transfer of rows(entities, 'transfer').filter(item => item.status === 'posted')) {
        const prefix = 'XFER-' + transfer.id;
        for (const [suffix, direction, account] of [['OUT', 'debit', 'source'], ['IN', 'credit', 'target']] as const) {
            const entries = rows(entities, 'entry').filter(item => item.fields['reference'] === prefix + '-' + suffix);
            const entry = entries[0];
            requireThat(entries.length === 1 && entry !== undefined && entry.fields['account'] === transfer.fields[account]
                && entry.fields['direction'] === direction && entry.fields['amount'] === transfer.fields['amount'],
                'Posted transfers require an intact balanced ledger pair.');
        }
    }
}
