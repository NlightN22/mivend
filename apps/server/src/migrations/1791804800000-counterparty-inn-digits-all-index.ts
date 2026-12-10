import { MigrationInterface, QueryRunner } from 'typeorm';

// #471: the partner component query matches inactive counterparties too; keep the expression identical to the active-only index.
export class CounterpartyInnDigitsAllIndex1791804800000 implements MigrationInterface {
    name = 'CounterpartyInnDigitsAllIndex1791804800000';
    // CONCURRENTLY cannot run in a transaction; run with no statement_timeout.
    transaction = false;

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DROP INDEX CONCURRENTLY IF EXISTS "IDX_counterparty_inn_digits_all"`,
        );
        await queryRunner.query(
            `CREATE INDEX CONCURRENTLY "IDX_counterparty_inn_digits_all" ON "counterparty" ((regexp_replace(coalesce("inn", ''), '\\D', '', 'g')))`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_counterparty_inn_digits_all"`);
    }
}
