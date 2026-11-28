import { MigrationInterface, QueryRunner } from 'typeorm';
import {
    FOLD_KEY_FUNCTION_SQL,
    SEARCH_KEYED_TABLES,
    searchKeyBackfillBatchSql,
    searchKeyColumnSql,
    searchKeyIndexes,
    searchKeyTriggerSql,
} from 'shared';

const BACKFILL_BATCH = 5000;
const DEADLOCK = '40P01';
const MAX_BATCH_ATTEMPTS = 8;

// Importers write the same rows in other orders; a deadlocked batch is rolled back whole, so it is safe to repeat.
async function backfillBatch(queryRunner: QueryRunner, sql: string): Promise<number> {
    for (let attempt = 1; ; attempt++) {
        try {
            const result = await queryRunner.query(sql, undefined, true);
            return result.affected ?? 0;
        } catch (error) {
            const code = (error as { driverError?: { code?: string } }).driverError?.code;
            if (code !== DEADLOCK || attempt >= MAX_BATCH_ATTEMPTS) throw error;
            await new Promise(resolve => setTimeout(resolve, 250 * attempt));
        }
    }
}

// #416: language-forgiving lookup keys, written by triggers so no write path can leave one empty.
export class LanguageSearchKeys1791614000000 implements MigrationInterface {
    name = 'LanguageSearchKeys1791614000000';
    // CONCURRENTLY cannot run in a transaction; every backfill batch commits on its own.
    transaction = false;
    // Must run with no statement_timeout (a timeout aborts an index build and leaves an INVALID index, dropped on rerun).

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
        await queryRunner.query(FOLD_KEY_FUNCTION_SQL);
        for (const table of SEARCH_KEYED_TABLES) {
            for (const sql of searchKeyColumnSql(table)) await queryRunner.query(sql);
            for (const sql of searchKeyTriggerSql(table)) await queryRunner.query(sql);
        }
        for (const table of SEARCH_KEYED_TABLES) {
            while (
                await backfillBatch(queryRunner, searchKeyBackfillBatchSql(table, BACKFILL_BATCH))
            ) {
                // Each committed batch leaves fewer rows without a key.
            }
        }
        for (const index of SEARCH_KEYED_TABLES.flatMap(searchKeyIndexes)) {
            await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${index.name}"`);
            await queryRunner.query(index.sql);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of SEARCH_KEYED_TABLES) {
            for (const index of searchKeyIndexes(table)) {
                await queryRunner.query(`DROP INDEX IF EXISTS "${index.name}"`);
            }
            await queryRunner.query(
                `DROP TRIGGER IF EXISTS "${table.table}_search_key" ON "${table.table}"`,
            );
            await queryRunner.query(`DROP FUNCTION IF EXISTS "${table.table}_search_key_fn"()`);
            for (const key of table.keys) {
                await queryRunner.query(
                    `ALTER TABLE "${table.table}" DROP COLUMN IF EXISTS "${key.column}"`,
                );
            }
        }
        await queryRunner.query('DROP FUNCTION IF EXISTS mivend_fold_key(text)');
    }
}
