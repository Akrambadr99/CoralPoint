import type { Entity } from '../../workspace/types';
export type EntryRecord = Entity & {
    kind: 'entry';
};
export function isEntry(record: Entity): record is EntryRecord { return record.kind === 'entry'; }
