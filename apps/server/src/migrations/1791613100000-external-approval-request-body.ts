import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExternalApprovalRequestBody1791613100000 implements MigrationInterface {
    name = 'ExternalApprovalRequestBody1791613100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "external_approval_request" ADD "requestBody" jsonb NOT NULL DEFAULT '{}'::jsonb`,
        );
        await queryRunner.query(
            `ALTER TABLE "external_approval_request" ALTER COLUMN "requestBody" DROP DEFAULT`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "external_approval_request" DROP COLUMN "requestBody"`,
        );
    }
}
