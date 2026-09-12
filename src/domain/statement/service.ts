import type { Command, Product, Snapshot, Value } from '../../workspace/types';
import { execute } from '../../workspace/engine';
import { findStatement } from './selectors';
export function createStatementCommand(input: {
    id: string;
    actorId: string;
    revision: number;
    title: string;
    fields: Record<string, Value>;
}): Command { return { id: input.id, actorId: input.actorId, expectedRevision: input.revision, type: 'create', kind: 'statement', title: input.title, input: input.fields }; }
export function applyStatementCommand(state: Snapshot, command: Command, product: Product, at: string): Snapshot { return execute(state, command, product, at); }
export function requireStatement(state: Snapshot, id: string) {
    const record = findStatement(state.entities, id);
    if (!record)
        throw new Error('Statement record was not found.');
    return record;
}
