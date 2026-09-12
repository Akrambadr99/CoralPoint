import { describe, expect, it } from 'vitest';
import type { Entity } from '../../workspace/types';
import { settlementRecovery } from './DomainLifecyclePanel';
const entity = (id: string, kind: string, status: string, fields: Entity['fields'] = {}): Entity => ({ id, kind, status, fields, title: id, revision: 1 });
describe('settlementRecovery', () => {
    it('requires settled state and a posted entry for reversal', () => expect(settlementRecovery(entity('b', 'batch', 'released'), [], 'reverse').blockers).toHaveLength(2));
    it('allows immutable reversal with matching posted evidence', () => expect(settlementRecovery(entity('b', 'batch', 'settled'), [entity('e', 'entry', 'posted', { reference: 'PAY-b' })], 'reverse').ready).toBe(true));
});
