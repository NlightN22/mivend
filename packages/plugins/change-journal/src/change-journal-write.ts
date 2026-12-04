import { randomUUID } from 'node:crypto';

import type { ChangeJournalRecord } from './change-journal.types';

export interface SqlRunner {
    query(sql: string, params?: unknown[]): Promise<unknown>;
}

export async function insertJournalEntry(runner: SqlRunner, r: ChangeJournalRecord): Promise<void> {
    await runner.query(
        `INSERT INTO "change_journal_entry" ("uuid", "occurredAt", "actorType", "userId", "administratorId",
            "source", "requestId", "sessionId", "entityType", "entityId", "entityUuid", "action", "changes")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
            randomUUID(),
            r.occurredAt,
            r.actorType,
            r.userId,
            r.administratorId,
            r.source,
            r.requestId,
            r.sessionId,
            r.entityType,
            r.entityId,
            r.entityUuid,
            r.action,
            JSON.stringify(r.changes),
        ],
    );
}

// One statement per chunk with a fixed parameter count, so no row count reaches the protocol's parameter limit.
export async function insertJournalEntries(
    runner: SqlRunner,
    records: readonly ChangeJournalRecord[],
): Promise<void> {
    if (records.length === 1) return insertJournalEntry(runner, records[0]);
    if (records.length === 0) return;
    const column = <T>(read: (r: ChangeJournalRecord) => T): T[] => records.map(read);
    await runner.query(
        `INSERT INTO "change_journal_entry" ("uuid", "occurredAt", "actorType", "userId", "administratorId",
            "source", "requestId", "sessionId", "entityType", "entityId", "entityUuid", "action", "changes")
         SELECT * FROM unnest($1::uuid[], $2::timestamp[], $3::varchar[], $4::varchar[], $5::varchar[],
            $6::varchar[], $7::varchar[], $8::varchar[], $9::varchar[], $10::varchar[], $11::varchar[],
            $12::varchar[], $13::jsonb[])`,
        [
            column(() => randomUUID()),
            column(r => r.occurredAt),
            column(r => r.actorType),
            column(r => r.userId),
            column(r => r.administratorId),
            column(r => r.source),
            column(r => r.requestId),
            column(r => r.sessionId),
            column(r => r.entityType),
            column(r => r.entityId),
            column(r => r.entityUuid),
            column(r => r.action),
            column(r => JSON.stringify(r.changes)),
        ],
    );
}
