import { describe, expect, it } from 'vitest';
import { product } from '../../product/definition';
import { fresh } from '../../workspace/engine';
import { analyzeBatch } from './analytics';
import { canEditBatch, batchStates } from './policy';
import { countBatchByState, searchBatch, selectBatch } from './selectors';
describe('batch domain module', () => { const records = fresh(product).entities; it('selects only batch records', () => expect(selectBatch(records).every(record => record.kind === 'batch')).toBe(true)); it('searches deterministic fields', () => { const first = selectBatch(records)[0]; expect(first ? searchBatch(records, first.title).map(row => row.id) : []).toEqual(first ? [first.id] : []); }); it('summarizes states', () => expect([...countBatchByState(records).values()].reduce((sum, value) => sum + value, 0)).toBe(selectBatch(records).length)); it('exposes configured states', () => expect(batchStates(product).length).toBeGreaterThan(0)); it('reports analytics', () => expect(analyzeBatch(records).total).toBe(selectBatch(records).length)); it('applies edit policy', () => expect(canEditBatch(product, product.actors[0]!.role)).toBe(product.kinds.find(kind => kind.key === 'batch')!.editors.includes(product.actors[0]!.role))); });
