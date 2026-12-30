import { MigrationInterface, QueryRunner } from 'typeorm';

// #497: the electronic document exchange id is held by the organization and the counterparty, not the contract.
export class ContractPrintFacts1791876000000 implements MigrationInterface {
    name = 'ContractPrintFacts1791876000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "organization_requisites" ADD "edoId" character varying`,
        );
        await queryRunner.query(`ALTER TABLE "counterparty" ADD "edoId" character varying`);
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "noticeEdoId"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract" ADD "noticeEdoId" character varying`);
        await queryRunner.query(`ALTER TABLE "counterparty" DROP COLUMN "edoId"`);
        await queryRunner.query(`ALTER TABLE "organization_requisites" DROP COLUMN "edoId"`);
    }
}
