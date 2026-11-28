import { MigrationInterface, QueryRunner } from 'typeorm';

const INDEXES: ReadonlyArray<{ name: string; create: string }> = [
    {
        name: 'IDX_external_approval_request_open',
        create: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_external_approval_request_open" ON "external_approval_request" ("status", "sentAt") WHERE "status" IN ('accepted', 'failed')`,
    },
    {
        name: 'IDX_order_approval_state_open',
        create: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_order_approval_state_open" ON "order" ("customFieldsApprovalstate") WHERE "customFieldsApprovalstate" <> 'NOT_REQUIRED'`,
    },
];

export class ExternalApprovalHealthIndexes1791615200000 implements MigrationInterface {
    name = 'ExternalApprovalHealthIndexes1791615200000';
    // CONCURRENTLY cannot run in a transaction; the order table is large and must keep taking writes.
    transaction = false;

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const { name, create } of INDEXES) {
            await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
            await queryRunner.query(create);
            const [index] = await queryRunner.query(
                `SELECT i.indisvalid AS "valid" FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = $1`,
                [name],
            );
            if (!index?.valid) throw new Error(`Index ${name} was not built valid`);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const { name } of [...INDEXES].reverse()) {
            await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
        }
    }
}
