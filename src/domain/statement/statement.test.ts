import { describe, expect, it } from 'vitest';
import { product } from '../../product/definition';
import { fresh } from '../../workspace/engine';
import { analyzeStatement } from './analytics';
import { canEditStatement, statementStates } from './policy';
import { countStatementByState, searchStatement, selectStatement } from './selectors';
describe('statement domain module', () => { const records = fresh(product).entities; it('selects only statement records', () => expect(selectStatement(records).every(record => record.kind === 'statement')).toBe(true)); it('searches deterministic fields', () => { const first = selectStatement(records)[0]; expect(first ? searchStatement(records, first.title).map(row => row.id) : []).toEqual(first ? [first.id] : []); }); it('summarizes states', () => expect([...countStatementByState(records).values()].reduce((sum, value) => sum + value, 0)).toBe(selectStatement(records).length)); it('exposes configured states', () => expect(statementStates(product).length).toBeGreaterThan(0)); it('reports analytics', () => expect(analyzeStatement(records).total).toBe(selectStatement(records).length)); it('applies edit policy', () => expect(canEditStatement(product, product.actors[0]!.role)).toBe(product.kinds.find(kind => kind.key === 'statement')!.editors.includes(product.actors[0]!.role))); });
