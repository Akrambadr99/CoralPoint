import type { Product } from '../../workspace/types';
export function accountStates(product: Product): readonly string[] { return product.kinds.find(kind => kind.key === 'account')?.states ?? []; }
export function canEditAccount(product: Product, role: string): boolean { return product.kinds.find(kind => kind.key === 'account')?.editors.includes(role) ?? false; }
export function accountOperations(product: Product, role: string, state: string) { return product.operations.filter(operation => operation.kind === 'account' && operation.roles.includes(role) && operation.from.includes(state)); }
