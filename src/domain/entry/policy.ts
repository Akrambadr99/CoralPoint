import type { Product } from '../../workspace/types';
export function entryStates(product: Product): readonly string[] { return product.kinds.find(kind => kind.key === 'entry')?.states ?? []; }
export function canEditEntry(product: Product, role: string): boolean { return product.kinds.find(kind => kind.key === 'entry')?.editors.includes(role) ?? false; }
export function entryOperations(product: Product, role: string, state: string) { return product.operations.filter(operation => operation.kind === 'entry' && operation.roles.includes(role) && operation.from.includes(state)); }
