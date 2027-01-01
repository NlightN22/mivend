import { MigrationInterface, QueryRunner } from 'typeorm';

// #496 slice 1: partner risk level, stop flags and the risk rule rows; additive.
export class PartnerRisk1791904000000 implements MigrationInterface {
    name = 'PartnerRisk1791904000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        const base = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL`;
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_partner_block" START 1`);
        await run(
            `CREATE TABLE "partner_risk_state" (${base}, "partnerId" integer NOT NULL, "calculatedLevel" character varying NOT NULL DEFAULT 'low', "expertLevel" character varying, "expertUntil" date, "expertSetBy" character varying, "effectiveLevel" character varying NOT NULL DEFAULT 'low', CONSTRAINT "PK_aef70f4a50cc96fb25ce82f7c4e" PRIMARY KEY ("id"), CONSTRAINT "CHK_partner_risk_state_levels" CHECK ("calculatedLevel" IN ('low','medium','high') AND "effectiveLevel" IN ('low','medium','high') AND ("expertLevel" IS NULL OR "expertLevel" IN ('low','medium','high'))), CONSTRAINT "CHK_partner_risk_state_set_by" CHECK ("expertSetBy" IS NULL OR "expertSetBy" IN ('manager','security')))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_cbd2f85f73991d7b2df1c89b94" ON "partner_risk_state" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_partner_risk_state_partner" ON "partner_risk_state" ("partnerId")`,
        );
        await run(
            `CREATE INDEX "IDX_partner_risk_state_until" ON "partner_risk_state" ("expertUntil") WHERE "expertUntil" IS NOT NULL`,
        );
        await run(
            `CREATE TABLE "partner_risk_event" (${base}, "partnerId" integer NOT NULL, "kind" character varying NOT NULL, "source" character varying NOT NULL, "fromLevel" character varying NOT NULL, "toLevel" character varying NOT NULL, "until" date, "reason" text, "actorAdministratorId" character varying, CONSTRAINT "PK_ea00360a697c6e4b633a4264963" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_039eb9be6e6e5cbd1caf4ceb04" ON "partner_risk_event" ("uuid")`,
        );
        await run(
            `CREATE INDEX "IDX_partner_risk_event_partner" ON "partner_risk_event" ("partnerId", "id")`,
        );
        await run(
            `CREATE TABLE "partner_block" (${base}, "number" character varying NOT NULL, "partnerId" integer NOT NULL, "level" character varying NOT NULL, "setByAdministratorId" character varying NOT NULL, "setAt" TIMESTAMP WITH TIME ZONE NOT NULL, "reason" text NOT NULL, "removedByAdministratorId" character varying, "removedByLevel" character varying, "removedAt" TIMESTAMP WITH TIME ZONE, "removalReason" text, CONSTRAINT "PK_8cc034bb9bef4d1fa7eb1b9629c" PRIMARY KEY ("id"), CONSTRAINT "CHK_partner_block_level" CHECK ("level" IN ('manager','head','security')))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_a942d491f3cc810bcfba231e34" ON "partner_block" ("uuid")`,
        );
        await run(`CREATE UNIQUE INDEX "IDX_partner_block_number" ON "partner_block" ("number")`);
        await run(
            `CREATE INDEX "IDX_partner_block_active" ON "partner_block" ("partnerId") WHERE "removedAt" IS NULL`,
        );
        await run(
            `CREATE TABLE "partner_risk_rule" (${base}, "ruleKey" character varying NOT NULL, "value" numeric(10,2) NOT NULL, CONSTRAINT "PK_01ff373bc678765fb43746d142c" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_f29ec13b5d30b7c962e050b6e9" ON "partner_risk_rule" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_partner_risk_rule_key" ON "partner_risk_rule" ("ruleKey")`,
        );
        await run(
            `INSERT INTO "partner_risk_rule" ("uuid", "ruleKey", "value") VALUES
             (gen_random_uuid(), 'duration.min-days', 7), (gen_random_uuid(), 'duration.max-days', 90),
             (gen_random_uuid(), 'duration.default-days', 30),
             (gen_random_uuid(), 'utilization.medium', 70), (gen_random_uuid(), 'utilization.high', 90),
             (gen_random_uuid(), 'overdue.medium', 10), (gen_random_uuid(), 'overdue.high', 30)`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of [
            'partner_risk_rule',
            'partner_block',
            'partner_risk_event',
            'partner_risk_state',
        ]) {
            await queryRunner.query(`DROP TABLE "${table}"`);
        }
        await queryRunner.query(`DROP SEQUENCE "mivend_number_seq_partner_block"`);
    }
}
