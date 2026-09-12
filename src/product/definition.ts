import { transferKind, transferOperations, validateTransfers } from '../treasury/transfers';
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
const kinds = [kind('account', 'Cash accounts', ['open', 'closed'], [roles[0]!], [choice('currency', 'Currency', ['USD', 'EUR']), num('opening', 'Opening balance (cents)', 1000000)]), kind('batch', 'Payment batches', ['pending', 'approved', 'released', 'settled', 'reversed'], [roles[1]!], [ref('account', 'Cash account', 'account'), num('amount', 'Payment amount (cents)', 10000, 1), txt('beneficiary', 'Beneficiary fingerprint'), txt('maker', 'Maker identity')]), kind('entry', 'Ledger entries', ['posted', 'reversed'], [], [ref('account', 'Cash account', 'account'), num('amount', 'Absolute amount (cents)', 1, 1), choice('direction', 'Direction', ['debit', 'credit']), txt('reference', 'External reference')]), kind('statement', 'Bank statement lines', ['unmatched', 'matched'], [roles[0]!], [ref('account', 'Cash account', 'account'), num('amount', 'Absolute amount (cents)', 1, 1), choice('direction', 'Direction', ['debit', 'credit']), txt('reference', 'Bank reference'), {...ref('matchedEntry', 'Matched ledger entry', 'entry'), required:false}])];
const operations: Operation[] = [{ key: 'approve', label: 'Approve payment', kind: 'batch', from: ['pending'], roles: [roles[2]!, roles[0]!], run: ({ state, entity, actor }) => { requireThat(text(entity.fields, 'maker') !== actor.name, 'Maker/checker control prevents self-approval.'); requireThat(!rows(state.entities, 'batch').some(row => row.id !== entity.id && row.fields['beneficiary'] === entity.fields['beneficiary'] && row.fields['amount'] === entity.fields['amount'] && ['approved', 'released', 'settled'].includes(row.status)), 'Possible duplicate payment already exists.'); requireThat(number(entity.fields, 'amount') <= 1000000 || actor.role === 'Controller', 'Controller approval is required above the threshold.'); entity.status = 'approved'; return 'Payment approved with maker/checker and duplicate controls.'; } }, { key: 'release', label: 'Release and post payment', kind: 'batch', from: ['approved'], roles: [roles[0]!], run: ({ state, entity, add }) => { const account = find(state.entities, text(entity.fields, 'account')); requireThat(account.status === 'open', 'Cash account is closed.'); const debits = total(rows(state.entities, 'entry').filter(row => row.fields['account'] === account.id && row.fields['direction'] === 'debit'), 'amount'); const credits = total(rows(state.entities, 'entry').filter(row => row.fields['account'] === account.id && row.fields['direction'] === 'credit'), 'amount'); requireThat(number(account.fields, 'opening') + credits - debits >= number(entity.fields, 'amount'), 'Payment exceeds available cash.'); entity.status = 'released'; add('entry', 'Payment · ' + entity.title, { account: account.id, amount: number(entity.fields, 'amount'), direction: 'debit', reference: 'PAY-' + entity.id }); return 'Payment released and posted to the ledger.'; } }, { key: 'settle', label: 'Settle payment', kind: 'batch', from: ['released'], roles: [roles[0]!], run: ({ entity }) => { entity.status = 'settled'; return 'Bank settlement recorded.'; } }, { key: 'match', label: 'Match statement line', kind: 'statement', from: ['unmatched'], roles: [roles[0]!], run: ({ state, entity }) => { const matches = rows(state.entities, 'entry').filter(row => row.fields['account'] === entity.fields['account'] && row.fields['amount'] === entity.fields['amount'] && row.fields['direction'] === entity.fields['direction'] && row.fields['reference'] === entity.fields['reference'] && row.status === 'posted' && !rows(state.entities, 'statement').some(line => line.id !== entity.id && line.fields['matchedEntry'] === row.id)); requireThat(matches.length === 1, matches.length === 0 ? 'No unmatched ledger entry has the same amount, direction and reference.' : 'Multiple ledger entries match this statement line.'); entity.fields['matchedEntry'] = matches[0]!.id; entity.status = 'matched'; return 'Statement line reconciled to ' + matches[0]!.id + '.'; } }, { key: 'reverse', label: 'Post compensating reversal', kind: 'entry', from: ['posted'], roles: [roles[0]!], run: ({ state, entity, add }) => { requireThat(!text(entity.fields, 'reference').startsWith('XFER-'), 'Transfer entries cannot be reversed individually; use an approved counter-transfer.'); requireThat(!text(entity.fields, 'reference').startsWith('PAY-'), 'Payment reversals require approved settlement recovery.'); requireThat(!text(entity.fields, 'reference').startsWith('REV-') && !rows(state.entities, 'entry').some(item => item.fields['reference'] === 'REV-' + text(entity.fields, 'reference')), 'This entry already has a reversal or is itself a reversal.'); add('entry', 'Reversal · ' + entity.title, { ...entity.fields, direction: text(entity.fields, 'direction') === 'debit' ? 'credit' : 'debit', reference: 'REV-' + text(entity.fields, 'reference') }); return 'Original entry retained and compensating reversal posted.'; } }];
const seed = [entity('account-1', 'account', 'Operating account', 'open', { currency: 'USD', opening: 2500000 }), entity('batch-1', 'batch', 'September supplier run', 'pending', { account: 'account-1', amount: 450000, beneficiary: 'fp:acme:4821', maker: 'Omar Saleh' })];
const recoveryBatch = (entities: Entity[], recovery: Entity) => {
    const batch = find(entities, text(recovery.fields, 'batch'), 'batch');
    requireThat(batch.status === 'settled' && batch.revision === recovery.fields['batchVersion'], 'Settlement changed. Cancel this request and prepare a new recovery.');
    requireThat(find(entities, text(batch.fields, 'account'), 'account').status === 'open', 'Cash account is closed.');
    requireThat(!rows(entities, 'entry').some(item => item.fields['reference'] === 'REV-PAY-' + batch.id), 'Settlement already reversed.');
    requireThat(!rows(entities, 'batch').some(item => item.id !== batch.id && item.fields['beneficiary'] === recovery.fields['beneficiary'] && item.fields['amount'] === batch.fields['amount'] && ['approved', 'released', 'settled'].includes(item.status)), 'Possible duplicate replacement payment.');
    return batch;
};
kinds.push(kind('recovery', 'Settlement recoveries', ['requested', 'approved', 'completed', 'cancelled'], [], [ref('batch', 'Original settlement', 'batch'), num('batchVersion', 'Settlement version', 1, 1), txt('makerId', 'Requesting actor'), txt('beneficiary', 'Replacement beneficiary'), txt('reason', 'Recovery reason'), { ...txt('checkerId', 'Approving actor'), required: false }, { ...ref('replacement', 'Replacement payment', 'batch'), required: false }]));
operations.push(
    { key: 'request-recovery', label: 'Request settlement recovery', kind: 'batch', from: ['settled'], roles: [roles[1]!], fields: [txt('beneficiary', 'Replacement beneficiary'), txt('reason', 'Recovery reason')], run: ({ state, entity, actor, input, add }) => {
        requireThat(text(input, 'reason').trim().length >= 12, 'Describe the settlement recovery reason.');
        requireThat(!rows(state.entities, 'recovery').some(item => item.fields['batch'] === entity.id && item.status !== 'cancelled'), 'An active or completed recovery already exists.');
        add('recovery', 'Recovery · ' + entity.title, { batch: entity.id, batchVersion: entity.revision, makerId: actor.id, beneficiary: text(input, 'beneficiary').trim(), reason: text(input, 'reason').trim() });
        return 'Settlement recovery requested; independent approval required.';
    } },
    { key: 'approve-recovery', label: 'Approve settlement recovery', kind: 'recovery', from: ['requested'], roles: [roles[0]!, roles[2]!], run: ({ state, entity, actor }) => {
        requireThat(entity.fields['makerId'] !== actor.id, 'Maker/checker control prevents self-approval.');
        const batch = recoveryBatch(state.entities, entity);
        requireThat(number(batch.fields, 'amount') <= 1000000 || actor.role === 'Controller', 'Controller approval is required above the threshold.');
        entity.fields['checkerId'] = actor.id;
        entity.status = 'approved';
        return 'Recovery approved against the pinned settlement version.';
    } },
    { key: 'cancel-recovery', label: 'Cancel settlement recovery', kind: 'recovery', from: ['requested', 'approved'], roles: [roles[1]!], run: ({ entity, actor }) => {
        requireThat(entity.fields['makerId'] === actor.id, 'Only the requesting maker may cancel recovery.');
        entity.status = 'cancelled';
        return 'Recovery cancelled without ledger changes.';
    } },
    { key: 'execute-recovery', label: 'Execute settlement recovery', kind: 'recovery', from: ['approved'], roles: [roles[0]!], run: ({ state, entity, actor, add }) => {
        requireThat(entity.fields['makerId'] !== actor.id && Boolean(entity.fields['checkerId']), 'Independent approval is required.');
        const batch = recoveryBatch(state.entities, entity);
        const original = rows(state.entities, 'entry').find(item => item.fields['reference'] === 'PAY-' + batch.id && item.fields['account'] === batch.fields['account'] && item.fields['amount'] === batch.fields['amount'] && item.fields['direction'] === 'debit' && item.status === 'posted');
        requireThat(original, 'Matching original debit evidence is required.');
        const maker = product.actors.find(item => item.id === entity.fields['makerId']);
        requireThat(maker, 'Requesting maker is no longer available.');
        add('entry', 'Settlement reversal · ' + batch.title, { ...original.fields, direction: 'credit', reference: 'REV-PAY-' + batch.id });
        const replacement = add('batch', 'Replacement · ' + batch.title, { account: text(batch.fields, 'account'), amount: number(batch.fields, 'amount'), beneficiary: text(entity.fields, 'beneficiary'), maker: maker.name }, 'approved');
        entity.fields['replacement'] = replacement.id;
        entity.status = 'completed';
        batch.status = 'reversed';
        return 'Recovery executed atomically: original debit preserved, compensating credit posted, approved replacement prepared.';
    } },
);

