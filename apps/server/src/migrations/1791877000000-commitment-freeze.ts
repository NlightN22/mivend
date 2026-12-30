import { MigrationInterface, QueryRunner } from 'typeorm';

// #546: the freeze of the special terms given against an unfulfilled commitment; additive.
export class CommitmentFreeze1791877000000 implements MigrationInterface {
    name = 'CommitmentFreeze1791877000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const table of ['discount_rule', 'discount_grant', 'discount_registry_entry']) {
            await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN "frozenAt" TIMESTAMP`);
        }
        await queryRunner.query(
            `ALTER TABLE "external_commitment_non_fulfilment_request" ADD COLUMN "freezeState" character varying`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "external_commitment_non_fulfilment_request" DROP COLUMN "freezeState"`,
        );
        for (const table of ['discount_registry_entry', 'discount_grant', 'discount_rule']) {
            await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "frozenAt"`);
        }
    }
}
