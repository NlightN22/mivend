import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// #480: slice catalog, applicability scopes and their history (ADR-010 stage 1a); additive, no data.
export class CommercialScope1791805400000 implements MigrationInterface {
    name = 'CommercialScope1791805400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `CREATE TABLE "scope_slice" (${STAMPS}, "id" SERIAL NOT NULL, "key" character varying NOT NULL, "nameKey" character varying NOT NULL, "subject" character varying NOT NULL, "context" character varying NOT NULL, "valueType" character varying NOT NULL, "unit" character varying, "operators" text array NOT NULL, "source" character varying NOT NULL, "access" character varying, "freshness" character varying NOT NULL, "freshnessMaxAgeHours" integer, "missingMeaning" character varying NOT NULL, "definitionVersion" integer NOT NULL DEFAULT '1', "definitionHash" character varying NOT NULL, "isActive" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_f8338f654c4e62fc9635a7ea41c" PRIMARY KEY ("id"))`,
        );
        await run(`CREATE UNIQUE INDEX "IDX_scope_slice_key" ON "scope_slice" ("key")`);
        await run(
            `CREATE TABLE "scope_slice_version" (${STAMPS}, "id" SERIAL NOT NULL, "sliceKey" character varying NOT NULL, "definitionVersion" integer NOT NULL, "definition" jsonb NOT NULL, CONSTRAINT "PK_1928f394713f3965f497e356520" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_scope_slice_version_key" ON "scope_slice_version" ("sliceKey", "definitionVersion")`,
        );
        await run(
            `CREATE TABLE "applicability_scope" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "ownerType" character varying NOT NULL, "ownerUuid" uuid NOT NULL, "purpose" character varying NOT NULL DEFAULT 'main', "subjectType" character varying NOT NULL, "mode" character varying NOT NULL DEFAULT 'dynamic', "frozenAt" TIMESTAMP, "frozenFromVersion" integer, "version" integer NOT NULL DEFAULT '1', "createdByUserId" integer, CONSTRAINT "PK_80d713e87060a781a341dd3f1ed" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_1bd489ab4942ab7a065acc69ba" ON "applicability_scope" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_applicability_scope_owner" ON "applicability_scope" ("ownerType", "ownerUuid", "purpose")`,
        );
        await run(
            `CREATE TABLE "scope_group" (${STAMPS}, "id" SERIAL NOT NULL, "scopeId" integer NOT NULL, "parentId" integer, "operator" character varying NOT NULL, "sort" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_d570f9249cd07ea9a3f12d4449b" PRIMARY KEY ("id"))`,
        );
        await run(`CREATE INDEX "IDX_scope_group_scope" ON "scope_group" ("scopeId")`);
        await run(
            `CREATE TABLE "scope_criterion" (${STAMPS}, "id" SERIAL NOT NULL, "scopeId" integer NOT NULL, "groupId" integer NOT NULL, "sliceKey" character varying NOT NULL, "sliceVersion" integer NOT NULL DEFAULT '1', "operator" character varying NOT NULL, "valueJson" jsonb, "exclude" boolean NOT NULL DEFAULT false, "sort" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_efa19eefdd9e31550399dbdc28f" PRIMARY KEY ("id"))`,
        );
        await run(`CREATE INDEX "IDX_scope_criterion_scope" ON "scope_criterion" ("scopeId")`);
        await run(`CREATE INDEX "IDX_scope_criterion_slice" ON "scope_criterion" ("sliceKey")`);
        await run(
            `CREATE TABLE "scope_frozen_member" (${STAMPS}, "id" SERIAL NOT NULL, "scopeId" integer NOT NULL, "subjectId" integer NOT NULL, CONSTRAINT "PK_dabe85a5845b7b517cc7484634d" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_scope_frozen_member_subject" ON "scope_frozen_member" ("scopeId", "subjectId")`,
        );
        await run(
            `CREATE TABLE "scope_history" (${STAMPS}, "id" SERIAL NOT NULL, "scopeId" integer NOT NULL, "version" integer NOT NULL, "event" character varying NOT NULL, "snapshot" jsonb NOT NULL, "byUserId" integer, CONSTRAINT "PK_5beb301c1a97260f0a0733139c8" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_scope_history_version" ON "scope_history" ("scopeId", "version", "event")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of [
            'scope_history',
            'scope_frozen_member',
            'scope_criterion',
            'scope_group',
            'applicability_scope',
            'scope_slice_version',
            'scope_slice',
        ]) {
            await queryRunner.query(`DROP TABLE "${table}"`);
        }
    }
}
