import type { Command, Product, Snapshot, Value } from '../../workspace/types';
import { execute } from '../../workspace/engine';
import { findEntry } from './selectors';
export function createEntryCommand(input: {
    id: string;
    actorId: string;
    revision: number;
    title: string;
    fields: Record<string, Value>;
}): Command { return { id: input.id, actorId: input.actorId, expectedRevision: input.revision, type: 'create', kind: 'entry', title: input.title, input: input.fields }; }
export function applyEntryCommand(state: Snapshot, command: Command, product: Product, at: string): Snapshot { return execute(state, command, product, at); }
export function requireEntry(state: Snapshot, id: string) {
    const record = findEntry(state.entities, id);
    if (!record)
        throw new Error('Entry record was not found.');
    return record;
}
