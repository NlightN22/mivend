import {
    FOLD_KEY_FUNCTION_SQL,
    SEARCH_KEYED_TABLES,
    searchKeyBackfillBatchSql,
    searchKeyColumnSql,
    searchKeyTriggerSql,
} from 'shared';

import { createDbClient } from './db-client';

const BATCH = 5000;

// synchronize creates the key columns but not the fold function or triggers; production gets them from migration 1791614000000 (#416).
export async function installDevSearchKeys(): Promise<void> {
    if (process.env.NODE_ENV === 'production') return;
    const client = createDbClient();
    await client.connect();
    try {
        await client.query(FOLD_KEY_FUNCTION_SQL);
        for (const table of SEARCH_KEYED_TABLES) {
            const { rows } = await client.query(
                `SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1`,
                [table.table],
            );
            if (rows.length === 0) continue;
            for (const sql of [...searchKeyColumnSql(table), ...searchKeyTriggerSql(table)]) {
                await client.query(sql);
            }
            for (;;) {
                const result = await client.query(searchKeyBackfillBatchSql(table, BATCH));
                if (!result.rowCount) break;
            }
        }
    } finally {
        await client.end();
    }
}
