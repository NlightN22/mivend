import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExternalApprovalDetail1791615300000 implements MigrationInterface {
    name = 'ExternalApprovalDetail1791615300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "order" ADD "customFieldsApprovaldetail" text`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsApprovaldetail"`);
    }
}
