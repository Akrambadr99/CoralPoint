import type { Entity } from '../../workspace/types';
import { matchesSearch } from '../../core/search';
import { isAccount } from './model';
export function selectAccount(records: readonly Entity[]): Entity[] { return records.filter(isAccount).toSorted((a, b) => a.title.localeCompare(b.title)); }
export function findAccount(records: readonly Entity[], id: string): Entity | undefined { return records.find(record => isAccount(record) && record.id === id); }
export function searchAccount(records: readonly Entity[], query: string): Entity[] { return selectAccount(records).filter(record => matchesSearch([record.id, record.title, record.status, ...Object.values(record.fields)], query)); }
export function countAccountByState(records: readonly Entity[]): ReadonlyMap<string, number> {
    const result = new Map<string, number>();
    for (const record of selectAccount(records))
        result.set(record.status, (result.get(record.status) ?? 0) + 1);
    return result;
}