operations.push({key:'import-statement',label:'Import bank statement line',kind:'account',from:['open'],roles:[roles[0]!],fields:[num('amount','Statement amount (cents)',1,1),choice('direction','Statement direction',['debit','credit']),txt('reference','Statement reference')],run:({state,entity,input,add}) => {
    const reference=text(input,'reference').trim();
    requireThat(reference.length >= 4,'Provide a statement reference of at least four characters.');
    requireThat(!linked(state.entities,'statement','account',entity.id).some(item => text(item.fields,'reference') === reference),'This statement reference was already imported for the account.');
    const claimed=new Set(rows(state.entities,'statement').filter(item => item.status === 'matched').map(item => text(item.fields,'matchedEntry')));
    const matches=linked(state.entities,'entry','account',entity.id).filter(item => item.status === 'posted' && item.fields['amount'] === input['amount'] && item.fields['direction'] === input['direction'] && !claimed.has(item.id));
    requireThat(matches.length <= 1,'Multiple eligible ledger entries match this statement line. Import requires manual investigation.');
    const match=matches[0];
    add('statement','Statement · '+reference,{account:entity.id,amount:number(input,'amount'),direction:text(input,'direction'),reference,...(match ? {matchedEntry:match.id} : {})},match ? 'matched' : 'unmatched');
    return match ? 'Statement imported and uniquely matched to '+match.id+'.' : 'Statement imported for manual reconciliation.';
}});

