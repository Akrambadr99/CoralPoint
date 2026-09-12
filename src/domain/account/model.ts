import type { Entity } from '../../workspace/types';
export type AccountRecord = Entity & {
    kind: 'account';
};
export function isAccount(record: Entity): record is AccountRecord { return record.kind === 'account'; }
