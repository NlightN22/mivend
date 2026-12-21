import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateRecipientChange1791842000000 implements MigrationInterface {
    name = 'RebateRecipientChange1791842000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "rebate_recipient_change" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "agreementUuid" uuid NOT NULL, "counterpartyId" integer NOT NULL, "status" character varying NOT NULL DEFAULT 'approval', CONSTRAINT "PK_rebate_recipient_change" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_rebate_recipient_change_open" ON "rebate_recipient_change" ("agreementUuid") WHERE "status" = 'approval'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "rebate_recipient_change"`);
    }
}
