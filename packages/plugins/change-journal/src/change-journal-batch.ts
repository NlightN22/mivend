import { insertJournalEntries, type SqlRunner } from './change-journal-write';
import type { ChangeJournalRecord } from './change-journal.types';

export const JOURNAL_CHUNK_SIZE = 1000;

type PendingRecord = Promise<ChangeJournalRecord | null>;

interface Batch {
    items: PendingRecord[];
    written: Promise<void>;
}

const open = new WeakMap<object, Batch>();

function startBatch(key: object, runner: SqlRunner): Batch {
    const items: PendingRecord[] = [];
    // Runs after the synchronous broadcast of one TypeORM operation, which awaits it before its next statement.
    const written = Promise.resolve().then(async () => {
        if (open.get(key)?.items === items) open.delete(key);
        const records = await Promise.all(items);
        await insertJournalEntries(
            runner,
            records.filter((r): r is ChangeJournalRecord => r !== null),
        );
    });
    const batch = { items, written };
    open.set(key, batch);
    return batch;
}

// Collects the entries of one TypeORM operation per query runner; call before any await in the subscriber hook.
export function queueJournalEntry(
    key: object,
    runner: SqlRunner,
    record: PendingRecord,
): Promise<void> {
    const batch = open.get(key) ?? startBatch(key, runner);
    batch.items.push(record);
    if (batch.items.length >= JOURNAL_CHUNK_SIZE) open.delete(key);
    return batch.written;
}
