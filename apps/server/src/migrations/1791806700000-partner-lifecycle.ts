import { MigrationInterface, QueryRunner } from 'typeorm';

const STATES = `'new', 'active', 'declining', 'fading', 'lost', 'recovered'`;

// #471 L-1: computed partner relationship state, its method versions, transitions and the manager's records; additive.
export class PartnerLifecycle1791806700000 implements MigrationInterface {
    name = 'PartnerLifecycle1791806700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "partner_lifecycle_method" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "version" integer NOT NULL, "isCurrent" boolean NOT NULL DEFAULT false, "windowDays" integer NOT NULL, "lostAfterDays" integer NOT NULL, "newWithinDays" integer NOT NULL, "decliningPercent" integer NOT NULL, "recoveredHoldDays" integer NOT NULL, "note" text, "id" SERIAL NOT NULL, CONSTRAINT "CHK_partner_lifecycle_method_ranges" CHECK ("windowDays" BETWEEN 7 AND 365 AND "lostAfterDays" > "windowDays" AND "lostAfterDays" <= 730 AND "newWithinDays" BETWEEN 1 AND 730 AND "decliningPercent" BETWEEN 1 AND 99 AND "recoveredHoldDays" BETWEEN 0 AND 730), CONSTRAINT "PK_8a1931a2f6602e563733dd5a193" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_8894119ef717e4ec5cc0b8240f" ON "partner_lifecycle_method" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_lifecycle_method_version" ON "partner_lifecycle_method" ("version")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_lifecycle_method_current" ON "partner_lifecycle_method" ("isCurrent") WHERE "isCurrent" = true`,
        );

        await queryRunner.query(
            `CREATE TABLE "partner_lifecycle_reason" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "code" character varying NOT NULL, "sortOrder" integer NOT NULL DEFAULT '0', "isActive" boolean NOT NULL DEFAULT true, "id" SERIAL NOT NULL, CONSTRAINT "PK_0006c260486a20dca0983ba1f3a" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_3f6702954cb99bb591cdae7107" ON "partner_lifecycle_reason" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_lifecycle_reason_code" ON "partner_lifecycle_reason" ("code")`,
        );

        await queryRunner.query(
            `CREATE TABLE "partner_lifecycle_state" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "partnerId" integer NOT NULL, "state" character varying NOT NULL, "since" date NOT NULL, "methodId" integer NOT NULL, "computedAt" TIMESTAMP NOT NULL, "facts" jsonb NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "CHK_partner_lifecycle_state_state" CHECK ("state" IN (${STATES})), CONSTRAINT "PK_efe24d2e7035d861c8c12341188" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_2fad78295bee2dbd1540b8dd85" ON "partner_lifecycle_state" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_lifecycle_state_partner" ON "partner_lifecycle_state" ("partnerId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_lifecycle_state_state" ON "partner_lifecycle_state" ("state")`,
        );

        await queryRunner.query(
            `CREATE TABLE "partner_lifecycle_transition" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "partnerId" integer NOT NULL, "fromState" character varying, "toState" character varying NOT NULL, "transitionDate" date NOT NULL, "methodId" integer NOT NULL, "facts" jsonb NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "CHK_partner_lifecycle_transition_to" CHECK ("toState" IN (${STATES})), CONSTRAINT "PK_b2c5c34226e6ba0aef9c543aeb0" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_9e87cc2d9f253cc4f9f2db5db5" ON "partner_lifecycle_transition" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_lifecycle_transition_partner" ON "partner_lifecycle_transition" ("partnerId", "transitionDate")`,
        );

        await queryRunner.query(
            `CREATE TABLE "partner_lifecycle_record" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "partnerId" integer NOT NULL, "transitionId" integer NOT NULL, "reasonId" integer NOT NULL, "actionText" text, "comment" text, "followUpOn" date, "authorAdministratorId" character varying, "id" SERIAL NOT NULL, CONSTRAINT "PK_ee232abc2cc55d101164961db8e" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_2b67b01df2f92f101b4dd4636b" ON "partner_lifecycle_record" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_lifecycle_record_transition" ON "partner_lifecycle_record" ("transitionId", "createdAt")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_lifecycle_record_partner" ON "partner_lifecycle_record" ("partnerId")`,
        );

        await queryRunner.query(
            `INSERT INTO "partner_lifecycle_method" ("uuid", "version", "isCurrent", "windowDays", "lostAfterDays", "newWithinDays", "decliningPercent", "recoveredHoldDays", "note") VALUES (gen_random_uuid(), 1, true, 90, 365, 90, 50, 90, 'ADR-006 MVP defaults: purchase-activity windows')`,
        );
        const reasons = [
            'seasonal-pause',
            'moved-to-competitor',
            'price',
            'assortment-or-stock',
            'payment-terms',
            'service-quality',
            'business-closed',
            'buys-through-other-counterparty',
            'no-contact',
            'other',
        ];
        for (const [index, code] of reasons.entries()) {
            await queryRunner.query(
                `INSERT INTO "partner_lifecycle_reason" ("uuid", "code", "sortOrder") VALUES (gen_random_uuid(), $1, $2)`,
                [code, (index + 1) * 10],
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "partner_lifecycle_record"`);
        await queryRunner.query(`DROP TABLE "partner_lifecycle_transition"`);
        await queryRunner.query(`DROP TABLE "partner_lifecycle_state"`);
        await queryRunner.query(`DROP TABLE "partner_lifecycle_reason"`);
        await queryRunner.query(`DROP TABLE "partner_lifecycle_method"`);
    }
}
