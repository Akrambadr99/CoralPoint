import type { Product } from '../../workspace/types';
export function statementStates(product: Product): readonly string[] { return product.kinds.find(kind => kind.key === 'statement')?.states ?? []; }
export function canEditStatement(product: Product, role: string): boolean { return product.kinds.find(kind => kind.key === 'statement')?.editors.includes(role) ?? false; }
export function statementOperations(product: Product, role: string, state: string) { return product.operations.filter(operation => operation.kind === 'statement' && operation.roles.includes(role) && operation.from.includes(state)); }
