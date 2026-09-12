import { describe, expect, it } from 'vitest';
import { product } from '../../product/definition';
import { fresh } from '../../workspace/engine';
import { analyzeAccount } from './analytics';
import { canEditAccount, accountStates } from './policy';
import { countAccountByState, searchAccount, selectAccount } from './selectors';
describe('account domain module', () => { const records = fresh(product).entities; it('selects only account records', () => expect(selectAccount(records).every(record => record.kind === 'account')).toBe(true)); it('searches deterministic fields', () => { const first = selectAccount(records)[0]; expect(first ? searchAccount(records, first.title).map(row => row.id) : []).toEqual(first ? [first.id] : []); }); it('summarizes states', () => expect([...countAccountByState(records).values()].reduce((sum, value) => sum + value, 0)).toBe(selectAccount(records).length)); it('exposes configured states', () => expect(accountStates(product).length).toBeGreaterThan(0)); it('reports analytics', () => expect(analyzeAccount(records).total).toBe(selectAccount(records).length)); it('applies edit policy', () => expect(canEditAccount(product, product.actors[0]!.role)).toBe(product.kinds.find(kind => kind.key === 'account')!.editors.includes(product.actors[0]!.role))); });
