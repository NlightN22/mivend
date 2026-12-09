import { MigrationInterface, QueryRunner } from 'typeorm';

// #474: partner review marks, retirement by merge and the structure operation audit log.
export class PartnerStructure1791804200000 implements MigrationInterface {
    name = 'PartnerStructure1791804200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner" ADD "reviewReason" character varying, ADD "reviewedAt" TIMESTAMP, ADD "reviewedById" character varying, ADD "retiredIntoPartnerId" integer`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_review" ON "partner" ("reviewReason") WHERE "reviewReason" IS NOT NULL`,
        );
        await queryRunner.query(
            `CREATE TABLE "partner_structure_log" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "operation" character varying NOT NULL, "reason" text NOT NULL, "actorAdministratorId" character varying, "effectiveDate" date NOT NULL, "partnerIds" integer array NOT NULL, "counterpartyIds" integer array NOT NULL, CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve')), CONSTRAINT "PK_partner_structure_log" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_1a2f115e61e7766ef70092c585" ON "partner_structure_log" ("uuid")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "partner_structure_log"`);
        await queryRunner.query(`DROP INDEX "IDX_partner_review"`);
        await queryRunner.query(
            `ALTER TABLE "partner" DROP COLUMN "retiredIntoPartnerId", DROP COLUMN "reviewedById", DROP COLUMN "reviewedAt", DROP COLUMN "reviewReason"`,
        );
    }
}
