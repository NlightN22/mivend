import { MigrationInterface, QueryRunner } from 'typeorm';

export class InboxExpiryState1791701400000 implements MigrationInterface {
    name = 'InboxExpiryState1791701400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "integration_inbox_expiry_state" ("name" character varying NOT NULL, "cursor" bigint NOT NULL DEFAULT '0', "passStartedAt" TIMESTAMP WITH TIME ZONE, "passDeleted" integer NOT NULL DEFAULT '0', "nextPassAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_integration_inbox_expiry_state" PRIMARY KEY ("name"))`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "integration_inbox_expiry_state"`);
    }
}
