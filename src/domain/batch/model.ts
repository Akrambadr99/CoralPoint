import type { Entity } from '../../workspace/types';
export type BatchRecord = Entity & {
    kind: 'batch';
};
export function isBatch(record: Entity): record is BatchRecord { return record.kind === 'batch'; }
