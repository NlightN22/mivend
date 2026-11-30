import { MigrationInterface, QueryRunner } from 'typeorm';

// Enabling date per registered notification type; the sending plugin registers its row at start.
export class NotificationTypeSetting1791617300000 implements MigrationInterface {
    name = 'NotificationTypeSetting1791617300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "notification_type_setting" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "code" character varying NOT NULL, "enabledFrom" date, CONSTRAINT "PK_956165ea0f4683502b7410de4c1" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_4312bd5744cba416f894ef809e" ON "notification_type_setting" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_d5c94afa0ffc6ef0161c79b71d" ON "notification_type_setting" ("code")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "notification_type_setting"`);
    }
}
