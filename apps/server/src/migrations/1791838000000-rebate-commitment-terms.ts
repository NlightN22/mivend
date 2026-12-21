import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateCommitmentTerms1791838000000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement" ADD "commitmentTerms" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement" DROP COLUMN "commitmentTerms"`);
    }
}
