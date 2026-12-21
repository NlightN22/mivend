import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateCoveredContractEnd1791840000000 implements MigrationInterface {
    name = 'RebateCoveredContractEnd1791840000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement_contract" ADD "endedOn" date`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement_contract" DROP COLUMN "endedOn"`);
    }
}
