import type { Product } from '../../workspace/types';
export function batchStates(product: Product): readonly string[] { return product.kinds.find(kind => kind.key === 'batch')?.states ?? []; }
export function canEditBatch(product: Product, role: string): boolean { return product.kinds.find(kind => kind.key === 'batch')?.editors.includes(role) ?? false; }
export function batchOperations(product: Product, role: string, state: string) { return product.operations.filter(operation => operation.kind === 'batch' && operation.roles.includes(role) && operation.from.includes(state)); }
