import { describe, expect, it } from 'vitest';
import { product } from '../../product/definition';
import { fresh } from '../../workspace/engine';
import { analyzeEntry } from './analytics';
import { canEditEntry, entryStates } from './policy';
import { countEntryByState, searchEntry, selectEntry } from './selectors';
describe('entry domain module', () => { const records = fresh(product).entities; it('selects only entry records', () => expect(selectEntry(records).every(record => record.kind === 'entry')).toBe(true)); it('searches deterministic fields', () => { const first = selectEntry(records)[0]; expect(first ? searchEntry(records, first.title).map(row => row.id) : []).toEqual(first ? [first.id] : []); }); it('summarizes states', () => expect([...countEntryByState(records).values()].reduce((sum, value) => sum + value, 0)).toBe(selectEntry(records).length)); it('exposes configured states', () => expect(entryStates(product).length).toBeGreaterThan(0)); it('reports analytics', () => expect(analyzeEntry(records).total).toBe(selectEntry(records).length)); it('applies edit policy', () => expect(canEditEntry(product, product.actors[0]!.role)).toBe(product.kinds.find(kind => kind.key === 'entry')!.editors.includes(product.actors[0]!.role))); });
