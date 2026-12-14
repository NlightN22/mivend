import { MigrationInterface, QueryRunner } from 'typeorm';

// #486: the program key of accruals and settlements; a separate step because 1791806400000 is already released.
export class RebateProgramAccruals1791807500000 implements MigrationInterface {
    name = 'RebateProgramAccruals1791807500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_accrual_slice" ADD "programUuid" uuid`);
        await queryRunner.query(
            `CREATE INDEX "IDX_rebate_accrual_slice_program" ON "rebate_accrual_slice" ("programUuid")`,
        );
        await queryRunner.query(`ALTER TABLE "rebate_settlement" ADD "programUuid" uuid`);
        await queryRunner.query(
            `CREATE INDEX "IDX_rebate_settlement_program" ON "rebate_settlement" ("programUuid")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_rebate_settlement_program"`);
        await queryRunner.query(`ALTER TABLE "rebate_settlement" DROP COLUMN "programUuid"`);
        await queryRunner.query(`DROP INDEX "IDX_rebate_accrual_slice_program"`);
        await queryRunner.query(`ALTER TABLE "rebate_accrual_slice" DROP COLUMN "programUuid"`);
    }
}
