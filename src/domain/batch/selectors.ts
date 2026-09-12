import type { Entity } from '../../workspace/types';
import { matchesSearch } from '../../core/search';
import { isBatch } from './model';
export function selectBatch(records: readonly Entity[]): Entity[] { return records.filter(isBatch).toSorted((a, b) => a.title.localeCompare(b.title)); }
export function findBatch(records: readonly Entity[], id: string): Entity | undefined { return records.find(record => isBatch(record) && record.id === id); }
export function searchBatch(records: readonly Entity[], query: string): Entity[] { return selectBatch(records).filter(record => matchesSearch([record.id, record.title, record.status, ...Object.values(record.fields)], query)); }
export function countBatchByState(records: readonly Entity[]): ReadonlyMap<string, number> {
    const result = new Map<string, number>();
    for (const record of selectBatch(records))
        result.set(record.status, (result.get(record.status) ?? 0) + 1);
    return result;
}
