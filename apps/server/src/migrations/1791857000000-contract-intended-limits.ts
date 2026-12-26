import { MigrationInterface, QueryRunner } from 'typeorm';

// #352: mivend keeps its own intended limit and term of a contract apart from the ERP's echo.
export class ContractIntendedLimits1791857000000 implements MigrationInterface {
    name = 'ContractIntendedLimits1791857000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract" ADD "intendedCreditLimit" character varying, ADD "intendedDebtDaysLimit" integer, ADD "intendedVersion" integer`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract" DROP COLUMN "intendedVersion", DROP COLUMN "intendedDebtDaysLimit", DROP COLUMN "intendedCreditLimit"`,
        );
    }
}
