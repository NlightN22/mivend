import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractClosing1791811700000 implements MigrationInterface {
    name = 'ContractClosing1791811700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract" ADD "finishedOn" date, ADD "closeBlockers" text array`,
        );
        await queryRunner.query(`ALTER TABLE "contract_commitment" ADD "closedOn" date`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract_commitment" DROP COLUMN "closedOn"`);
        await queryRunner.query(
            `ALTER TABLE "contract" DROP COLUMN "closeBlockers", DROP COLUMN "finishedOn"`,
        );
    }
}
