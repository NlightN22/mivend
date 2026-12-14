import { MigrationInterface, QueryRunner } from 'typeorm';

// #498: a partner commitment survives merge, split and move; additive.
export class PartnerCommitmentTransfer1791808480000 implements MigrationInterface {
    name = 'PartnerCommitmentTransfer1791808480000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner_commitment" ADD "lineage" jsonb NOT NULL DEFAULT '[]'`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_commitment" ADD "carriedFromNumber" character varying`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "partner_commitment" DROP COLUMN "carriedFromNumber"`);
        await queryRunner.query(`ALTER TABLE "partner_commitment" DROP COLUMN "lineage"`);
    }
}
