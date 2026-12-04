import {
    EntitySubscriberInterface,
    EventSubscriber,
    InsertEvent,
    ObjectLiteral,
    RecoverEvent,
    RemoveEvent,
    SoftRemoveEvent,
    UpdateEvent,
} from 'typeorm';
import type { EntityManager, EntityMetadata, QueryRunner } from 'typeorm';

import type { ChangeAction, ChangeJournalRecord, FieldChanges } from './change-journal.types';
import { BACKGROUND_SOURCE, currentChangeScope, SYSTEM_ACTOR } from './change-journal-context';
import { snapshotChanges, updateChanges } from './change-journal-diff';
import { isJournaled } from './change-journal-scope';
import { queueJournalEntry } from './change-journal-batch';

function idOf(metadata: EntityMetadata, entity: ObjectLiteral | undefined): string | null {
    if (!entity) return null;
    const ids = metadata.primaryColumns.map(c => c.getEntityValue(entity) as unknown);
    if (ids.length === 0 || ids.some(v => v === undefined || v === null)) return null;
    return ids.map(String).join(':');
}

function idOfRaw(raw: unknown): string | null {
    if (raw === undefined || raw === null) return null;
    if (typeof raw === 'object') return Object.values(raw).map(String).join(':');
    return String(raw);
}

function uuidOf(metadata: EntityMetadata, entity: ObjectLiteral): string | null {
    const value: unknown = metadata.findColumnWithPropertyName('uuid')?.getEntityValue(entity);
    return typeof value === 'string' ? value : null;
}

interface ChangeEvent {
    manager: EntityManager;
    queryRunner: QueryRunner;
    metadata: EntityMetadata;
}

// Everything read from the entity is taken before the first await, while it still holds this change.
async function describe(
    { manager, metadata }: ChangeEvent,
    action: ChangeAction,
    entity: ObjectLiteral | undefined,
    changes: () => FieldChanges,
    fallbackId: unknown,
): Promise<ChangeJournalRecord | null> {
    const entityId = idOf(metadata, entity) ?? idOfRaw(fallbackId);
    // Query-builder bulk updates/deletes carry no row identity; documented as a known gap.
    if (!entityId) return null;
    const diff = changes();
    if (action === 'update' && Object.keys(diff).length === 0) return null;
    const scope = currentChangeScope();
    if (scope && !scope.journaled) return null;
    const entityUuid = entity ? uuidOf(metadata, entity) : null;
    const occurredAt = new Date();
    const requestId = scope?.requestId ?? null;
    const source = scope?.source ?? BACKGROUND_SOURCE;
    const actor = scope ? await scope.resolveActor(manager) : SYSTEM_ACTOR;
    return {
        ...actor,
        source,
        requestId,
        sessionId: scope?.sessionId() ?? null,
        entityType: metadata.name,
        entityId,
        entityUuid,
        action,
        changes: diff,
        occurredAt,
    };
}

// Runs on event.manager, so the entries commit or roll back with the change itself; the rows of one operation
// are written together (change-journal-batch.ts).
function record(
    event: ChangeEvent,
    action: ChangeAction,
    entity: ObjectLiteral | undefined,
    changes: () => FieldChanges,
    fallbackId?: unknown,
): Promise<void> {
    if (!isJournaled(event.metadata.name)) return Promise.resolve();
    return queueJournalEntry(
        event.queryRunner,
        event.manager,
        describe(event, action, entity, changes, fallbackId),
    );
}

@EventSubscriber()
export class ChangeJournalSubscriber implements EntitySubscriberInterface {
    afterInsert(event: InsertEvent<ObjectLiteral>): Promise<void> {
        const { metadata, entity } = event;
        return record(event, 'insert', entity, () =>
            snapshotChanges(metadata.columns, entity, 'after'),
        );
    }

    afterUpdate(event: UpdateEvent<ObjectLiteral>): Promise<void> {
        const { databaseEntity } = event;
        const entity = event.entity as ObjectLiteral | undefined;
        return record(event, 'update', entity, () =>
            updateChanges(
                event.updatedColumns,
                event.updatedRelations,
                entity ?? {},
                databaseEntity,
            ),
        );
    }

    afterSoftRemove(event: SoftRemoveEvent<ObjectLiteral>): Promise<void> {
        const entity = event.databaseEntity ?? event.entity;
        return record(event, 'soft-remove', entity, () => ({}), event.entityId);
    }

    afterRecover(event: RecoverEvent<ObjectLiteral>): Promise<void> {
        const entity = event.databaseEntity ?? event.entity;
        return record(event, 'recover', entity, () => ({}), event.entityId);
    }

    afterRemove(event: RemoveEvent<ObjectLiteral>): Promise<void> {
        const { metadata } = event;
        const entity = event.databaseEntity ?? event.entity;
        return record(
            event,
            'remove',
            entity,
            () => (entity ? snapshotChanges(metadata.columns, entity, 'before') : {}),
            event.entityId,
        );
    }
}
