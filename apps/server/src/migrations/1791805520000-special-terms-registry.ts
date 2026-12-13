import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: the special terms card on the discount registry row (the read model of /commercial-terms/special-terms); additive.
export class SpecialTermsRegistry1791805520000 implements MigrationInterface {
    name = 'SpecialTermsRegistry1791805520000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "title" character varying(200)`,
        );
        await run(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "contractCommitmentId" integer`,
        );
        await run(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "contractNumber" character varying`,
        );
        await run(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "commitmentNumber" character varying`,
        );
        await run(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "commitmentExceptionReason" character varying(500)`,
        );
        await run(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "allowsBelowFloor" boolean NOT NULL DEFAULT false`,
        );
        await run(
            `UPDATE "discount_registry_entry" e SET "title" = r."title", "contractCommitmentId" = r."contractCommitmentId", "commitmentExceptionReason" = r."commitmentExceptionReason", "allowsBelowFloor" = r."allowsBelowFloor"
               FROM "discount_grant_request" r WHERE e."grantRequestId" = r.id::varchar`,
        );
        await run(
            `UPDATE "discount_registry_entry" e SET "commitmentNumber" = c."number", "contractNumber" = k."number"
               FROM "contract_commitment" c JOIN "contract" k ON k.id = c."contractId" WHERE e."contractCommitmentId" = c.id`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        for (const column of [
            'allowsBelowFloor',
            'commitmentExceptionReason',
            'commitmentNumber',
            'contractNumber',
            'contractCommitmentId',
            'title',
        ]) {
            await run(`ALTER TABLE "discount_registry_entry" DROP COLUMN IF EXISTS "${column}"`);
        }
    }
}
