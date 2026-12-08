import { MigrationInterface, QueryRunner } from 'typeorm';

const NAME = 'IDX_external_approval_result_rejected_recent';

export class ExternalApprovalResultErrorIndex1791703100000 implements MigrationInterface {
    name = 'ExternalApprovalResultErrorIndex1791703100000';
    // CONCURRENTLY cannot run in a transaction; the result table keeps taking writes.
    transaction = false;

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${NAME}"`);
        await queryRunner.query(
            `CREATE INDEX CONCURRENTLY IF NOT EXISTS "${NAME}" ON "external_approval_result" ("createdAt") WHERE "status" = 'rejected'`,
        );
        const [index] = await queryRunner.query(
            `SELECT i.indisvalid AS "valid" FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = $1`,
            [NAME],
        );
        if (!index?.valid) throw new Error(`Index ${NAME} was not built valid`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${NAME}"`);
    }
}
