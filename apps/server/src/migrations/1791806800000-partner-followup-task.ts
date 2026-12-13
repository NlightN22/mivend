import { MigrationInterface, QueryRunner } from 'typeorm';

const TITLES: Record<string, string> = {
    'seasonal-pause': 'Сезонная пауза',
    'moved-to-competitor': 'Ушёл к конкуренту',
    price: 'Цена',
    'assortment-or-stock': 'Ассортимент или наличие',
    'payment-terms': 'Условия оплаты',
    'service-quality': 'Качество обслуживания',
    'business-closed': 'Бизнес закрыт',
    'buys-through-other-counterparty': 'Покупает через другого контрагента',
    'no-contact': 'Нет контакта',
    other: 'Другое',
};

// #471 L-1b: the follow-up task of a manager record (outbox row of the task sent to Work), the business names Work shows, and the assignee's outcome on the record; additive.
export class PartnerFollowupTask1791806800000 implements MigrationInterface {
    name = 'PartnerFollowupTask1791806800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner_lifecycle_reason" ADD "title" character varying NOT NULL DEFAULT ''`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_lifecycle_record" ADD "followUpOutcome" character varying`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_lifecycle_record" ADD "followUpClosedAt" TIMESTAMP WITH TIME ZONE`,
        );
        for (const [code, title] of Object.entries(TITLES)) {
            await queryRunner.query(
                `UPDATE "partner_lifecycle_reason" SET "title" = $2 WHERE "code" = $1`,
                [code, title],
            );
        }
        await queryRunner.query(
            `CREATE TABLE "external_partner_followup_task" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "recordUuid" uuid NOT NULL, "ownerErpId" character varying NOT NULL, "businessKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'open', "closedOutcome" character varying, "revision" integer NOT NULL DEFAULT '0', "sendStatus" character varying NOT NULL DEFAULT 'idle', "pendingBody" jsonb, "pendingHash" character varying, "pendingCloses" boolean NOT NULL DEFAULT false, "idempotencyKey" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "plannerRequeues" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "lastSentAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_5374a6d9e162a217359ca3a319a" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_13b626a1389318df4a90ada084" ON "external_partner_followup_task" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_partner_followup_task_key" ON "external_partner_followup_task" ("businessKey")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_partner_followup_task_record" ON "external_partner_followup_task" ("recordUuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_partner_followup_task_sweep" ON "external_partner_followup_task" ("nextRetryAt") WHERE "sendStatus" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_partner_followup_task"`);
        await queryRunner.query(
            `ALTER TABLE "partner_lifecycle_record" DROP COLUMN "followUpClosedAt"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_lifecycle_record" DROP COLUMN "followUpOutcome"`,
        );
        await queryRunner.query(`ALTER TABLE "partner_lifecycle_reason" DROP COLUMN "title"`);
    }
}
