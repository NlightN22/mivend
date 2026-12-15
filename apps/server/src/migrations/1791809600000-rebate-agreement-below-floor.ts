import { MigrationInterface, QueryRunner } from 'typeorm';

// Whether the rebate reserve of an agreement may be set against a price below the floor; additive.
export class RebateAgreementBelowFloor1791809600000 implements MigrationInterface {
    name = 'RebateAgreementBelowFloor1791809600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "rebate_agreement" ADD "belowFloorAllowed" boolean NOT NULL DEFAULT false`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement" DROP COLUMN "belowFloorAllowed"`);
    }
}
