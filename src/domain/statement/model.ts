import type { Entity } from '../../workspace/types';
export type StatementRecord = Entity & {
    kind: 'statement';
};
export function isStatement(record: Entity): record is StatementRecord { return record.kind === 'statement'; }
