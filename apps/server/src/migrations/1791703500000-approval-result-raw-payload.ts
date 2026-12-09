import { MigrationInterface, QueryRunner } from 'typeorm';

export class ApprovalResultRawPayload1791703500000 implements MigrationInterface {
    name = 'ApprovalResultRawPayload1791703500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "external_approval_result" ADD "rawPayload" text`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "external_approval_result" DROP COLUMN "rawPayload"`);
    }
}