const closeEvidence = (entities: Entity[], accountId: string) => {
    const batchIds = new Set(linked(entities, 'batch', 'account', accountId).map(item => item.id));
    return JSON.stringify(entities.filter(item => (['batch','entry','statement'].includes(item.kind) && item.fields['account'] === accountId) || (item.kind === 'recovery' && batchIds.has(String(item.fields['batch'])))).map(item => [item.id,item.revision,item.status]).sort((a,b) => String(a[0]).localeCompare(String(b[0]))));
};
kinds.push(kind('close', 'Reconciliation closes', ['closed','reopened'], [], [ref('account','Cash account','account'),{...txt('evidence','Closed evidence'),max:1000000},txt('closedBy','Closed by'),txt('closedAt','Closed at'),txt('note','Close note'),{...txt('reopened','Reopening record'),required:false}]));
operations.push(
    {key:'close-books',label:'Close reconciliation cycle',kind:'account',from:['open'],roles:[roles[0]!],fields:[txt('note','Close note')],run:({state,entity,actor,input,now,add}) => {
        requireThat(text(input,'note').trim().length >= 20,'Provide a close note of at least 20 characters.');
        requireThat(!linked(state.entities,'statement','account',entity.id).some(item => item.status === 'unmatched'),'Reconcile all statement lines before closing.');
        const batches = linked(state.entities,'batch','account',entity.id);
        requireThat(batches.every(item => ['settled','reversed'].includes(item.status)),'Settle all payment batches before closing.');
        requireThat(!rows(state.entities,'recovery').some(item => batches.some(batch => batch.id === item.fields['batch']) && ['requested','approved'].includes(item.status)),'Complete or cancel settlement recoveries before closing.');
        add('close','Reconciliation close - '+entity.title,{account:entity.id,evidence:closeEvidence(state.entities,entity.id),closedBy:actor.id,closedAt:now,note:text(input,'note').trim()});
        entity.status='closed';return 'Reconciliation cycle closed; reviewed records are frozen until audited reopening.';
    }},
    {key:'reopen-books',label:'Reopen reconciliation cycle',kind:'close',from:['closed'],roles:[roles[0]!],fields:[txt('reason','Reopening reason')],run:({state,entity,actor,input,now}) => {
        requireThat(text(input,'reason').trim().length >= 20,'Provide a reopening reason of at least 20 characters.');
        const account=find(state.entities,text(entity.fields,'account'),'account');
        requireThat(account.status === 'closed','Account is already open.');
        requireThat(Date.parse(now) >= Date.parse(text(entity.fields,'closedAt')),'Reopening cannot precede the close.');
        entity.status='reopened';entity.fields['reopened']=actor.name+' - '+now+' - '+text(input,'reason').trim();account.status='open';
        return 'Reconciliation reopened for late records; original close evidence retained.';
    }},
);
kinds.push(transferKind);
operations.push(...transferOperations);
const validate: Product['validate'] = entities => {
    validateTransfers(entities);
    for (const close of rows(entities,'close').filter(item => item.status === 'closed')) {
        requireThat(find(entities,text(close.fields,'account'),'account').status === 'closed','Closed reconciliation requires a closed account.');
        requireThat(close.fields['evidence'] === closeEvidence(entities,text(close.fields,'account')),'Reopen reconciliation before adding or changing closed account records.');
    }
    for (const entry of rows(entities, 'entry'))
        requireThat(number(entry.fields, 'amount') > 0, 'Ledger entries use positive amounts plus explicit direction.');
};
const metrics: Product['metrics'] = entities => { const entries = rows(entities, 'entry'); return [{ label: 'Posted balance', value: money(total(entries.filter(row => row.fields['direction'] === 'credit'), 'amount') - total(entries.filter(row => row.fields['direction'] === 'debit'), 'amount')) }, { label: 'Pending approvals', value: String(rows(entities, 'batch').filter(row => row.status === 'pending').length) }, { label: 'Unmatched lines', value: String(rows(entities, 'statement').filter(row => row.status === 'unmatched').length) }]; };
export const product: Product = { name: 'LedgerSpring', description: 'Controlled payments, immutable ledger entries and reconciliation', accent: '#166534', actors: roles.map((role, index) => ({ id: 'actor-' + String(index), name: ['Maya Hassan', 'Omar Saleh', 'Lina Farouk', 'Nadia Ali'][index] ?? role, role })), kinds, operations, seed, validate, metrics };
