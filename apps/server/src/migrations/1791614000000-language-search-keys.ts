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
            for (;;) {
                const result = await queryRunner.query(
                    searchKeyBackfillBatchSql(table, BACKFILL_BATCH),
                    undefined,
                    true,
                );
                if (!result.affected) break;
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
