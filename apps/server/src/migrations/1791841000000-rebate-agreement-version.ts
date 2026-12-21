import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateAgreementVersion1791841000000 implements MigrationInterface {
    name = 'RebateAgreementVersion1791841000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement" ADD "supersedesUuid" uuid`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement" DROP COLUMN "supersedesUuid"`);
    }
}
