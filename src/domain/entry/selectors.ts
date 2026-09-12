import type { Entity } from '../../workspace/types';
import { matchesSearch } from '../../core/search';
import { isEntry } from './model';
export function selectEntry(records: readonly Entity[]): Entity[] { return records.filter(isEntry).toSorted((a, b) => a.title.localeCompare(b.title)); }
export function findEntry(records: readonly Entity[], id: string): Entity | undefined { return records.find(record => isEntry(record) && record.id === id); }
export function searchEntry(records: readonly Entity[], query: string): Entity[] { return selectEntry(records).filter(record => matchesSearch([record.id, record.title, record.status, ...Object.values(record.fields)], query)); }
export function countEntryByState(records: readonly Entity[]): ReadonlyMap<string, number> {
    const result = new Map<string, number>();
    for (const record of selectEntry(records))
        result.set(record.status, (result.get(record.status) ?? 0) + 1);
    return result;
}
