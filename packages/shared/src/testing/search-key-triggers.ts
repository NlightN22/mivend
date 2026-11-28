import type { DataSource } from 'typeorm';

import {
    FOLD_KEY_FUNCTION_SQL,
    SEARCH_KEYED_TABLES,
    searchKeyColumnSql,
    searchKeyTriggerSql,
} from '../lang-search-sql';

// Gives a synchronized per-file test schema the fold function and the key triggers of the tables it has,
// created from the same SQL the migration runs; the function lands in the schema, so files never race.
export async function installSearchKeyTriggers(dataSource: DataSource): Promise<void> {
    await dataSource.query(FOLD_KEY_FUNCTION_SQL);
    for (const table of SEARCH_KEYED_TABLES) {
        const found = await dataSource.query(
            `SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1`,
            [table.table],
        );
        if (found.length === 0) continue;
        for (const sql of searchKeyColumnSql(table)) await dataSource.query(sql);
        for (const sql of searchKeyTriggerSql(table)) await dataSource.query(sql);
    }
}
