import type { SyntheticMessage } from '@mivend/plugin-erp-integration';
import { Client } from 'pg';

// The built module, not the plugin index (that loads the whole plugin); a computed path stops a plugin-less type check from resolving it.
const SYNTHETIC_INBOX_MODULE = '@mivend/plugin-erp-integration/dist/src/synthetic-inbox';

const SETTLE_TIMEOUT_MS = 120_000;
const POLL_MS = 500;

export interface DbTarget {
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
}

interface RowState {
    id: string;
    stream: string;
    entity_id: string;
    status: string;
    outcome: string | null;
    outcome_reason: string | null;
    last_error: string | null;
}

// Writes synthetic ERP messages into a local database's inbox; its own running worker applies them.
// `allowNoop` is for documents the ERP exchange stores but reports as not applied (an inactive discount setup).
export async function deliverMessages(
    db: DbTarget,
    messages: SyntheticMessage[],
    allowNoop = false,
): Promise<void> {
    const { classifySyntheticMessage } = (await import(SYNTHETIC_INBOX_MODULE)) as Pick<
        typeof import('@mivend/plugin-erp-integration'),
        'classifySyntheticMessage'
    >;
    const client = new Client(db);
    await client.connect();
    try {
        const ids: string[] = [];
        for (const message of messages) {
            const classified = classifySyntheticMessage(message);
            if (classified.kind !== 'enqueue')
                throw new Error(`Synthetic ${message.stream} rejected`);
            const { input } = classified;
            const result = await client.query<{ id: string }>(
                `INSERT INTO integration_inbox_event (stream, entity_id, version, source_event_id, payload, status)
                 VALUES ($1, $2, $3, $4, $5, 'pending') RETURNING id`,
                [input.stream, input.entityId, input.version, input.sourceEventId, input.payload],
            );
            ids.push(result.rows[0].id);
        }
        await waitForSettled(client, ids, allowNoop);
    } finally {
        await client.end();
    }
}

async function waitForSettled(client: Client, ids: string[], allowNoop: boolean): Promise<void> {
    const deadline = Date.now() + SETTLE_TIMEOUT_MS;
    for (;;) {
        const { rows } = await client.query<RowState>(
            `SELECT id, stream, entity_id, status, outcome, outcome_reason, last_error
             FROM integration_inbox_event WHERE id = ANY($1::bigint[])`,
            [ids],
        );
        const bad = rows.find(
            r =>
                r.status === 'failed' ||
                r.status === 'dependency_missing' ||
                (r.outcome === 'noop' && !allowNoop),
        );
        if (bad)
            throw new Error(
                `Inbox ${bad.stream}/${bad.entity_id} did not apply: ${JSON.stringify(bad)}`,
            );
        if (rows.every(r => r.status === 'processed')) return;
        if (Date.now() > deadline)
            throw new Error(`Inbox rows did not settle: ${JSON.stringify(rows)}`);
        await new Promise(resolve => setTimeout(resolve, POLL_MS));
    }
}

export async function runSqlOn(db: DbTarget, sql: string, params: unknown[] = []): Promise<number> {
    const client = new Client(db);
    await client.connect();
    try {
        return (await client.query(sql, params)).rowCount ?? 0;
    } finally {
        await client.end();
    }
}
