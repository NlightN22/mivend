import { MigrationInterface, QueryRunner } from 'typeorm';

// Automatic renewal terms of a contract (#497); additive, existing contracts do not renew.
export class ContractRenewalFlag1791809300000 implements MigrationInterface {
    name = 'ContractRenewalFlag1791809300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract" ADD "autoRenewal" boolean NOT NULL DEFAULT false`,
        );
        await queryRunner.query(`ALTER TABLE "contract" ADD "renewalNoticeDays" integer`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "renewalNoticeDays"`);
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "autoRenewal"`);
    }
}
