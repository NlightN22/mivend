import { MigrationInterface, QueryRunner } from 'typeorm';

export class CommitmentFactLeftOut1791832000000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract_commitment_fact" ADD "leftOut" jsonb`);
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract_commitment_fact" DROP COLUMN "leftOut"`);
    }
}
