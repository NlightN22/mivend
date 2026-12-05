import { MigrationInterface, QueryRunner } from 'typeorm';

const TYPES = [
    'reservation-ending-digest',
    'reservation-overdue-digest',
    'reservation-prepaid-release-digest',
    'reservation-released',
];

// Reservation end reminders and the prepaid safety valve (#357); the new types start enabled.
export class ReservationReminders1791701600000 implements MigrationInterface {
    name = 'ReservationReminders1791701600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "reservation_reminder" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "reservationId" character varying NOT NULL, "orderCode" character varying NOT NULL, "kind" character varying NOT NULL, "endsAt" TIMESTAMP NOT NULL, "recipientAdministratorId" character varying NOT NULL, "digestDay" date, "id" SERIAL NOT NULL, CONSTRAINT "PK_76dd0c1c02d774fcdc17c6cff2a" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_f3f6dfc3e5dbb93188ae6bc750" ON "reservation_reminder" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_reservation_reminder_once" ON "reservation_reminder" ("reservationId", "kind", "endsAt", "recipientAdministratorId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_reservation_reminder_digest" ON "reservation_reminder" ("recipientAdministratorId", "kind", "digestDay")`,
        );
        for (const code of TYPES) {
            await queryRunner.query(
                `INSERT INTO "notification_type_setting" ("uuid", "code", "enabledFrom")
                 VALUES (gen_random_uuid(), $1, CURRENT_DATE)
                 ON CONFLICT ("code") DO NOTHING`,
                [code],
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "notification_type_setting" WHERE "code" = ANY($1)`, [
            TYPES,
        ]);
        await queryRunner.query(`DROP TABLE "reservation_reminder"`);
    }
}
