import { MigrationInterface, QueryRunner } from 'typeorm';

// Territory transfer requests, their number sequence and the outbox of the approval requests (#433).
export class TerritoryTransferRequest1791617000000 implements MigrationInterface {
    name = 'TerritoryTransferRequest1791617000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const base = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL`;
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_territory_transfer" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "territory_transfer_request" (${base}, "number" character varying NOT NULL, "fromTerritoryId" integer NOT NULL, "toTerritoryId" integer NOT NULL, "channelId" integer NOT NULL, "counterparties" jsonb NOT NULL, "reason" text NOT NULL, "effectiveDate" date NOT NULL, "status" character varying NOT NULL DEFAULT 'draft', "requiresApproval" boolean NOT NULL DEFAULT true, "version" integer NOT NULL DEFAULT 1, "initiatorAdministratorId" character varying NOT NULL, "initiatorErpId" character varying, "receivingHeadAdministratorId" character varying, "receivingHeadErpId" character varying, "approvalId" character varying, "statusReason" text, "decidedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_9b6092eabe90d9968f4c1a0b872" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_cfc6c77ee163aa945285cc3f23" ON "territory_transfer_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_transfer_request_number" ON "territory_transfer_request" ("number")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_transfer_request_from" ON "territory_transfer_request" ("fromTerritoryId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_transfer_request_to" ON "territory_transfer_request" ("toTerritoryId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_transfer_request"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_territory_transfer"`);
    }
}
