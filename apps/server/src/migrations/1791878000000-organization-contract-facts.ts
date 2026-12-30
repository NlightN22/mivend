import { MigrationInterface, QueryRunner } from 'typeorm';

// #497: portal-owned facts the contract prints for the organization; additive, nullable.
export class OrganizationContractFacts1791878000000 implements MigrationInterface {
    name = 'OrganizationContractFacts1791878000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "organization_requisites" ADD "signerBasis" character varying`,
        );
        await queryRunner.query(
            `ALTER TABLE "organization_requisites" ADD "email" character varying`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "organization_requisites" DROP COLUMN "email"`);
        await queryRunner.query(`ALTER TABLE "organization_requisites" DROP COLUMN "signerBasis"`);
    }
}
