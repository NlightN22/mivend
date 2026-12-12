import { MigrationInterface, QueryRunner } from 'typeorm';

// #483: the special-terms card on the discount grant request (title, below-floor flag, commitment link); additive.
export class SpecialTermsCard1791805500000 implements MigrationInterface {
    name = 'SpecialTermsCard1791805500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "title" character varying(200)`,
        );
        await run(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "allowsBelowFloor" boolean NOT NULL DEFAULT false`,
        );
        await run(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "contractCommitmentId" integer`,
        );
        await run(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "commitmentExceptionReason" character varying(500)`,
        );
        await run(
            `CREATE INDEX IF NOT EXISTS "IDX_discount_grant_request_commitment" ON "discount_grant_request" ("contractCommitmentId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`DROP INDEX IF EXISTS "IDX_discount_grant_request_commitment"`);
        await run(
            `ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "commitmentExceptionReason"`,
        );
        await run(
            `ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "contractCommitmentId"`,
        );
        await run(`ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "allowsBelowFloor"`);
        await run(`ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "title"`);
    }
}
