import { MigrationInterface, QueryRunner } from 'typeorm';

// #487: the second approval of a grant that may go below the floor price; additive, the unique key of the outbox row gains the component.
export class GrantBelowFloor1791805510000 implements MigrationInterface {
    name = 'GrantBelowFloor1791805510000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "floorRequired" integer NOT NULL DEFAULT 0`,
        );
        await run(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "floorApproved" integer NOT NULL DEFAULT 0`,
        );
        await run(
            `ALTER TABLE "discount_grant_request" ADD COLUMN IF NOT EXISTS "grantApproved" boolean NOT NULL DEFAULT false`,
        );
        await run(
            `ALTER TABLE "discount_grant" ADD COLUMN IF NOT EXISTS "allowsBelowFloor" boolean NOT NULL DEFAULT false`,
        );
        await run(
            `ALTER TABLE "external_grant_approval_request" ADD COLUMN IF NOT EXISTS "component" character varying NOT NULL DEFAULT 'grant'`,
        );
        await run(
            `ALTER TABLE "external_grant_approval_request" ADD COLUMN IF NOT EXISTS "counterpartyId" integer NOT NULL DEFAULT 0`,
        );
        await run(
            `ALTER TABLE "external_grant_approval_request" ADD COLUMN IF NOT EXISTS "documentKey" character varying(128)`,
        );
        await run(`DROP INDEX IF EXISTS "IDX_external_grant_approval_request_doc"`);
        await run(
            `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_external_grant_approval_request_doc" ON "external_grant_approval_request" ("documentUuid", "documentVersion", "component", "counterpartyId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`DROP INDEX IF EXISTS "IDX_external_grant_approval_request_doc"`);
        await run(
            `ALTER TABLE "external_grant_approval_request" DROP COLUMN IF EXISTS "documentKey"`,
        );
        await run(
            `ALTER TABLE "external_grant_approval_request" DROP COLUMN IF EXISTS "counterpartyId"`,
        );
        await run(
            `ALTER TABLE "external_grant_approval_request" DROP COLUMN IF EXISTS "component"`,
        );
        await run(
            `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_external_grant_approval_request_doc" ON "external_grant_approval_request" ("documentUuid", "documentVersion")`,
        );
        await run(`ALTER TABLE "discount_grant" DROP COLUMN IF EXISTS "allowsBelowFloor"`);
        await run(`ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "grantApproved"`);
        await run(`ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "floorApproved"`);
        await run(`ALTER TABLE "discount_grant_request" DROP COLUMN IF EXISTS "floorRequired"`);
    }
}
