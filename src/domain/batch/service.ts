import type { Command, Product, Snapshot, Value } from '../../workspace/types';
import { execute } from '../../workspace/engine';
import { findBatch } from './selectors';
export function createBatchCommand(input: {
    id: string;
    actorId: string;
    revision: number;
    title: string;
    fields: Record<string, Value>;
}): Command { return { id: input.id, actorId: input.actorId, expectedRevision: input.revision, type: 'create', kind: 'batch', title: input.title, input: input.fields }; }
export function applyBatchCommand(state: Snapshot, command: Command, product: Product, at: string): Snapshot { return execute(state, command, product, at); }
export function requireBatch(state: Snapshot, id: string) {
    const record = findBatch(state.entities, id);
    if (!record)
        throw new Error('Batch record was not found.');
    return record;
}
