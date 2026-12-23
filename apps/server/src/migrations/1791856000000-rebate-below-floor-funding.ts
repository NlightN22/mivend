import { MigrationInterface, QueryRunner } from 'typeorm';

// "Below the floor allowed" on a rebate program and who pays (percent, information only) on agreements and programs; additive (#529).
export class RebateBelowFloorFunding1791856000000 implements MigrationInterface {
    name = 'RebateBelowFloorFunding1791856000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "rebate_program" ADD "belowFloorAllowed" boolean NOT NULL DEFAULT false`,
        );
        for (const table of ['rebate_program', 'rebate_agreement']) {
            await queryRunner.query(
                `ALTER TABLE "${table}" ADD "fundingOwnPercent" numeric(5,2), ADD "fundingSupplierPercent" numeric(5,2)`,
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_program" DROP COLUMN "belowFloorAllowed"`);
        for (const table of ['rebate_program', 'rebate_agreement']) {
            await queryRunner.query(
                `ALTER TABLE "${table}" DROP COLUMN "fundingOwnPercent", DROP COLUMN "fundingSupplierPercent"`,
            );
        }
    }
}
