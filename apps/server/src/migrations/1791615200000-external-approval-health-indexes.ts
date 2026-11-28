import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExternalApprovalHealthIndexes1791615200000 implements MigrationInterface {
    name = 'ExternalApprovalHealthIndexes1791615200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE INDEX "IDX_external_approval_request_open" ON "external_approval_request" ("status", "sentAt") WHERE "status" IN ('accepted', 'failed')`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_order_approval_state_open" ON "order" ("customFieldsApprovalstate") WHERE "customFieldsApprovalstate" <> 'NOT_REQUIRED'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_order_approval_state_open"`);
        await queryRunner.query(`DROP INDEX "IDX_external_approval_request_open"`);
    }
}
